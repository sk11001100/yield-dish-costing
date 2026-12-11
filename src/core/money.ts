// Money rules, all in one place.
//
// - Stored prices (what a supplier charges, what a dish sells for) are integer cents.
// - Calculated costs (cost per gram, cost of 37 g of butter) are fractional cents held in a JS number while
//   calculating. They are never stored; they are rounded only when shown or exported, by `roundCents`.
// - Rounding is half away from zero to the cent. Suggested menu prices round *up* to a price step.

export type Cents = number

/** Rounds fractional cents to whole cents, half away from zero. */
export function roundCents(value: number): Cents {
  if (!Number.isFinite(value)) return 0
  // The small nudge stops float noise (2.675 * 100 = 267.49999999999997) from rounding down.
  const rounded = Math.sign(value) * Math.round(Math.abs(value) + 1e-7)
  return rounded === 0 ? 0 : rounded
}

/**
 * Parses a money string typed by a person or found in a supplier file into integer cents,
 * without going through a float: "$18.40" -> 1840, "1,299.5" -> 129950, "18" -> 1800.
 * Returns null when the text is not a price.
 */
export function parseMoney(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null
    input = input.toFixed(4)
  }
  let text = input.trim().replace(/[$€£\s]/g, '').replace(/^USD|^EUR|^GBP/i, '')
  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1)
  }
  if (text.startsWith('-')) {
    negative = true
    text = text.slice(1)
  }
  text = text.replace(/,/g, '')
  const match = /^(\d*)(?:\.(\d*))?$/.exec(text)
  if (!match || (match[1] === '' && !match[2])) return null
  const whole = match[1] === '' ? 0 : Number.parseInt(match[1], 10)
  const fraction = (match[2] ?? '').padEnd(3, '0')
  // Third decimal decides rounding of the second (half up).
  let cents = whole * 100 + Number.parseInt(fraction.slice(0, 2), 10)
  if (Number.parseInt(fraction[2], 10) >= 5) cents += 1
  return negative ? -cents : cents
}

/** Rounds a price up to the next multiple of `stepCents` (e.g. 50 -> prices end in .00 or .50). */
export function roundUpToStep(cents: number, stepCents: Cents): Cents {
  // Ignore float noise below a millionth of a cent so 1800.0000001 stays 1800.
  const c = cents - 1e-6
  if (stepCents <= 1) return Math.ceil(c)
  return Math.ceil(c / stepCents) * stepCents
}

export const CURRENCIES = {
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
  GBP: { symbol: '£', locale: 'en-GB' },
  CAD: { symbol: '$', locale: 'en-CA' },
  AUD: { symbol: '$', locale: 'en-AU' },
} as const

export type Currency = keyof typeof CURRENCIES
export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[]

const formatters = new Map<string, Intl.NumberFormat>()
function formatter(currency: Currency, digits: number): Intl.NumberFormat {
  const key = `${currency}:${digits}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat(CURRENCIES[currency].locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
    formatters.set(key, f)
  }
  return f
}

/** "$18.40". Fractional cents are rounded with `roundCents` first. */
export function formatMoney(cents: number, currency: Currency = 'USD'): string {
  return formatter(currency, 2).format(roundCents(cents) / 100)
}

/**
 * Small unit costs need more digits: "$0.0162 / g". Shows 4 decimals below ten cents, 2 above.
 */
export function formatUnitCost(cents: number, currency: Currency = 'USD'): string {
  const dollars = cents / 100
  return formatter(currency, Math.abs(dollars) < 0.1 ? 4 : 2).format(dollars)
}

/** Percent with one decimal: 0.2834 -> "28.3%". */
export function formatPercent(ratio: number, digits = 1): string {
  if (!Number.isFinite(ratio)) return '—'
  return `${(ratio * 100).toFixed(digits)}%`
}

/** Cents as a plain decimal string for inputs and exports: 1840 -> "18.40". */
export function centsToDecimal(cents: Cents): string {
  const rounded = roundCents(cents)
  const sign = rounded < 0 ? '-' : ''
  const abs = Math.abs(rounded)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}
