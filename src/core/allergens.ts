// The 14 major allergens (EU Regulation 1169/2011 and UK Natasha's Law list).
export const ALLERGENS = [
  { code: 'gluten', label: 'Cereals containing gluten' },
  { code: 'crustaceans', label: 'Crustaceans' },
  { code: 'eggs', label: 'Eggs' },
  { code: 'fish', label: 'Fish' },
  { code: 'peanuts', label: 'Peanuts' },
  { code: 'soy', label: 'Soybeans' },
  { code: 'milk', label: 'Milk' },
  { code: 'tree_nuts', label: 'Tree nuts' },
  { code: 'celery', label: 'Celery' },
  { code: 'mustard', label: 'Mustard' },
  { code: 'sesame', label: 'Sesame' },
  { code: 'sulphites', label: 'Sulphites' },
  { code: 'lupin', label: 'Lupin' },
  { code: 'molluscs', label: 'Molluscs' },
] as const

export type Allergen = (typeof ALLERGENS)[number]['code']
export const ALLERGEN_CODES = ALLERGENS.map((a) => a.code) as Allergen[]

const LABELS = Object.fromEntries(ALLERGENS.map((a) => [a.code, a.label])) as Record<Allergen, string>

/** Short labels for chips: "Gluten", "Tree nuts". */
const SHORT: Partial<Record<Allergen, string>> = { gluten: 'Gluten', soy: 'Soy' }

export function allergenLabel(code: Allergen, short = false): string {
  return (short && SHORT[code]) || LABELS[code]
}

export function isAllergen(value: string): value is Allergen {
  return (ALLERGEN_CODES as string[]).includes(value)
}

/** Sorts allergens into the standard list order. */
export function sortAllergens(list: Iterable<Allergen>): Allergen[] {
  const set = new Set(list)
  return ALLERGEN_CODES.filter((a) => set.has(a))
}
