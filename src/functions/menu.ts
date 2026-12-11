import { createServerFn } from '@tanstack/react-start'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { analyzeMenu } from '@/core/menu-engineering'
import { adjustmentSchema, menuPriceSchema, salesSchema } from '@/core/schemas'
import { computeCosts, dishChecks, loadCostingData, scenario, targetFor } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { recipes, salesCounts } from '@/server/db/schema'
import { HttpError, requirePermission } from '@/server/session'
import { authed } from './middleware'

async function periodsFor(orgId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ period: salesCounts.period })
    .from(salesCounts)
    .where(eq(salesCounts.organizationId, orgId))
  return rows.map((r) => r.period).sort().reverse()
}

async function salesFor(orgId: string, period: string | undefined): Promise<Map<string, number>> {
  if (!period) return new Map()
  const rows = await db
    .select({ recipeId: salesCounts.recipeId, sold: salesCounts.sold })
    .from(salesCounts)
    .where(and(eq(salesCounts.organizationId, orgId), eq(salesCounts.period, period)))
  return new Map(rows.map((r) => [r.recipeId, r.sold]))
}

export const getMenuPricingFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    requirePermission(viewer, 'seeMargins')
    const orgId = viewer.organization.id
    const data = await loadCostingData(db, orgId)
    const costs = computeCosts(data)
    const checks = dishChecks(data, costs)
    const periods = await periodsFor(orgId)
    const sold = await salesFor(orgId, periods[0])

    const dishes = data.recipeRows
      .filter((r) => r.kind === 'dish')
      .map((r) => {
        const check = checks.get(r.id)!
        const cost = costs.get(r.id)!
        return {
          id: r.id,
          name: r.name,
          category: r.category,
          image: r.image,
          onMenu: r.onMenu,
          costCents: check.costCents,
          priceCents: check.priceCents,
          foodCostPct: check.foodCostPct,
          targetPct: targetFor(r, data.settings),
          ownTarget: r.targetPct !== null,
          suggestedPriceCents: check.suggestedPriceCents,
          marginCents: check.marginCents,
          overTarget: check.overTarget,
          gap: check.gap,
          sold: sold.get(r.id) ?? null,
          hasErrors: cost.errors.length > 0,
          allergens: cost.allergens,
        }
      })
    return { dishes, settings: data.settings, period: periods[0] ?? null, canEdit: viewer.role === 'owner' }
  })

export type MenuDish = Awaited<ReturnType<typeof getMenuPricingFn>>['dishes'][number]

export const updateMenuPriceFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(menuPriceSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editMenuPrices')
    const set: Partial<typeof recipes.$inferInsert> = { menuPriceCents: data.menuPriceCents }
    if (data.targetPct !== undefined) set.targetPct = data.targetPct
    const updated = await db
      .update(recipes)
      .set(set)
      .where(and(eq(recipes.id, data.recipeId), eq(recipes.organizationId, viewer.organization.id), eq(recipes.kind, 'dish')))
      .returning({ id: recipes.id })
    if (updated.length === 0) throw new HttpError(404, 'Dish not found.')
    return { ok: true }
  })

export const getEngineeringFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(z.object({ period: z.string().regex(/^\d{4}-\d{2}$/).optional() }))
  .handler(async ({ data: input, context: { viewer } }) => {
    requirePermission(viewer, 'seeMargins')
    const orgId = viewer.organization.id
    const data = await loadCostingData(db, orgId)
    const checks = dishChecks(data)
    const periods = await periodsFor(orgId)
    const period = input.period ?? periods[0] ?? null
    const sold = await salesFor(orgId, period ?? undefined)

    const dishes = data.recipeRows.filter((r) => r.kind === 'dish' && r.onMenu && r.menuPriceCents)
    const analysis = analyzeMenu(
      dishes.map((r) => ({ id: r.id, sold: sold.get(r.id) ?? 0, priceCents: r.menuPriceCents!, costCents: checks.get(r.id)!.costCents })),
    )
    const names = new Map(dishes.map((r) => [r.id, r]))
    return {
      period,
      periods,
      analysis: {
        ...analysis,
        items: analysis.items.map((i) => ({ ...i, name: names.get(i.id)!.name, category: names.get(i.id)!.category, image: names.get(i.id)!.image })),
      },
      currency: data.settings.currency,
      canEdit: viewer.role === 'owner',
      // Every dish, so sales can be typed in for dishes that sold nothing yet.
      allDishes: data.recipeRows.filter((r) => r.kind === 'dish').map((r) => ({ id: r.id, name: r.name, sold: sold.get(r.id) ?? 0 })),
    }
  })

export const saveSalesFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(salesSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editSales')
    const orgId = viewer.organization.id
    const own = await db.select({ id: recipes.id }).from(recipes).where(and(eq(recipes.organizationId, orgId), eq(recipes.kind, 'dish')))
    const ownIds = new Set(own.map((r) => r.id))
    const counts = data.counts.filter((c) => ownIds.has(c.recipeId))
    if (counts.length === 0) return { saved: 0 }
    await db
      .insert(salesCounts)
      .values(counts.map((c) => ({ organizationId: orgId, recipeId: c.recipeId, period: data.period, sold: c.sold })))
      .onConflictDoUpdate({ target: [salesCounts.recipeId, salesCounts.period], set: { sold: sql`excluded.sold` } })
    return { saved: counts.length }
  })

export const getWhatIfOptionsFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    requirePermission(viewer, 'seeMargins')
    const data = await loadCostingData(db, viewer.organization.id)
    // Only ingredients that are actually used somewhere are worth a scenario.
    const used = new Set(data.recipes.flatMap((r) => r.lines.flatMap((l) => (l.kind === 'ingredient' ? [l.ingredientId] : []))))
    return {
      categories: [...new Set(data.ingredientRows.map((r) => r.category))].sort(),
      ingredients: data.ingredientRows.filter((r) => used.has(r.id)).map((r) => ({ id: r.id, name: r.name, category: r.category })),
      settings: data.settings,
    }
  })

export const runWhatIfFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ adjustments: z.array(adjustmentSchema).max(20) }))
  .handler(async ({ data: input, context: { viewer } }) => {
    requirePermission(viewer, 'seeMargins')
    const data = await loadCostingData(db, viewer.organization.id)
    const rows = new Map(data.recipeRows.map((r) => [r.id, r]))
    const impacts = scenario(data, input.adjustments)
      .filter((d) => rows.get(d.recipeId)?.onMenu)
      .map((d) => ({ ...d, category: rows.get(d.recipeId)!.category, image: rows.get(d.recipeId)!.image }))
    return { impacts }
  })

export type DishImpactRow = Awaited<ReturnType<typeof runWhatIfFn>>['impacts'][number]
