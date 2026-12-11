// Recipe costing: purchase prices -> cost per usable unit -> line costs -> recipe and portion costs,
// rolling sub-recipes (batch recipes like a house sauce) up into the dishes that use them.
//
// All costs here are fractional cents. Round only for display (see money.ts).

import { sortAllergens, type Allergen } from './allergens'
import type { Cents } from './money'
import { ConversionError, dimensionOf, toBase, UNITS, type ConversionFacts, type Dimension, type Unit } from './units'

export interface Purchase {
  /** What the pack costs, integer cents. */
  priceCents: Cents
  /** Packs like "6 x 1 gal" have packCount 6, packSize 1, packUnit gal. A "25 lb sack" is 1 x 25 lb. */
  packCount: number
  packSize: number
  packUnit: Unit
}

export interface IngredientInput extends ConversionFacts {
  id: string
  name: string
  purchase: Purchase
  /** Usable share after trimming, 0-100. Whole salmon is about 55. */
  yieldPct: number
  allergens: Allergen[]
  category?: string
}

export type LineInput =
  | { id?: string; kind: 'ingredient'; ingredientId: string; qty: number; unit: Unit }
  | { id?: string; kind: 'recipe'; recipeId: string; qty: number; unit: Unit }

export interface RecipeInput extends ConversionFacts {
  id: string
  name: string
  /** A dish yields portions (yieldUnit "portion"); a batch recipe yields e.g. 2 kg or 1.5 L. */
  yieldQty: number
  yieldUnit: Unit
  lines: LineInput[]
}

export interface IngredientCost {
  dimension: Dimension
  /** Cents per g / ml / ea as purchased. */
  perBaseAsPurchased: number
  /** Cents per g / ml / ea of usable product, after yield loss. */
  perBaseUsable: number
  /** Total pack quantity in base units. */
  packBaseQty: number
}

export interface LineCost {
  index: number
  costCents: number | null
  error: string | null
}

export interface RecipeCost {
  recipeId: string
  totalCents: number
  /** Cost of one yield unit in base units (per g, ml, or per portion/each). */
  perBaseCents: number
  dimension: Dimension
  /** Total cost divided by yield quantity in the recipe's own unit (cost per portion for dishes). */
  perYieldUnitCents: number
  lines: LineCost[]
  allergens: Allergen[]
  /** Problems that make the cost incomplete (missing density, missing ingredient...). */
  errors: string[]
  /** Every ingredient id used, directly or through sub-recipes. */
  ingredientIds: string[]
}

export class CycleError extends Error {
  constructor(readonly path: string[]) {
    super(`Recipe loop: ${path.join(' → ')}`)
    this.name = 'CycleError'
  }
}

/** Cost of one base unit (g, ml, ea) of an ingredient, as purchased and as usable. */
export function ingredientCost(ing: Pick<IngredientInput, 'purchase' | 'yieldPct'>): IngredientCost {
  const { priceCents, packCount, packSize, packUnit } = ing.purchase
  const dimension = dimensionOf(packUnit)
  const packBaseQty = packCount * packSize * UNITS[packUnit].factor
  const perBaseAsPurchased = packBaseQty > 0 ? priceCents / packBaseQty : 0
  const yieldRatio = clampYield(ing.yieldPct) / 100
  return { dimension, perBaseAsPurchased, perBaseUsable: perBaseAsPurchased / yieldRatio, packBaseQty }
}

function clampYield(pct: number): number {
  if (!Number.isFinite(pct) || pct <= 0) return 100
  return Math.min(pct, 100)
}

export interface CostContext {
  ingredients: Map<string, IngredientInput>
  recipes: Map<string, RecipeInput>
}

export function makeContext(ingredients: IngredientInput[], recipes: RecipeInput[]): CostContext {
  return {
    ingredients: new Map(ingredients.map((i) => [i.id, i])),
    recipes: new Map(recipes.map((r) => [r.id, r])),
  }
}

/**
 * Costs every recipe in the context, sharing sub-recipe results. Recipes caught in a loop
 * (A uses B uses A) get an error instead of throwing.
 */
export function costAllRecipes(ctx: CostContext): Map<string, RecipeCost> {
  const memo = new Map<string, RecipeCost>()
  for (const id of ctx.recipes.keys()) {
    try {
      costRecipe(id, ctx, memo)
    } catch (err) {
      if (!(err instanceof CycleError)) throw err
      const r = ctx.recipes.get(id)!
      memo.set(id, emptyCost(r, [err.message]))
    }
  }
  return memo
}

/** Costs one recipe. Throws CycleError when the recipe (indirectly) uses itself. */
export function costRecipe(
  recipeId: string,
  ctx: CostContext,
  memo: Map<string, RecipeCost> = new Map(),
  stack: string[] = [],
): RecipeCost {
  const cached = memo.get(recipeId)
  if (cached) return cached
  const recipe = ctx.recipes.get(recipeId)
  if (!recipe) throw new Error(`Unknown recipe ${recipeId}`)
  if (stack.includes(recipeId)) {
    const names = [...stack.slice(stack.indexOf(recipeId)), recipeId].map((id) => ctx.recipes.get(id)?.name ?? id)
    throw new CycleError(names)
  }

  const nextStack = [...stack, recipeId]
  const allergens = new Set<Allergen>()
  const ingredientIds = new Set<string>()
  const errors: string[] = []
  const lines: LineCost[] = []
  let total = 0

  recipe.lines.forEach((line, index) => {
    const result = costLine(line, ctx, memo, nextStack)
    lines.push({ index, costCents: result.cost, error: result.error })
    if (result.error) errors.push(result.error)
    if (result.cost !== null) total += result.cost
    result.allergens.forEach((a) => allergens.add(a))
    result.ingredientIds.forEach((i) => ingredientIds.add(i))
  })

  const dimension = dimensionOf(recipe.yieldUnit)
  const yieldBase = recipe.yieldQty * UNITS[recipe.yieldUnit].factor
  const cost: RecipeCost = {
    recipeId,
    totalCents: total,
    perBaseCents: yieldBase > 0 ? total / yieldBase : 0,
    dimension,
    perYieldUnitCents: recipe.yieldQty > 0 ? total / recipe.yieldQty : 0,
    lines,
    allergens: sortAllergens(allergens),
    errors,
    ingredientIds: [...ingredientIds],
  }
  if (recipe.yieldQty <= 0) cost.errors.push(`${recipe.name}: the yield must be more than zero.`)
  memo.set(recipeId, cost)
  return cost
}

interface LineResult {
  cost: number | null
  error: string | null
  allergens: Allergen[]
  ingredientIds: string[]
}

function costLine(line: LineInput, ctx: CostContext, memo: Map<string, RecipeCost>, stack: string[]): LineResult {
  if (!(line.qty >= 0)) return { cost: null, error: 'Quantity must be zero or more.', allergens: [], ingredientIds: [] }

  if (line.kind === 'ingredient') {
    const ing = ctx.ingredients.get(line.ingredientId)
    if (!ing) return { cost: null, error: 'Ingredient not found.', allergens: [], ingredientIds: [] }
    const unitCost = ingredientCost(ing)
    try {
      const qtyBase = toBase(line.qty, line.unit, unitCost.dimension, ing)
      return { cost: qtyBase * unitCost.perBaseUsable, error: null, allergens: ing.allergens, ingredientIds: [ing.id] }
    } catch (err) {
      if (!(err instanceof ConversionError)) throw err
      return { cost: null, error: `${ing.name}: ${err.message}`, allergens: ing.allergens, ingredientIds: [ing.id] }
    }
  }

  const sub = ctx.recipes.get(line.recipeId)
  if (!sub) return { cost: null, error: 'Sub-recipe not found.', allergens: [], ingredientIds: [] }
  const subCost = costRecipe(line.recipeId, ctx, memo, stack)
  try {
    const qtyBase = toBase(line.qty, line.unit, subCost.dimension, sub)
    const incomplete = subCost.errors.length > 0 ? `${sub.name} has missing costs.` : null
    return {
      cost: qtyBase * subCost.perBaseCents,
      error: incomplete,
      allergens: subCost.allergens,
      ingredientIds: subCost.ingredientIds,
    }
  } catch (err) {
    if (!(err instanceof ConversionError)) throw err
    return {
      cost: null,
      error: `${sub.name}: ${err.message}`,
      allergens: subCost.allergens,
      ingredientIds: subCost.ingredientIds,
    }
  }
}

function emptyCost(recipe: RecipeInput, errors: string[]): RecipeCost {
  return {
    recipeId: recipe.id,
    totalCents: 0,
    perBaseCents: 0,
    dimension: dimensionOf(recipe.yieldUnit),
    perYieldUnitCents: 0,
    lines: recipe.lines.map((_, index) => ({ index, costCents: null, error: errors[0] ?? null })),
    allergens: [],
    errors,
    ingredientIds: [],
  }
}

/** True if adding `candidateId` as a line of `recipeId` would make a loop. Used by the recipe editor. */
export function wouldCreateCycle(recipeId: string, candidateId: string, recipes: Map<string, RecipeInput>): boolean {
  if (recipeId === candidateId) return true
  const seen = new Set<string>()
  const visit = (id: string): boolean => {
    if (id === recipeId) return true
    if (seen.has(id)) return false
    seen.add(id)
    const r = recipes.get(id)
    return !!r?.lines.some((l) => l.kind === 'recipe' && visit(l.recipeId))
  }
  return visit(candidateId)
}
