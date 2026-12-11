// Display helpers used across screens. Money rules themselves live in core/money.ts.

import { formatMoney, formatPercent, formatUnitCost, type Currency } from '@/core/money'
import { UNITS, type BaseUnit, type Unit } from '@/core/units'

export { formatMoney, formatPercent, formatUnitCost }

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'kitchen'
  )
}

const BASE_LABEL: Record<BaseUnit, string> = { g: 'g', ml: 'ml', ea: 'each' }

/** "$0.0162 / g". Costs per gram or ml are easier to read per kg / L, so `scale` shows them that way. */
export function formatBaseCost(centsPerBase: number, base: BaseUnit, currency: Currency, scale = true): string {
  if (scale && base !== 'ea') {
    return `${formatMoney(centsPerBase * 1000, currency)} / ${base === 'g' ? 'kg' : 'L'}`
  }
  return `${formatUnitCost(centsPerBase, currency)} / ${BASE_LABEL[base]}`
}

/** "36 × 1 lb", "25 lb", "115 each". */
export function formatPack(packCount: number, packSize: number, packUnit: Unit): string {
  const label = packUnit === 'ea' ? 'ct' : UNITS[packUnit].label
  const size = `${formatQty(packSize)} ${label}`
  return packCount === 1 ? size : `${formatQty(packCount)} × ${size}`
}

export function formatQty(qty: number): string {
  if (!Number.isFinite(qty)) return '—'
  return Number.isInteger(qty) ? String(qty) : String(Number.parseFloat(qty.toFixed(3)))
}

export function formatSignedPercent(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—'
  const sign = ratio > 0 ? '+' : ratio < 0 ? '−' : ''
  return `${sign}${Math.abs(ratio * 100).toFixed(digits)}%`
}

export function formatPoints(gap: number | null | undefined): string {
  if (gap === null || gap === undefined) return '—'
  const sign = gap > 0 ? '+' : gap < 0 ? '−' : ''
  return `${sign}${Math.abs(gap * 100).toFixed(1)} pts`
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const shortDateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export function formatDate(value: Date | string): string {
  return dateFmt.format(new Date(value))
}

export function formatShortDate(value: Date | string): string {
  return shortDateFmt.format(new Date(value))
}

/** "2026-11" -> "November 2026" */
export function formatPeriod(period: string): string {
  return monthFmt.format(new Date(`${period}-01T00:00:00Z`))
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
}
