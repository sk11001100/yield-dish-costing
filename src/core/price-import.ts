// Supplier price lists: read a table of rows (from CSV or Excel), map its columns, match each row to an
// ingredient, and preview the price changes before they are applied.

import { ingredientCost, type Purchase } from './costing'
import { parseMoney } from './money'
import { dimensionOf, type Unit } from './units'

export type ImportField = 'sku' | 'name' | 'price' | 'pack' | 'packCount' | 'packSize' | 'packUnit'

export const IMPORT_FIELDS: { field: ImportField; label: string; hint: string; required?: boolean }[] = [
  { field: 'sku', label: 'Item code', hint: "The supplier's product code (best for matching)" },
  { field: 'name', label: 'Description', hint: 'Product name, used when there is no code' },
  { field: 'price', label: 'Price', hint: 'Price per pack or case', required: true },
  { field: 'pack', label: 'Pack', hint: 'Whole pack text, e.g. "25 lb", "6/1 gal", "12 ct"' },
  { field: 'packCount', label: 'Packs per case', hint: 'Only if the pack is split into columns' },
  { field: 'packSize', label: 'Pack size', hint: 'Only if the pack is split into columns' },
  { field: 'packUnit', label: 'Pack unit', hint: 'Only if the pack is split into columns' },
]

/** Column index for each field (undefined = not in the file). */
export type ColumnMapping = Partial<Record<ImportField, number>>

const HEADER_HINTS: Record<ImportField, RegExp> = {
  sku: /^(sku|item ?(code|no|number|#)|code|product ?(code|id)|item ?id|supplier ?code|article)$/,
  name: /^(name|description|desc|item|product|item ?(name|description)|product ?name)$/,
  price: /^(price|case ?price|unit ?price|cost|pack ?price|net ?price|price ?\(?usd\)?|amount)$/,
  pack: /^(pack|pack ?size|size|packaging|unit ?size|uom|pack\/size|case ?pack)$/,
  packCount: /^(qty ?per ?case|packs? ?per ?case|count|case ?qty|inner ?packs?)$/,
  packSize: /^(size ?qty|unit ?qty|net ?qty|weight|net ?weight)$/,
  packUnit: /^(unit|units|uom unit|size ?unit|unit of measure)$/,
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[_.\-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Guesses which column holds which field from the header names. */
export function guessMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {}
  const used = new Set<number>()
  // Order matters: "pack" before "packUnit" so a single "Pack Size" column wins as the whole pack.
  const order: ImportField[] = ['sku', 'name', 'price', 'pack', 'packCount', 'packSize', 'packUnit']
  for (const field of order) {
    const index = headers.findIndex((h, i) => !used.has(i) && HEADER_HINTS[field].test(normalizeHeader(h)))
    if (index >= 0) {
      mapping[field] = index
      used.add(index)
    }
  }
  return mapping
}

const UNIT_ALIASES: Record<string, Unit> = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  oz: 'oz', ozs: 'oz', ounce: 'oz', ounces: 'oz',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', '#': 'lb',
  ml: 'ml', millilitre: 'ml', milliliter: 'ml', millilitres: 'ml', milliliters: 'ml',
  l: 'l', lt: 'l', ltr: 'l', litre: 'l', liter: 'l', litres: 'l', liters: 'l',
  'fl oz': 'fl_oz', floz: 'fl_oz', 'fl. oz': 'fl_oz', 'fluid ounce': 'fl_oz', 'fluid ounces': 'fl_oz',
  qt: 'qt', qts: 'qt', quart: 'qt', quarts: 'qt',
  gal: 'gal', gals: 'gal', gallon: 'gal', gallons: 'gal',
  cup: 'cup', cups: 'cup', tbsp: 'tbsp', tsp: 'tsp',
  ea: 'ea', each: 'ea', ct: 'ea', count: 'ea', pc: 'ea', pcs: 'ea', piece: 'ea', pieces: 'ea', unit: 'ea',
  units: 'ea', bunch: 'ea', bunches: 'ea', head: 'ea', heads: 'ea',
  dz: 'dozen', doz: 'dozen', dozen: 'dozen',
}

export function parseUnit(text: string): Unit | null {
  const t = text.toLowerCase().replace(/\.$/, '').replace(/\s+/g, ' ').trim()
  return UNIT_ALIASES[t] ?? null
}

const NUM = String.raw`(\d+\/\d+|\d+(?:\.\d+)?|\.\d+)`
const UNIT_RE = String.raw`(fl\.? ?oz|#|[a-z]+)`

function parseNumber(text: string): number {
  if (text.includes('/')) {
    const [a, b] = text.split('/').map(Number)
    return b ? a / b : Number.NaN
  }
  return Number(text)
}

/**
 * Reads pack text the way US foodservice price lists write it:
 * "25 lb", "25# sack", "6/1 gal", "6 x 1 gal", "4x2.5 kg", "12 ct", "1 dozen", "750ml", "case of 6 x 32 oz".
 */
export function parsePack(input: string): Pick<Purchase, 'packCount' | 'packSize' | 'packUnit'> | null {
  const text = input.toLowerCase().replace(/,/g, '').replace(/\s+/g, ' ').trim()
  if (!text) return null

  // "6/1 gal", "6 x 1 gal". "1/2 gal" is half a gallon, not one 2-gallon pack.
  const multi = new RegExp(String.raw`(\d+) ?(\/|x|×|\*) ?${NUM} ?${UNIT_RE}`).exec(text)
  if (multi && !(multi[1] === '1' && multi[2] === '/')) {
    const unit = parseUnit(multi[4])
    const size = parseNumber(multi[3])
    if (unit && size > 0) return { packCount: Number(multi[1]), packSize: size, packUnit: unit }
  }

  const single = new RegExp(String.raw`${NUM} ?${UNIT_RE}`).exec(text)
  if (single) {
    const unit = parseUnit(single[2])
    const size = parseNumber(single[1])
    if (unit && size > 0) return { packCount: 1, packSize: size, packUnit: unit }
  }

  // A bare unit ("each", "lb") means one of it.
  const bare = parseUnit(text)
  if (bare) return { packCount: 1, packSize: 1, packUnit: bare }
  return null
}

export interface ImportableIngredient {
  id: string
  name: string
  supplierSku: string | null
  supplierId: string | null
  purchase: Purchase
  yieldPct: number
}

export type RowStatus = 'update' | 'unchanged' | 'unmatched' | 'error'

export interface PreviewRow {
  rowIndex: number
  sku: string
  name: string
  priceText: string
  packText: string
  ingredientId: string | null
  matchedBy: 'sku' | 'name' | 'similar' | null
  oldPurchase: Purchase | null
  newPurchase: Purchase | null
  /** Change in cost per g / ml / ea, e.g. 0.12 for +12%. */
  changePct: number | null
  status: RowStatus
  message: string | null
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokens(name: string): Set<string> {
  return new Set(normalizeName(name).split(' ').filter((t) => t.length > 1))
}

function similarity(a: string, b: string): number {
  const ta = tokens(a)
  const tb = tokens(b)
  if (ta.size === 0 || tb.size === 0) return 0
  let shared = 0
  for (const t of ta) if (tb.has(t)) shared++
  return shared / (ta.size + tb.size - shared)
}

function cell(row: string[], index: number | undefined): string {
  return index === undefined ? '' : String(row[index] ?? '').trim()
}

/**
 * Builds the preview. `rows` are data rows (no header). `supplierId` limits code matching to one supplier
 * (codes are only unique per supplier); names match across all ingredients.
 */
export function previewImport(
  rows: string[][],
  mapping: ColumnMapping,
  ingredients: ImportableIngredient[],
  supplierId: string | null,
  overrides: Record<number, string | null> = {},
): PreviewRow[] {
  const bySku = new Map<string, ImportableIngredient>()
  const byName = new Map<string, ImportableIngredient>()
  for (const ing of ingredients) {
    if (ing.supplierSku && (!supplierId || ing.supplierId === supplierId)) bySku.set(ing.supplierSku.toLowerCase(), ing)
    byName.set(normalizeName(ing.name), ing)
  }
  const byId = new Map(ingredients.map((i) => [i.id, i]))

  return rows
    .map((row, rowIndex) => ({ row, rowIndex }))
    .filter(({ row }) => row.some((c) => String(c ?? '').trim() !== ''))
    .map(({ row, rowIndex }): PreviewRow => {
      const sku = cell(row, mapping.sku)
      const name = cell(row, mapping.name)
      const priceText = cell(row, mapping.price)
      const packText = [cell(row, mapping.packCount), cell(row, mapping.packSize), cell(row, mapping.packUnit)]
        .filter(Boolean)
        .join(mapping.packCount !== undefined && mapping.packSize !== undefined ? ' x ' : ' ')
      const packCell = cell(row, mapping.pack) || packText

      const base: PreviewRow = {
        rowIndex, sku, name, priceText, packText: packCell,
        ingredientId: null, matchedBy: null, oldPurchase: null, newPurchase: null, changePct: null,
        status: 'unmatched', message: null,
      }

      let ing: ImportableIngredient | undefined
      if (rowIndex in overrides) {
        const id = overrides[rowIndex]
        ing = id ? byId.get(id) : undefined
        if (ing) base.matchedBy = 'name'
        if (!ing) return { ...base, message: 'Skipped' }
      } else {
        ing = sku ? bySku.get(sku.toLowerCase()) : undefined
        if (ing) base.matchedBy = 'sku'
        if (!ing && name) {
          ing = byName.get(normalizeName(name))
          if (ing) base.matchedBy = 'name'
        }
        if (!ing && name) {
          const scored = ingredients
            .map((i) => ({ i, score: similarity(name, i.name) }))
            .filter((s) => s.score >= 0.5)
            .sort((a, b) => b.score - a.score)
          if (scored.length > 0 && (scored.length === 1 || scored[0].score > scored[1].score)) {
            ing = scored[0].i
            base.matchedBy = 'similar'
          }
        }
      }
      if (!ing) return { ...base, message: 'No matching ingredient' }

      const priceCents = parseMoney(priceText)
      const withIng = { ...base, ingredientId: ing.id, oldPurchase: ing.purchase }
      if (priceCents === null || priceCents <= 0) return { ...withIng, status: 'error', message: `Price "${priceText}" isn't a number` }

      let pack = ing.purchase as Pick<Purchase, 'packCount' | 'packSize' | 'packUnit'>
      if (packCell) {
        const parsed = parsePack(packCell)
        if (!parsed) return { ...withIng, status: 'error', message: `Can't read the pack "${packCell}"` }
        if (dimensionOf(parsed.packUnit) !== dimensionOf(ing.purchase.packUnit)) {
          return {
            ...withIng,
            status: 'error',
            message: `Pack is now sold by ${dimensionOf(parsed.packUnit)}, was by ${dimensionOf(ing.purchase.packUnit)}`,
          }
        }
        pack = parsed
      }

      const newPurchase: Purchase = { priceCents, packCount: pack.packCount, packSize: pack.packSize, packUnit: pack.packUnit }
      const oldCost = ingredientCost({ purchase: ing.purchase, yieldPct: ing.yieldPct }).perBaseAsPurchased
      const newCost = ingredientCost({ purchase: newPurchase, yieldPct: ing.yieldPct }).perBaseAsPurchased
      const changePct = oldCost > 0 ? newCost / oldCost - 1 : null
      const unchanged =
        newPurchase.priceCents === ing.purchase.priceCents &&
        newPurchase.packCount === ing.purchase.packCount &&
        newPurchase.packSize === ing.purchase.packSize &&
        newPurchase.packUnit === ing.purchase.packUnit
      return {
        ...withIng,
        newPurchase,
        changePct,
        status: unchanged ? 'unchanged' : 'update',
        message: base.matchedBy === 'similar' ? `Matched by similar name: ${ing.name}` : null,
      }
    })
}
