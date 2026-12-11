// What-if scenarios: change ingredient prices ("beef +15%") and see which dishes fall below target.

import { costAllRecipes, makeContext, type IngredientInput, type RecipeInput } from './costing'
import { roundCents } from './money'
import { checkPrice } from './pricing'

export type Adjustment =
  | { kind: 'ingredient'; ingredientId: string; pct: number }
  | { kind: 'category'; category: string; pct: number }

export interface DishInput {
  recipeId: string
  name: string
  priceCents: number | null
  /** Target food-cost ratio for this dish, e.g. 0.3. */
  targetPct: number
}

export interface DishImpact {
  recipeId: string
  name: string
  priceCents: number | null
  targetPct: number
  costBefore: number
  costAfter: number
  foodCostBefore: number | null
  foodCostAfter: number | null
  marginBefore: number | null
  marginAfter: number | null
  overTargetBefore: boolean
  overTargetAfter: boolean
  /** Went from on target to over target because of this scenario. */
  newlyOverTarget: boolean
  suggestedPriceAfter: number | null
}

/** Applies percentage changes to ingredient prices. Later adjustments stack on earlier ones. */
export function applyAdjustments(ingredients: IngredientInput[], adjustments: Adjustment[]): IngredientInput[] {
  return ingredients.map((ing) => {
    let factor = 1
    for (const adj of adjustments) {
      const hit =
        adj.kind === 'ingredient'
          ? adj.ingredientId === ing.id
          : (ing.category ?? '').toLowerCase() === adj.category.toLowerCase()
      if (hit) factor *= 1 + adj.pct / 100
    }
    if (factor === 1) return ing
    return { ...ing, purchase: { ...ing.purchase, priceCents: roundCents(ing.purchase.priceCents * factor) } }
  })
}

/** Compares every dish before and after a scenario. */
export function runScenario(
  ingredients: IngredientInput[],
  recipes: RecipeInput[],
  dishes: DishInput[],
  adjustments: Adjustment[],
  priceStepCents = 50,
): DishImpact[] {
  const before = costAllRecipes(makeContext(ingredients, recipes))
  const after = costAllRecipes(makeContext(applyAdjustments(ingredients, adjustments), recipes))

  return dishes.map((dish) => {
    const costBefore = before.get(dish.recipeId)?.perYieldUnitCents ?? 0
    const costAfter = after.get(dish.recipeId)?.perYieldUnitCents ?? 0
    const b = checkPrice(costBefore, dish.priceCents, dish.targetPct, priceStepCents)
    const a = checkPrice(costAfter, dish.priceCents, dish.targetPct, priceStepCents)
    return {
      recipeId: dish.recipeId,
      name: dish.name,
      priceCents: dish.priceCents,
      targetPct: dish.targetPct,
      costBefore,
      costAfter,
      foodCostBefore: b.foodCostPct,
      foodCostAfter: a.foodCostPct,
      marginBefore: b.marginCents,
      marginAfter: a.marginCents,
      overTargetBefore: b.overTarget,
      overTargetAfter: a.overTarget,
      newlyOverTarget: !b.overTarget && a.overTarget,
      suggestedPriceAfter: a.suggestedPriceCents,
    }
  })
}
