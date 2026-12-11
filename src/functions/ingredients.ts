import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Allergen } from '@/core/allergens'
import { ingredientCost } from '@/core/costing'
import { ingredientSchema } from '@/core/schemas'
import { baseUnitOf, dimensionOf, type Unit } from '@/core/units'
import { computeCosts, loadCostingData, toIngredientInput } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { ingredientPrices, ingredients, recipeLines, recipes, suppliers, user } from '@/server/db/schema'
import { HttpError, requirePermission } from '@/server/session'
import { authed } from './middleware'

const DAY = 24 * 60 * 60 * 1000

function perBase(p: { priceCents: number; packCount: number; packSize: number; packUnit: string }) {
  return ingredientCost({ purchase: { ...p, packUnit: p.packUnit as Unit }, yieldPct: 100 }).perBaseAsPurchased
}

export const listIngredientsFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    const orgId = viewer.organization.id
    const [rows, supplierRows, history, lines] = await Promise.all([
      db.select().from(ingredients).where(eq(ingredients.organizationId, orgId)).orderBy(asc(ingredients.name)),
      db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(eq(suppliers.organizationId, orgId)).orderBy(asc(suppliers.name)),
      db
        .select({
          ingredientId: ingredientPrices.ingredientId,
          priceCents: ingredientPrices.priceCents,
          packCount: ingredientPrices.packCount,
          packSize: ingredientPrices.packSize,
          packUnit: ingredientPrices.packUnit,
          effectiveAt: ingredientPrices.effectiveAt,
        })
        .from(ingredientPrices)
        .where(eq(ingredientPrices.organizationId, orgId))
        .orderBy(asc(ingredientPrices.effectiveAt)),
      db
        .select({ ingredientId: recipeLines.ingredientId, recipeId: recipeLines.recipeId })
        .from(recipeLines)
        .innerJoin(recipes, eq(recipeLines.recipeId, recipes.id))
        .where(eq(recipes.organizationId, orgId)),
    ])

    const supplierName = new Map(supplierRows.map((s) => [s.id, s.name]))
    const cutoff = Date.now() - 90 * DAY
    const usedIn = new Map<string, Set<string>>()
    for (const l of lines) if (l.ingredientId) (usedIn.get(l.ingredientId) ?? usedIn.set(l.ingredientId, new Set()).get(l.ingredientId)!).add(l.recipeId)

    const items = rows.map((row) => {
      const cost = ingredientCost(toIngredientInput(row))
      // Price change over 90 days: the last price on or before the cutoff vs. now, per base unit.
      const own = history.filter((h) => h.ingredientId === row.id)
      const then = [...own].reverse().find((h) => h.effectiveAt.getTime() <= cutoff) ?? own[0]
      const change90d = then ? cost.perBaseAsPurchased / perBase(then) - 1 : null
      return {
        id: row.id,
        name: row.name,
        category: row.category,
        supplierId: row.supplierId,
        supplierName: row.supplierId ? (supplierName.get(row.supplierId) ?? null) : null,
        supplierSku: row.supplierSku,
        priceCents: row.priceCents,
        packCount: row.packCount,
        packSize: row.packSize,
        packUnit: row.packUnit as Unit,
        packLabel: row.packLabel,
        yieldPct: row.yieldPct,
        allergens: row.allergens as Allergen[],
        baseUnit: baseUnitOf(row.packUnit as Unit),
        costPerBase: cost.perBaseAsPurchased,
        usableCostPerBase: cost.perBaseUsable,
        change90d: change90d !== null && Math.abs(change90d) < 1e-9 ? 0 : change90d,
        usedIn: usedIn.get(row.id)?.size ?? 0,
        updatedAt: row.updatedAt,
      }
    })
    const categories = [...new Set(rows.map((r) => r.category))].sort()
    return { items, suppliers: supplierRows, categories }
  })

export type IngredientListItem = Awaited<ReturnType<typeof listIngredientsFn>>['items'][number]

export const getIngredientFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context: { viewer } }) => {
    const orgId = viewer.organization.id
    const [row] = await db.select().from(ingredients).where(and(eq(ingredients.id, data.id), eq(ingredients.organizationId, orgId)))
    if (!row) throw new HttpError(404, 'Ingredient not found.')

    const [history, costing] = await Promise.all([
      db
        .select({
          id: ingredientPrices.id,
          priceCents: ingredientPrices.priceCents,
          packCount: ingredientPrices.packCount,
          packSize: ingredientPrices.packSize,
          packUnit: ingredientPrices.packUnit,
          source: ingredientPrices.source,
          effectiveAt: ingredientPrices.effectiveAt,
          supplierName: suppliers.name,
          byName: user.name,
        })
        .from(ingredientPrices)
        .leftJoin(suppliers, eq(ingredientPrices.supplierId, suppliers.id))
        .leftJoin(user, eq(ingredientPrices.createdBy, user.id))
        .where(eq(ingredientPrices.ingredientId, row.id))
        .orderBy(desc(ingredientPrices.effectiveAt)),
      loadCostingData(db, orgId),
    ])

    // Where it's used: every recipe with a line for this ingredient, with that line's cost and share.
    const costs = computeCosts(costing)
    const usedIn = costing.recipes.flatMap((r) => {
      const recipeRow = costing.recipeRows.find((x) => x.id === r.id)!
      const cost = costs.get(r.id)!
      return r.lines.flatMap((line, i) =>
        line.kind === 'ingredient' && line.ingredientId === row.id
          ? [
              {
                recipeId: r.id,
                name: r.name,
                kind: recipeRow.kind,
                qty: line.qty,
                unit: line.unit,
                lineCostCents: cost.lines[i]?.costCents ?? null,
                recipeCostCents: cost.totalCents,
                yieldQty: r.yieldQty,
                yieldUnit: r.yieldUnit,
              },
            ]
          : [],
      )
    })

    const supplierRows = await db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(eq(suppliers.organizationId, orgId))
      .orderBy(asc(suppliers.name))
    const categories = [...new Set(costing.ingredientRows.map((r) => r.category))].sort()
    const cost = ingredientCost(toIngredientInput(row))

    return {
      ingredient: {
        ...row,
        packUnit: row.packUnit as Unit,
        allergens: row.allergens as Allergen[],
        baseUnit: baseUnitOf(row.packUnit as Unit),
        dimension: dimensionOf(row.packUnit as Unit),
        costPerBase: cost.perBaseAsPurchased,
        usableCostPerBase: cost.perBaseUsable,
      },
      history: history.map((h) => ({ ...h, packUnit: h.packUnit as Unit, perBaseCents: perBase(h) })),
      usedIn,
      suppliers: supplierRows,
      categories,
      currency: costing.settings.currency,
    }
  })

export type IngredientDetail = Awaited<ReturnType<typeof getIngredientFn>>

/** Lists categories and suppliers for a new ingredient form. */
export const getIngredientOptionsFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    const orgId = viewer.organization.id
    const [supplierRows, cats] = await Promise.all([
      db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(eq(suppliers.organizationId, orgId)).orderBy(asc(suppliers.name)),
      db.selectDistinct({ category: ingredients.category }).from(ingredients).where(eq(ingredients.organizationId, orgId)),
    ])
    return { suppliers: supplierRows, categories: cats.map((c) => c.category).sort() }
  })

export const saveIngredientFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(ingredientSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editIngredients')
    const orgId = viewer.organization.id

    if (data.supplierId) {
      const [s] = await db.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.id, data.supplierId), eq(suppliers.organizationId, orgId)))
      if (!s) throw new HttpError(400, 'Unknown supplier.')
    }
    const [clash] = await db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(and(eq(ingredients.organizationId, orgId), sql`lower(${ingredients.name}) = lower(${data.name})`))
    if (clash && clash.id !== data.id) throw new HttpError(400, `There is already an ingredient called “${data.name}”.`)

    const values = {
      name: data.name,
      category: data.category,
      supplierId: data.supplierId,
      supplierSku: data.supplierSku || null,
      priceCents: data.priceCents,
      packCount: data.packCount,
      packSize: data.packSize,
      packUnit: data.packUnit,
      packLabel: data.packLabel || null,
      yieldPct: data.yieldPct,
      densityGPerMl: data.densityGPerMl,
      gramsPerEach: data.gramsPerEach,
      allergens: data.allergens,
      notes: data.notes || null,
    }

    return db.transaction(async (tx) => {
      let id = data.id
      let priceChanged = true
      if (id) {
        const [old] = await tx.select().from(ingredients).where(and(eq(ingredients.id, id), eq(ingredients.organizationId, orgId)))
        if (!old) throw new HttpError(404, 'Ingredient not found.')
        if (dimensionOf(old.packUnit as Unit) !== dimensionOf(data.packUnit)) {
          // Recipe lines are written in units of the old dimension; changing it would break their costs.
          const [used] = await tx.select({ id: recipeLines.id }).from(recipeLines).where(eq(recipeLines.ingredientId, id)).limit(1)
          if (used && !data.densityGPerMl && !data.gramsPerEach) {
            throw new HttpError(400, 'This ingredient is used in recipes. To change how it’s sold (weight, volume or count), add a density or weight per item first.')
          }
        }
        priceChanged =
          old.priceCents !== data.priceCents || old.packCount !== data.packCount || old.packSize !== data.packSize || old.packUnit !== data.packUnit
        await tx.update(ingredients).set(values).where(eq(ingredients.id, id))
      } else {
        const [row] = await tx.insert(ingredients).values({ organizationId: orgId, ...values }).returning({ id: ingredients.id })
        id = row.id
      }
      if (priceChanged) {
        await tx.insert(ingredientPrices).values({
          organizationId: orgId,
          ingredientId: id,
          supplierId: data.supplierId,
          priceCents: data.priceCents,
          packCount: data.packCount,
          packSize: data.packSize,
          packUnit: data.packUnit,
          source: 'manual',
          createdBy: viewer.user.id,
        })
      }
      return { id }
    })
  })

export const deleteIngredientFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editIngredients')
    const orgId = viewer.organization.id
    const users = await db
      .select({ name: recipes.name })
      .from(recipeLines)
      .innerJoin(recipes, eq(recipeLines.recipeId, recipes.id))
      .where(and(eq(recipeLines.ingredientId, data.id), eq(recipes.organizationId, orgId)))
    if (users.length > 0) {
      const names = [...new Set(users.map((u) => u.name))]
      throw new HttpError(400, `Used in ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}. Remove it from those recipes first.`)
    }
    await db.delete(ingredients).where(and(eq(ingredients.id, data.id), eq(ingredients.organizationId, orgId)))
    return { ok: true }
  })
