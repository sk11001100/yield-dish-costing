// Units and conversions. Everything is converted to one of three base units:
// grams (mass), millilitres (volume) or "each" (count).
// Volume <-> mass needs a density (g per ml); count <-> mass needs a weight per item (g per each).

export type Dimension = 'mass' | 'volume' | 'count'
export type BaseUnit = 'g' | 'ml' | 'ea'

interface UnitDef {
  label: string
  dimension: Dimension
  /** How many base units (g, ml or ea) one of this unit is. */
  factor: number
}

// US customary volume units (the sample business is in the US).
export const UNITS = {
  g: { label: 'g', dimension: 'mass', factor: 1 },
  kg: { label: 'kg', dimension: 'mass', factor: 1000 },
  oz: { label: 'oz', dimension: 'mass', factor: 28.349523125 },
  lb: { label: 'lb', dimension: 'mass', factor: 453.59237 },
  ml: { label: 'ml', dimension: 'volume', factor: 1 },
  l: { label: 'L', dimension: 'volume', factor: 1000 },
  tsp: { label: 'tsp', dimension: 'volume', factor: 4.92892159375 },
  tbsp: { label: 'tbsp', dimension: 'volume', factor: 14.78676478125 },
  cup: { label: 'cup', dimension: 'volume', factor: 236.5882365 },
  fl_oz: { label: 'fl oz', dimension: 'volume', factor: 29.5735295625 },
  qt: { label: 'qt', dimension: 'volume', factor: 946.352946 },
  gal: { label: 'gal', dimension: 'volume', factor: 3785.411784 },
  ea: { label: 'each', dimension: 'count', factor: 1 },
  dozen: { label: 'dozen', dimension: 'count', factor: 12 },
  portion: { label: 'portion', dimension: 'count', factor: 1 },
} as const satisfies Record<string, UnitDef>

export type Unit = keyof typeof UNITS
export const UNIT_CODES = Object.keys(UNITS) as Unit[]

export const BASE_UNIT: Record<Dimension, BaseUnit> = { mass: 'g', volume: 'ml', count: 'ea' }

export function isUnit(value: string): value is Unit {
  return Object.prototype.hasOwnProperty.call(UNITS, value)
}

export function dimensionOf(unit: Unit): Dimension {
  return UNITS[unit].dimension
}

export function baseUnitOf(unit: Unit): BaseUnit {
  return BASE_UNIT[dimensionOf(unit)]
}

export function unitLabel(unit: Unit): string {
  return UNITS[unit].label
}

/** Physical facts that allow converting between dimensions. */
export interface ConversionFacts {
  /** Grams per millilitre. Water is 1, olive oil about 0.91, flour about 0.53. */
  densityGPerMl?: number | null
  /** Grams per item, for things bought or used by count (an egg is about 50 g). */
  gramsPerEach?: number | null
}

export class ConversionError extends Error {
  constructor(
    message: string,
    readonly from: Unit,
    readonly to: Dimension,
  ) {
    super(message)
    this.name = 'ConversionError'
  }
}

/** Converts a quantity in any unit to grams. */
function toGrams(qty: number, unit: Unit, facts: ConversionFacts): number | null {
  const def = UNITS[unit]
  const base = qty * def.factor
  if (def.dimension === 'mass') return base
  if (def.dimension === 'volume') return facts.densityGPerMl ? base * facts.densityGPerMl : null
  return facts.gramsPerEach ? base * facts.gramsPerEach : null
}

/** Converts grams to the base unit of a dimension. */
function fromGrams(grams: number, to: Dimension, facts: ConversionFacts): number | null {
  if (to === 'mass') return grams
  if (to === 'volume') return facts.densityGPerMl ? grams / facts.densityGPerMl : null
  return facts.gramsPerEach ? grams / facts.gramsPerEach : null
}

/**
 * Converts `qty` of `unit` into the base unit of `to` (g, ml or ea).
 * Throws a ConversionError with a plain-language message when a density or item weight is missing.
 */
export function toBase(qty: number, unit: Unit, to: Dimension, facts: ConversionFacts = {}): number {
  const def = UNITS[unit]
  if (def.dimension === to) return qty * def.factor

  const grams = toGrams(qty, unit, facts)
  const result = grams === null ? null : fromGrams(grams, to, facts)
  if (result === null) {
    const needs: string[] = []
    if ((def.dimension === 'volume' || to === 'volume') && !facts.densityGPerMl) needs.push('a density (g per ml)')
    if ((def.dimension === 'count' || to === 'count') && !facts.gramsPerEach) needs.push('a weight per item (g each)')
    throw new ConversionError(
      `Can't convert ${def.label} to ${BASE_UNIT[to]}: add ${needs.join(' and ')}.`,
      unit,
      to,
    )
  }
  return result
}

/** Converts between any two units, e.g. cups of flour to ounces. */
export function convert(qty: number, from: Unit, to: Unit, facts: ConversionFacts = {}): number {
  const target = UNITS[to]
  return toBase(qty, from, target.dimension, facts) / target.factor
}

/** True when `unit` can be used for something measured in `dimension` given the facts. */
export function canConvert(unit: Unit, to: Dimension, facts: ConversionFacts = {}): boolean {
  try {
    toBase(1, unit, to, facts)
    return true
  } catch {
    return false
  }
}

/** Units offered in a recipe line for an item measured in `dimension`. */
export function usableUnits(dimension: Dimension, facts: ConversionFacts = {}): Unit[] {
  return UNIT_CODES.filter((u) => u !== 'portion' && canConvert(u, dimension, facts))
}
