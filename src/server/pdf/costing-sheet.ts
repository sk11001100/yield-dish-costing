// One-page PDF costing sheet for a dish or batch recipe (pdf-lib, standard fonts, no external files).

import '@tanstack/react-start/server-only'
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'
import { allergenLabel, type Allergen } from '@/core/allergens'
import type { RecipeCost } from '@/core/costing'
import { formatMoney, formatPercent, type Currency } from '@/core/money'
import type { PriceCheck } from '@/core/pricing'
import { UNITS, type Unit } from '@/core/units'
import { formatQty } from '@/lib/format'

export interface SheetLine {
  name: string
  isBatch: boolean
  qty: number
  unit: Unit
  note: string | null
  costCents: number | null
}

export interface SheetInput {
  businessName: string
  name: string
  kind: 'dish' | 'prep'
  category: string
  description: string | null
  method: string | null
  yieldQty: number
  yieldUnit: Unit
  lines: SheetLine[]
  cost: RecipeCost
  currency: Currency
  /** Null hides prices and margins (for the chef role). */
  pricing: (PriceCheck & { targetPct: number }) | null
  printedAt: Date
}

const INK = rgb(0.13, 0.12, 0.11)
const MUTED = rgb(0.45, 0.43, 0.4)
const RULE = rgb(0.87, 0.85, 0.82)
const GREEN = rgb(0.12, 0.37, 0.24)
const RED = rgb(0.72, 0.16, 0.12)
const SOFT = rgb(0.965, 0.957, 0.94)

export async function buildCostingSheet(input: SheetInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`${input.name} costing sheet`)
  doc.setAuthor(input.businessName)
  doc.setCreator('Yield')
  const page = doc.addPage([612, 792]) // US Letter
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const mono = await doc.embedFont(StandardFonts.Courier)

  const M = 48
  const W = 612 - M * 2
  let y = 792 - M
  const money = (c: number | null) => (c === null ? '-' : formatMoney(c, input.currency))

  // Header
  text(page, input.businessName.toUpperCase(), M, y, regular, 8.5, MUTED, 0.6)
  text(page, `Costing sheet  ·  ${input.printedAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`, M + W, y, regular, 8.5, MUTED, 0, 'right')
  y -= 26
  text(page, input.name, M, y, bold, 22, INK)
  y -= 17
  const yieldText =
    input.kind === 'dish'
      ? `${input.category}  ·  makes ${formatQty(input.yieldQty)} portion${input.yieldQty === 1 ? '' : 's'}`
      : `Batch recipe  ·  ${input.category}  ·  makes ${formatQty(input.yieldQty)} ${UNITS[input.yieldUnit].label}`
  text(page, yieldText, M, y, regular, 10, MUTED)
  if (input.description) {
    y -= 15
    for (const line of wrap(input.description, regular, 10, W)) {
      text(page, line, M, y, regular, 10, INK)
      y -= 13
    }
    y += 13
  }
  y -= 22

  // Ingredient table
  const cols = { name: M, qty: M + 290, cost: M + 400, share: M + W }
  text(page, 'INGREDIENT', cols.name, y, bold, 8, MUTED, 0.5)
  text(page, 'QUANTITY', cols.qty, y, bold, 8, MUTED, 0.5, 'right')
  text(page, 'COST', cols.cost, y, bold, 8, MUTED, 0.5, 'right')
  text(page, 'SHARE', cols.share, y, bold, 8, MUTED, 0.5, 'right')
  y -= 8
  rule(page, M, y, W)
  y -= 15

  const total = input.cost.totalCents
  for (const l of input.lines) {
    if (y < 250) {
      text(page, `+ ${input.lines.length - input.lines.indexOf(l)} more lines`, cols.name, y, regular, 9, MUTED)
      y -= 16
      break
    }
    const name = l.isBatch ? `${l.name}  (batch recipe)` : l.name
    text(page, truncate(name, regular, 9.5, 270), cols.name, y, l.isBatch ? bold : regular, 9.5, INK)
    if (l.note) text(page, truncate(l.note, regular, 8, 270), cols.name, y - 10, regular, 8, MUTED)
    text(page, `${formatQty(l.qty)} ${UNITS[l.unit].label}`, cols.qty, y, mono, 9.5, INK, 0, 'right')
    text(page, money(l.costCents), cols.cost, y, mono, 9.5, l.costCents === null ? RED : INK, 0, 'right')
    const share = l.costCents !== null && total > 0 ? l.costCents / total : 0
    text(page, `${Math.round(share * 100)}%`, cols.share, y, mono, 9.5, MUTED, 0, 'right')
    // a small share bar
    page.drawRectangle({ x: cols.cost + 14, y: y + 1, width: 60, height: 4, color: SOFT })
    page.drawRectangle({ x: cols.cost + 14, y: y + 1, width: Math.max(0.5, 60 * share), height: 4, color: GREEN, opacity: 0.7 })
    y -= l.note ? 25 : 17
  }
  rule(page, M, y + 6, W)
  y -= 12

  // Totals
  const perPortion = input.cost.perYieldUnitCents
  text(page, input.kind === 'dish' ? 'Batch cost' : 'Total batch cost', cols.name, y, regular, 10, MUTED)
  text(page, money(total), cols.cost, y, mono, 10, INK, 0, 'right')
  y -= 16
  if (input.kind === 'dish') {
    text(page, 'Cost per portion', cols.name, y, bold, 11, INK)
    text(page, money(perPortion), cols.cost, y, mono, 11, INK, 0, 'right')
  } else {
    const dim = UNITS[input.yieldUnit].dimension
    const label = dim === 'mass' ? 'Cost per kg' : dim === 'volume' ? 'Cost per litre' : `Cost per ${UNITS[input.yieldUnit].label}`
    const value = dim === 'count' ? input.cost.perBaseCents : input.cost.perBaseCents * 1000
    text(page, label, cols.name, y, bold, 11, INK)
    text(page, money(value), cols.cost, y, mono, 11, INK, 0, 'right')
  }
  y -= 30

  // Pricing box
  if (input.pricing && input.kind === 'dish') {
    const p = input.pricing
    const boxH = 58
    page.drawRectangle({ x: M, y: y - boxH + 14, width: W, height: boxH, color: SOFT, borderColor: RULE, borderWidth: 0.6 })
    const cells: [string, string, typeof INK][] = [
      ['Menu price', money(p.priceCents), INK],
      ['Food cost', p.foodCostPct === null ? '-' : formatPercent(p.foodCostPct), p.overTarget ? RED : INK],
      ['Target', formatPercent(p.targetPct, 0), INK],
      ['Margin', money(p.marginCents), GREEN],
      ['Suggested price', money(p.suggestedPriceCents), INK],
    ]
    const cw = W / cells.length
    cells.forEach(([label, value, color], i) => {
      text(page, label.toUpperCase(), M + 14 + i * cw, y - 4, regular, 7.5, MUTED, 0.5)
      text(page, value, M + 14 + i * cw, y - 24, bold, 14, color)
    })
    y -= boxH + 4
    if (p.overTarget) {
      text(page, `Food cost is over target. ${money(p.suggestedPriceCents)} brings it back to ${formatPercent(p.targetPct, 0)}.`, M, y, regular, 9, RED)
      y -= 14
    }
    y -= 14
  }

  // Allergens
  text(page, 'ALLERGENS', M, y, bold, 8, MUTED, 0.5)
  y -= 14
  const allergens = input.cost.allergens.length ? input.cost.allergens.map((a: Allergen) => allergenLabel(a)).join(', ') : 'None of the 14 major allergens'
  for (const line of wrap(allergens, regular, 10, W)) {
    text(page, line, M, y, regular, 10, INK)
    y -= 13
  }
  y -= 14

  // Method, as much as fits
  if (input.method && y > 110) {
    text(page, 'METHOD', M, y, bold, 8, MUTED, 0.5)
    y -= 14
    for (const para of input.method.split(/\n+/)) {
      for (const line of wrap(para, regular, 9.5, W)) {
        if (y < 80) break
        text(page, line, M, y, regular, 9.5, INK)
        y -= 12.5
      }
      y -= 4
    }
  }

  if (input.cost.errors.length) {
    text(page, `Some lines have no cost: ${input.cost.errors[0]}`, M, 70, regular, 8.5, RED)
  }

  rule(page, M, 56, W)
  text(page, 'Costs use current supplier prices and usable yield after trimming. Made with Yield.', M, 42, regular, 7.5, MUTED)
  return doc.save()
}

/** Drops characters the standard PDF fonts can't draw (e.g. emoji) instead of failing. */
function safe(value: string, font: PDFFont): string {
  let out = ''
  for (const ch of value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/–|—/g, '-').replace(/→/g, '->')) {
    try {
      font.encodeText(ch)
      out += ch
    } catch {
      out += ''
    }
  }
  return out
}

function text(
  page: PDFPage,
  value: string,
  x: number,
  y: number,
  font: PDFFont,
  size: number,
  color = INK,
  _spacing = 0,
  align: 'left' | 'right' = 'left',
) {
  const s = safe(value, font)
  const width = font.widthOfTextAtSize(s, size)
  page.drawText(s, { x: align === 'right' ? x - width : x, y, size, font, color })
}

function rule(page: PDFPage, x: number, y: number, width: number) {
  page.drawLine({ start: { x, y }, end: { x: x + width, y }, thickness: 0.6, color: RULE })
}

function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(value, font).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    const next = current ? `${current} ${w}` : w
    if (font.widthOfTextAtSize(next, size) > width && current) {
      lines.push(current)
      current = w
    } else current = next
  }
  if (current) lines.push(current)
  return lines
}

function truncate(value: string, font: PDFFont, size: number, width: number): string {
  let s = safe(value, font)
  if (font.widthOfTextAtSize(s, size) <= width) return s
  while (s.length > 1 && font.widthOfTextAtSize(`${s}...`, size) > width) s = s.slice(0, -1)
  return `${s}...`
}
