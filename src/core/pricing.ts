// Menu pricing: food-cost %, margin, suggested price from a target food-cost %.

import { roundUpToStep, type Cents } from './money'

export interface PriceCheck {
  costCents: number
  priceCents: Cents | null
  /** Cost / price, e.g. 0.28. Null without a price. */
  foodCostPct: number | null
  /** Price minus cost (contribution margin per portion). */
  marginCents: number | null
  /** The price that hits the target food cost %, rounded up to the price step. */
  suggestedPriceCents: Cents | null
  /** Food cost is above target (the margin is below target). */
  overTarget: boolean
  /** How many percentage points over (positive) or under (negative) the target, e.g. 0.034. */
  gap: number | null
}

/** Inclusive tolerance so 30.000001% isn't flagged against a 30% target. */
const TOLERANCE = 1e-6

export function suggestPrice(costCents: number, targetPct: number, stepCents: Cents = 50): Cents | null {
  if (!(targetPct > 0) || !(costCents > 0)) return null
  return roundUpToStep(costCents / targetPct, stepCents)
}

/**
 * @param targetPct target food-cost ratio, e.g. 0.3 for 30%
 * @param stepCents suggested prices round up to this step (50 = ends in .00 or .50)
 */
export function checkPrice(costCents: number, priceCents: Cents | null, targetPct: number, stepCents: Cents = 50): PriceCheck {
  const hasPrice = priceCents !== null && priceCents > 0
  const foodCostPct = hasPrice ? costCents / priceCents : null
  return {
    costCents,
    priceCents: hasPrice ? priceCents : null,
    foodCostPct,
    marginCents: hasPrice ? priceCents - costCents : null,
    suggestedPriceCents: suggestPrice(costCents, targetPct, stepCents),
    overTarget: foodCostPct !== null && foodCostPct > targetPct + TOLERANCE,
    gap: foodCostPct === null ? null : foodCostPct - targetPct,
  }
}
