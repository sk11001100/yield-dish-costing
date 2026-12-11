// Loads an organization's ingredients and recipes from the database into the plain inputs the core
// costing code works on, and computes every recipe's cost in one pass.

import { eq, inArray } from 'drizzle-orm'
import type { Allergen } from '@/core/allergens'
import { costAllRecipes, makeContext, type IngredientInput, type RecipeCost, type RecipeInput } from '@/core/costing'
import type { Currency } from '@/core/money'
import { checkPrice, type PriceCheck } from '@/core/pricing'
import type { Unit } from '@/core/units'
import { runScenario, type Adjustment, type DishImpact } from '@/core/what-if'
import type { Db } from './db/client'
import { ingredients, orgSettings, recipeLines, recipes, type MarginDrop } from './db/schema'

export interface Settings {
  currency: Currency
  defaultTargetPct: number
  priceStepCents: number
}

export type IngredientRow = typeof ingredients.$inferSelect
export type RecipeRow = typeof recipes.$inferSelect

export interface CostingData {
  settings: Settings
  ingredientRows: IngredientRow[]
  recipeRows: RecipeRow[]
  ingredients: IngredientInput[]
  recipes: RecipeInput[]
}

export async function loadSettings(db: Db, organizationId: string): Promise<Settings> {
  const [row] = await db.select().from(orgSettings).where(eq(orgSettings.organizationId, organizationId))
  return {
    currency: (row?.currency ?? 'USD') as Currency,
    defaultTargetPct: row?.defaultTargetPct ?? 0.3,
    priceStepCents: row?.priceStepCents ?? 50,
  }
}

export function toIngredientInput(row: IngredientRow): IngredientInput {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    yieldPct: row.yieldPct,
    densityGPerMl: row.densityGPerMl,
    gramsPerEach: row.gramsPerEach,
    allergens: row.allergens as Allergen[],
    purchase: {
      priceCents: row.priceCents,
      packCount: row.packCount,
      packSize: row.packSize,
      packUnit: row.packUnit as Unit,
    },
  }
}

export async function loadCostingData(db: Db, organizationId: string): Promise<CostingData> {
  const [settings, ingredientRows, recipeRows] = await Promise.all([
    loadSettings(db, organizationId),
    db.select().from(ingredients).where(eq(ingredients.organizationId, organizationId)).orderBy(ingredients.name),
    db.select().from(recipes).where(eq(recipes.organizationId, organizationId)).orderBy(recipes.name),
  ])
  const lineRows = recipeRows.length
    ? await db
        .select()
        .from(recipeLines)
        .where(inArray(recipeLines.recipeId, recipeRows.map((r) => r.id)))
        .orderBy(recipeLines.recipeId, recipeLines.position)
    : []

  const linesByRecipe = new Map<string, RecipeInput['lines']>()
  for (const line of lineRows) {
    const list = linesByRecipe.get(line.recipeId) ?? []
    list.push(
      line.ingredientId
        ? { id: line.id, kind: 'ingredient', ingredientId: line.ingredientId, qty: line.qty, unit: line.unit as Unit }
        : { id: line.id, kind: 'recipe', recipeId: line.subRecipeId!, qty: line.qty, unit: line.unit as Unit },
    )
    linesByRecipe.set(line.recipeId, list)
  }

  return {
    settings,
    ingredientRows,
    recipeRows,
    ingredients: ingredientRows.map(toIngredientInput),
    recipes: recipeRows.map((r) => ({
      id: r.id,
      name: r.name,
      yieldQty: r.yieldQty,
      yieldUnit: r.yieldUnit as Unit,
      densityGPerMl: r.densityGPerMl,
      gramsPerEach: r.gramsPerEach,
      lines: linesByRecipe.get(r.id) ?? [],
    })),
  }
}

export function computeCosts(data: Pick<CostingData, 'ingredients' | 'recipes'>): Map<string, RecipeCost> {
  return costAllRecipes(makeContext(data.ingredients, data.recipes))
}

export function targetFor(recipe: RecipeRow, settings: Settings): number {
  return recipe.targetPct ?? settings.defaultTargetPct
}

/** Cost per portion and price check for every dish. */
export function dishChecks(data: CostingData, costs = computeCosts(data)): Map<string, PriceCheck> {
  const out = new Map<string, PriceCheck>()
  for (const r of data.recipeRows) {
    if (r.kind !== 'dish') continue
    const cost = costs.get(r.id)?.perYieldUnitCents ?? 0
    out.set(r.id, checkPrice(cost, r.menuPriceCents, targetFor(r, data.settings), data.settings.priceStepCents))
  }
  return out
}

export function dishInputs(data: CostingData) {
  return data.recipeRows
    .filter((r) => r.kind === 'dish')
    .map((r) => ({ recipeId: r.id, name: r.name, priceCents: r.menuPriceCents, targetPct: targetFor(r, data.settings) }))
}

export function scenario(data: CostingData, adjustments: Adjustment[]): DishImpact[] {
  return runScenario(data.ingredients, data.recipes, dishInputs(data), adjustments, data.settings.priceStepCents)
}

/**
 * Dishes whose cost per portion rose after a change of ingredient prices, worst first.
 * `after` replaces some ingredients' inputs.
 */
export function marginDrops(data: CostingData, after: IngredientInput[]): MarginDrop[] {
  const before = computeCosts(data)
  const replaced = new Map(after.map((i) => [i.id, i]))
  const afterCosts = computeCosts({ recipes: data.recipes, ingredients: data.ingredients.map((i) => replaced.get(i.id) ?? i) })
  const drops: MarginDrop[] = []
  for (const r of data.recipeRows) {
    if (r.kind !== 'dish') continue
    const costBefore = before.get(r.id)?.perYieldUnitCents ?? 0
    const costAfter = afterCosts.get(r.id)?.perYieldUnitCents ?? 0
    if (costAfter - costBefore < 0.5) continue // less than half a cent: not worth listing
    const target = targetFor(r, data.settings)
    const check = checkPrice(costAfter, r.menuPriceCents, target, data.settings.priceStepCents)
    drops.push({
      recipeId: r.id,
      name: r.name,
      costBefore,
      costAfter,
      marginBefore: r.menuPriceCents === null ? null : r.menuPriceCents - costBefore,
      marginAfter: check.marginCents,
      overTargetAfter: check.overTarget,
    })
  }
  return drops.sort((a, b) => b.costAfter - b.costBefore - (a.costAfter - a.costBefore))
}
