import { createServerFn } from '@tanstack/react-start'
import { asc, desc, eq } from 'drizzle-orm'
import { ingredientCost } from '@/core/costing'
import { can } from '@/core/permissions'
import type { Unit } from '@/core/units'
import { computeCosts, dishChecks, loadCostingData } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { ingredientPrices, priceImports, salesCounts, suppliers } from '@/server/db/schema'
import { authed } from './middleware'

const DAY = 24 * 60 * 60 * 1000

export const getDashboardFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    const orgId = viewer.organization.id
    const showMoney = can(viewer.role, 'seeMargins')
    const data = await loadCostingData(db, orgId)
    const costs = computeCosts(data)
    const checks = dishChecks(data, costs)

    const [history, sales, [lastImport]] = await Promise.all([
      db.select().from(ingredientPrices).where(eq(ingredientPrices.organizationId, orgId)).orderBy(asc(ingredientPrices.effectiveAt)),
      db.select().from(salesCounts).where(eq(salesCounts.organizationId, orgId)),
      db
        .select({
          id: priceImports.id,
          fileName: priceImports.fileName,
          updatedCount: priceImports.updatedCount,
          marginDrops: priceImports.marginDrops,
          createdAt: priceImports.createdAt,
          supplierName: suppliers.name,
        })
        .from(priceImports)
        .leftJoin(suppliers, eq(priceImports.supplierId, suppliers.id))
        .where(eq(priceImports.organizationId, orgId))
        .orderBy(desc(priceImports.createdAt))
        .limit(1),
    ])

    const dishes = data.recipeRows.filter((r) => r.kind === 'dish' && r.onMenu)
    const periods = [...new Set(sales.map((s) => s.period))].sort()
    const period = periods.at(-1) ?? null
    const soldBy = new Map(sales.filter((s) => s.period === period).map((s) => [s.recipeId, s.sold]))

    // Sales-weighted food cost and margin for the latest month (falls back to a plain average without sales).
    let revenue = 0
    let foodCost = 0
    for (const d of dishes) {
      const check = checks.get(d.id)!
      if (!check.priceCents) continue
      const sold = soldBy.get(d.id) ?? (soldBy.size === 0 ? 1 : 0)
      revenue += check.priceCents * sold
      foodCost += check.costCents * sold
    }

    // Food cost of today's menu at the ingredient prices of each past month.
    const months = monthStarts(history.length ? history[0].effectiveAt : new Date(), new Date())
    const trend = months.map((monthEnd) => {
      const inputs = data.ingredients.map((ing) => {
        const at = [...history].reverse().find((h) => h.ingredientId === ing.id && h.effectiveAt <= monthEnd)
        return at ? { ...ing, purchase: { priceCents: at.priceCents, packCount: at.packCount, packSize: at.packSize, packUnit: at.packUnit as Unit } } : ing
      })
      const monthCosts = computeCosts({ ingredients: inputs, recipes: data.recipes })
      let rev = 0
      let cost = 0
      for (const d of dishes) {
        if (!d.menuPriceCents) continue
        const sold = soldBy.get(d.id) ?? 1
        rev += d.menuPriceCents * sold
        cost += (monthCosts.get(d.id)?.perYieldUnitCents ?? 0) * sold
      }
      return { month: monthEnd.toISOString().slice(0, 7), foodCostPct: rev > 0 ? cost / rev : null, costIndex: cost }
    })
    const baseIndex = trend[0]?.costIndex || 1

    // Biggest ingredient price moves over 90 days, with the dishes they reach.
    const cutoff = Date.now() - 90 * DAY
    const usage = new Map<string, Set<string>>()
    for (const d of dishes) for (const id of costs.get(d.id)?.ingredientIds ?? []) (usage.get(id) ?? usage.set(id, new Set()).get(id)!).add(d.name)
    const movers = data.ingredientRows
      .map((row) => {
        const own = history.filter((h) => h.ingredientId === row.id)
        const then = [...own].reverse().find((h) => h.effectiveAt.getTime() <= cutoff) ?? own[0]
        if (!then) return null
        const nowCost = ingredientCost({ purchase: { priceCents: row.priceCents, packCount: row.packCount, packSize: row.packSize, packUnit: row.packUnit as Unit }, yieldPct: 100 }).perBaseAsPurchased
        const thenCost = ingredientCost({ purchase: { priceCents: then.priceCents, packCount: then.packCount, packSize: then.packSize, packUnit: then.packUnit as Unit }, yieldPct: 100 }).perBaseAsPurchased
        return { id: row.id, name: row.name, category: row.category, change: thenCost > 0 ? nowCost / thenCost - 1 : 0, dishes: [...(usage.get(row.id) ?? [])] }
      })
      .filter((m): m is NonNullable<typeof m> => !!m && m.dishes.length > 0 && Math.abs(m.change) >= 0.005)
      .sort((a, b) => b.change - a.change)

    const overTarget = dishes
      .map((d) => ({ d, check: checks.get(d.id)! }))
      .filter((x) => x.check.overTarget)
      .sort((a, b) => (b.check.gap ?? 0) - (a.check.gap ?? 0))
      .map(({ d, check }) => ({
        id: d.id,
        name: d.name,
        image: d.image,
        foodCostPct: check.foodCostPct,
        targetPct: d.targetPct ?? data.settings.defaultTargetPct,
        priceCents: check.priceCents,
        suggestedPriceCents: check.suggestedPriceCents,
        costCents: check.costCents,
      }))
    const incomplete = data.recipeRows
      .filter((r) => (costs.get(r.id)?.errors.length ?? 0) > 0)
      .map((r) => ({ id: r.id, name: r.name, problem: costs.get(r.id)!.errors[0] }))

    return {
      showMoney,
      currency: data.settings.currency,
      defaultTargetPct: data.settings.defaultTargetPct,
      period,
      counts: {
        dishes: dishes.length,
        preps: data.recipeRows.filter((r) => r.kind === 'prep').length,
        ingredients: data.ingredientRows.length,
      },
      money: showMoney
        ? {
            foodCostPct: revenue > 0 ? foodCost / revenue : null,
            monthlyMarginCents: soldBy.size ? revenue - foodCost : null,
            monthlyRevenueCents: soldBy.size ? revenue : null,
            overTarget,
          }
        : null,
      trend: trend.map((t) => ({ month: t.month, foodCostPct: showMoney ? t.foodCostPct : null, costIndex: t.costIndex / baseIndex })),
      risers: movers.slice(0, 6),
      fallers: movers.filter((m) => m.change < 0).slice(-3).reverse(),
      incomplete,
      lastImport: lastImport
        ? {
            ...lastImport,
            marginDrops: lastImport.marginDrops.map((d) => (showMoney ? d : { ...d, marginBefore: null, marginAfter: null, overTargetAfter: false })),
          }
        : null,
    }
  })

export type DashboardData = Awaited<ReturnType<typeof getDashboardFn>>

/** End of each month from `from` up to now (the last entry is now). */
function monthStarts(from: Date, to: Date): Date[] {
  const out: Date[] = []
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1) - 1)
  while (d < to && out.length < 24) {
    out.push(new Date(d))
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() + 2)
    d.setUTCDate(0)
    d.setUTCHours(23, 59, 59, 999)
  }
  out.push(to)
  return out
}
