// Menu engineering (Kasavana & Smith): each dish is placed by popularity and by contribution margin.
//
// - Popularity is high when a dish's share of items sold is at least 70% of an equal share (0.7 / n).
// - Profitability is high when its margin is at least the sales-weighted average margin.
//
//                    high margin     low margin
//   high popularity  Star            Plowhorse
//   low popularity   Puzzle          Dog

export type Quadrant = 'star' | 'plowhorse' | 'puzzle' | 'dog'

export const QUADRANTS: Record<Quadrant, { label: string; advice: string }> = {
  star: { label: 'Star', advice: 'Popular and profitable. Keep the recipe and portion consistent; feature it.' },
  plowhorse: {
    label: 'Plowhorse',
    advice: 'Popular but low margin. Try a small price rise or a cheaper garnish or side.',
  },
  puzzle: {
    label: 'Puzzle',
    advice: 'Profitable but rarely ordered. Move it up the menu, rename it, or have staff recommend it.',
  },
  dog: { label: 'Dog', advice: 'Neither popular nor profitable. Rework it or take it off the menu.' },
}

export interface MenuItemSales {
  id: string
  sold: number
  priceCents: number
  costCents: number
}

export interface MenuItemResult extends MenuItemSales {
  marginCents: number
  /** Share of all items sold, 0-1. */
  mixPct: number
  /** Total margin this dish earned: margin x sold. */
  totalMarginCents: number
  highPopularity: boolean
  highMargin: boolean
  quadrant: Quadrant
}

export interface MenuAnalysis {
  items: MenuItemResult[]
  totalSold: number
  /** Mix share a dish needs to count as popular. */
  popularityThreshold: number
  /** Sales-weighted average margin. */
  averageMarginCents: number
  totalRevenueCents: number
  totalCostCents: number
  totalMarginCents: number
}

export function analyzeMenu(items: MenuItemSales[]): MenuAnalysis {
  const n = items.length
  const totalSold = items.reduce((s, i) => s + Math.max(0, i.sold), 0)
  const totalMargin = items.reduce((s, i) => s + (i.priceCents - i.costCents) * Math.max(0, i.sold), 0)
  const totalRevenue = items.reduce((s, i) => s + i.priceCents * Math.max(0, i.sold), 0)
  const averageMarginCents =
    totalSold > 0 ? totalMargin / totalSold : n > 0 ? items.reduce((s, i) => s + i.priceCents - i.costCents, 0) / n : 0
  const popularityThreshold = n > 0 ? 0.7 / n : 0

  const results = items.map((item): MenuItemResult => {
    const sold = Math.max(0, item.sold)
    const marginCents = item.priceCents - item.costCents
    const mixPct = totalSold > 0 ? sold / totalSold : 0
    const highPopularity = totalSold > 0 && mixPct >= popularityThreshold
    const highMargin = marginCents >= averageMarginCents - 1e-9
    const quadrant: Quadrant = highPopularity
      ? highMargin
        ? 'star'
        : 'plowhorse'
      : highMargin
        ? 'puzzle'
        : 'dog'
    return { ...item, sold, marginCents, mixPct, totalMarginCents: marginCents * sold, highPopularity, highMargin, quadrant }
  })

  return {
    items: results,
    totalSold,
    popularityThreshold,
    averageMarginCents,
    totalRevenueCents: totalRevenue,
    totalCostCents: totalRevenue - totalMargin,
    totalMarginCents: totalMargin,
  }
}
