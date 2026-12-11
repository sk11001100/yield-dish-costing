// Sample data. On first start the Harbor Street Kitchen demo team is created (owner, chef, viewer) and
// filled with the sample kitchen. New sign-ups get their own private copy of the same kitchen.

import { hashPassword } from 'better-auth/crypto'
import { and, count, desc, eq, lt } from 'drizzle-orm'
import { parseMoney, roundCents } from '@/core/money'
import { loadCostingData, marginDrops, toIngredientInput } from '../costing-service'
import type { Db } from './client'
import {
  account, ingredientPrices, ingredients, member, organization, orgSettings, priceImports, recipeLines, recipes,
  salesCounts, suppliers, user,
} from './schema'
import { BUSINESS, DEMO_PASSWORD, DEMO_USERS, DISHES, INGREDIENTS, PREP_RECIPES, SALES_PERIODS, SUPPLIERS, type SupplierKey } from './seed-data'

/** Deterministic random numbers, so every copy of the sample kitchen looks the same. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Monthly price points from June to December 2026; December is the current price. */
const HISTORY_MONTHS = ['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01']

/** The Greenleaf price list imported on December 1 (shown on the dashboard as the latest import). */
const LAST_IMPORT_AT = new Date('2026-12-01T09:12:00Z')

export async function seedIfEmpty(db: Db): Promise<boolean> {
  const [{ n }] = await db.select({ n: count() }).from(organization)
  if (n > 0) return false
  await seedDemo(db)
  return true
}

/** Creates the Harbor Street Kitchen organization and its three demo accounts. */
export async function seedDemo(db: Db): Promise<string> {
  const started = Date.now()
  const password = await hashPassword(DEMO_PASSWORD)
  const orgId = crypto.randomUUID()
  const userIds: Record<string, string> = {}

  await db.transaction(async (tx) => {
    await tx.insert(organization).values({ id: orgId, name: BUSINESS.name, slug: BUSINESS.slug, createdAt: new Date('2026-05-20') })
    for (const u of DEMO_USERS) {
      const id = crypto.randomUUID()
      userIds[u.key] = id
      await tx.insert(user).values({ id, name: u.name, email: u.email, emailVerified: true })
      await tx.insert(account).values({ id: crypto.randomUUID(), accountId: id, providerId: 'credential', userId: id, password })
      await tx.insert(member).values({ id: crypto.randomUUID(), organizationId: orgId, userId: id, role: u.role, createdAt: new Date('2026-05-20T12:00:00Z') })
    }
  })
  await seedSampleKitchen(db, orgId, userIds.chef)
  console.log(`[db] seeded ${BUSINESS.name} in ${Date.now() - started} ms`)
  return orgId
}

/**
 * Fills an existing, empty organization with the sample kitchen: suppliers, ingredients with six months of
 * price history, batch recipes, dishes, three months of sales and one past supplier import.
 * `actorUserId` is recorded as the person who entered prices and ran the import.
 */
export async function seedSampleKitchen(db: Db, orgId: string, actorUserId: string): Promise<void> {
  const random = mulberry32(20261211)

  await db.transaction(async (tx) => {
    await tx.insert(orgSettings).values({ organizationId: orgId, currency: 'USD', defaultTargetPct: 0.3, priceStepCents: 50 })

    const supplierIds = {} as Record<SupplierKey, string>
    for (const [key, s] of Object.entries(SUPPLIERS) as [SupplierKey, (typeof SUPPLIERS)[SupplierKey]][]) {
      const [row] = await tx.insert(suppliers).values({ organizationId: orgId, ...s }).returning({ id: suppliers.id })
      supplierIds[key] = row.id
    }

    const [importRow] = await tx
      .insert(priceImports)
      .values({
        organizationId: orgId,
        supplierId: supplierIds.greenleaf,
        fileName: 'greenleaf-price-list-2026-12-01.csv',
        rowCount: INGREDIENTS.filter((i) => i.supplier === 'greenleaf').length,
        updatedCount: 0,
        createdBy: actorUserId,
        createdAt: LAST_IMPORT_AT,
      })
      .returning({ id: priceImports.id })

    const ingredientIds = new Map<string, string>()
    for (const ing of INGREDIENTS) {
      const priceCents = parseMoney(ing.price)!
      const [packCount, packSize, packUnit] = ing.pack
      const [row] = await tx
        .insert(ingredients)
        .values({
          organizationId: orgId,
          name: ing.name,
          category: ing.category,
          supplierId: supplierIds[ing.supplier],
          supplierSku: ing.sku,
          priceCents,
          packCount,
          packSize,
          packUnit,
          packLabel: ing.label ?? null,
          yieldPct: ing.yieldPct ?? 100,
          densityGPerMl: ing.density ?? null,
          gramsPerEach: ing.each ?? null,
          allergens: ing.allergens ?? [],
        })
        .returning({ id: ingredients.id })
      ingredientIds.set(ing.name, row.id)

      // Price history: start at current / (1 + trend) and drift to the current price with a little noise.
      const trend = ing.trend ?? 0
      const start = priceCents / (1 + trend)
      const points = HISTORY_MONTHS.map((date, i) => {
        const last = i === HISTORY_MONTHS.length - 1
        const progress = i / (HISTORY_MONTHS.length - 1)
        const noise = last ? 0 : (random() - 0.5) * 0.03
        const value = last ? priceCents : roundCents(start + (priceCents - start) * progress + priceCents * noise)
        return { date, value }
      })
      // Keep only months where the price changed, like real invoices.
      const history = points.filter((p, i) => i === 0 || p.value !== points[i - 1].value)
      const fromImport = ing.supplier === 'greenleaf'
      await tx.insert(ingredientPrices).values(
        history.map((p, i) => {
          const last = i === history.length - 1 && i > 0
          return {
            organizationId: orgId,
            ingredientId: row.id,
            supplierId: supplierIds[ing.supplier],
            priceCents: p.value,
            packCount,
            packSize,
            packUnit,
            source: last && fromImport ? 'import' : i === 0 ? 'seed' : 'manual',
            importId: last && fromImport ? importRow.id : null,
            effectiveAt: last && fromImport ? LAST_IMPORT_AT : new Date(`${p.date}T08:00:00Z`),
            createdBy: actorUserId,
          }
        }),
      )
    }

    const recipeIds = new Map<string, string>()
    for (const r of [...PREP_RECIPES, ...DISHES]) {
      const [row] = await tx
        .insert(recipes)
        .values({
          organizationId: orgId,
          name: r.name,
          kind: r.kind,
          category: r.category,
          description: r.description ?? null,
          method: r.method ?? null,
          yieldQty: r.yield[0],
          yieldUnit: r.yield[1],
          densityGPerMl: r.density ?? null,
          gramsPerEach: r.each ?? null,
          menuPriceCents: r.price ? parseMoney(r.price) : null,
          targetPct: r.target ?? null,
          onMenu: r.kind === 'dish',
          image: r.image ?? null,
        })
        .returning({ id: recipes.id })
      recipeIds.set(r.name, row.id)

      await tx.insert(recipeLines).values(
        r.lines.map(([source, qty, unit, note], position) => {
          const isRecipe = source.startsWith('@')
          const name = isRecipe ? source.slice(1) : source
          const targetId = isRecipe ? recipeIds.get(name) : ingredientIds.get(name)
          if (!targetId) throw new Error(`Seed: "${r.name}" uses unknown ${isRecipe ? 'recipe' : 'ingredient'} "${name}"`)
          return {
            recipeId: row.id,
            position,
            ingredientId: isRecipe ? null : targetId,
            subRecipeId: isRecipe ? targetId : null,
            qty,
            unit,
            note: note ?? null,
          }
        }),
      )

      if (r.sales) {
        await tx.insert(salesCounts).values(
          SALES_PERIODS.map((period, i) => ({ organizationId: orgId, recipeId: row.id, period, sold: r.sales![i] })),
        )
      }
    }
  })

  // Record what the December Greenleaf import did to dish costs.
  const data = await loadCostingData(db, orgId)
  const greenleafNames = new Set(INGREDIENTS.filter((i) => i.supplier === 'greenleaf').map((i) => i.name))
  const previous = await db
    .select()
    .from(ingredientPrices)
    .where(and(eq(ingredientPrices.organizationId, orgId), lt(ingredientPrices.effectiveAt, LAST_IMPORT_AT)))
    .orderBy(desc(ingredientPrices.effectiveAt))
  const changedRows = data.ingredientRows.filter((row) => {
    if (!greenleafNames.has(row.name)) return false
    const prior = previous.find((p) => p.ingredientId === row.id)
    return !!prior && prior.priceCents !== row.priceCents
  })
  const beforeInputs = data.ingredients.map((input) => {
    const row = changedRows.find((r) => r.id === input.id)
    if (!row) return input
    const prior = previous.find((p) => p.ingredientId === row.id)!
    return toIngredientInput({ ...row, priceCents: prior.priceCents })
  })
  const drops = marginDrops(
    { ...data, ingredients: beforeInputs },
    data.ingredients.filter((i) => changedRows.some((r) => r.id === i.id)),
  )
  await db.update(priceImports).set({ updatedCount: changedRows.length, marginDrops: drops }).where(eq(priceImports.organizationId, orgId))
}
