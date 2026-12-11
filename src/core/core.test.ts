import { describe, expect, it } from 'vitest'
import { costAllRecipes, costRecipe, CycleError, ingredientCost, makeContext, wouldCreateCycle, type IngredientInput, type RecipeInput } from './costing'
import { analyzeMenu } from './menu-engineering'
import { centsToDecimal, formatMoney, formatUnitCost, parseMoney, roundCents, roundUpToStep } from './money'
import { guessMapping, parsePack, previewImport, type ImportableIngredient } from './price-import'
import { checkPrice, suggestPrice } from './pricing'
import { ConversionError, convert, toBase, usableUnits } from './units'
import { applyAdjustments, runScenario } from './what-if'

const close = (a: number, b: number, digits = 6) => expect(a).toBeCloseTo(b, digits)

describe('units', () => {
  it('converts within a dimension', () => {
    close(convert(1, 'lb', 'g'), 453.59237)
    close(convert(16, 'oz', 'lb'), 1)
    close(convert(1, 'gal', 'qt'), 4)
    close(convert(3, 'tsp', 'tbsp'), 1)
    close(convert(1, 'cup', 'ml'), 236.5882365)
    close(convert(2, 'dozen', 'ea'), 24)
  })

  it('converts volume to weight with a density', () => {
    // 1 cup of flour at 0.53 g/ml is about 125 g
    close(toBase(1, 'cup', 'mass', { densityGPerMl: 0.53 }), 125.3917653, 4)
    close(toBase(100, 'g', 'volume', { densityGPerMl: 0.91 }), 109.8901099, 4)
  })

  it('converts count to weight with an item weight', () => {
    close(toBase(3, 'ea', 'mass', { gramsPerEach: 50 }), 150)
    close(toBase(1, 'dozen', 'mass', { gramsPerEach: 50 }), 600)
    // count -> volume needs both
    close(toBase(2, 'ea', 'volume', { gramsPerEach: 50, densityGPerMl: 1.03 }), 97.0873786, 4)
  })

  it('explains what is missing', () => {
    expect(() => toBase(1, 'cup', 'mass')).toThrow(ConversionError)
    expect(() => toBase(1, 'cup', 'mass')).toThrow(/density/)
    expect(() => toBase(1, 'ea', 'mass')).toThrow(/weight per item/)
  })

  it('lists usable units for a line', () => {
    expect(usableUnits('mass')).toEqual(['g', 'kg', 'oz', 'lb'])
    expect(usableUnits('mass', { densityGPerMl: 1 })).toContain('cup')
    expect(usableUnits('count')).toEqual(['ea', 'dozen'])
  })
})

describe('money', () => {
  it('parses prices without floats', () => {
    expect(parseMoney('$18.40')).toBe(1840)
    expect(parseMoney('1,299.5')).toBe(129950)
    expect(parseMoney('18')).toBe(1800)
    expect(parseMoney('.99')).toBe(99)
    expect(parseMoney('2.675')).toBe(268)
    expect(parseMoney('(4.10)')).toBe(-410)
    expect(parseMoney(32.1)).toBe(3210)
    expect(parseMoney('abc')).toBeNull()
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('1.2.3')).toBeNull()
  })

  it('rounds half away from zero, ignoring float noise', () => {
    expect(roundCents(2.675 * 100)).toBe(268)
    expect(roundCents(12.5)).toBe(13)
    expect(roundCents(-12.5)).toBe(-13)
    expect(roundCents(12.4999)).toBe(12)
    expect(roundCents(Number.NaN)).toBe(0)
  })

  it('rounds suggested prices up to a step', () => {
    expect(roundUpToStep(1801, 50)).toBe(1850)
    expect(roundUpToStep(1800, 50)).toBe(1800)
    expect(roundUpToStep(1800.0000001, 50)).toBe(1800)
    expect(roundUpToStep(1234.2, 1)).toBe(1235)
  })

  it('formats', () => {
    expect(formatMoney(1840)).toBe('$18.40')
    expect(formatMoney(184.6)).toBe('$1.85')
    expect(formatUnitCost(0.16226)).toBe('$0.0016')
    expect(formatUnitCost(29.17)).toBe('$0.29')
    expect(centsToDecimal(1840)).toBe('18.40')
    expect(centsToDecimal(-5)).toBe('-0.05')
  })
})

// A small kitchen to test against.
const flour: IngredientInput = {
  id: 'flour', name: 'Flour', category: 'Dry goods', allergens: ['gluten'], yieldPct: 100, densityGPerMl: 0.53,
  purchase: { priceCents: 1840, packCount: 1, packSize: 25, packUnit: 'lb' }, // $18.40 / 25 lb sack
}
const butter: IngredientInput = {
  id: 'butter', name: 'Butter', category: 'Dairy', allergens: ['milk'], yieldPct: 100,
  purchase: { priceCents: 9600, packCount: 36, packSize: 1, packUnit: 'lb' }, // 36 x 1 lb, $96
}
const salmon: IngredientInput = {
  id: 'salmon', name: 'Whole salmon', category: 'Seafood', allergens: ['fish'], yieldPct: 55,
  purchase: { priceCents: 9900, packCount: 1, packSize: 10, packUnit: 'lb' }, // $9.90 / lb whole
}
const eggs: IngredientInput = {
  id: 'eggs', name: 'Eggs', category: 'Dairy', allergens: ['eggs'], yieldPct: 100, gramsPerEach: 50,
  purchase: { priceCents: 5400, packCount: 15, packSize: 1, packUnit: 'dozen' }, // 15 dozen case, $54
}
const water: IngredientInput = {
  id: 'water', name: 'Water', allergens: [], yieldPct: 100,
  purchase: { priceCents: 0, packCount: 1, packSize: 1, packUnit: 'l' },
}

const dough: RecipeInput = {
  id: 'dough', name: 'Pastry dough', yieldQty: 1, yieldUnit: 'kg',
  lines: [
    { kind: 'ingredient', ingredientId: 'flour', qty: 500, unit: 'g' },
    { kind: 'ingredient', ingredientId: 'butter', qty: 250, unit: 'g' },
    { kind: 'ingredient', ingredientId: 'eggs', qty: 2, unit: 'ea' },
    { kind: 'ingredient', ingredientId: 'water', qty: 100, unit: 'ml' },
  ],
}
const tart: RecipeInput = {
  id: 'tart', name: 'Salmon tart', yieldQty: 4, yieldUnit: 'portion',
  lines: [
    { kind: 'recipe', recipeId: 'dough', qty: 300, unit: 'g' },
    { kind: 'ingredient', ingredientId: 'salmon', qty: 400, unit: 'g' },
    { kind: 'ingredient', ingredientId: 'eggs', qty: 3, unit: 'ea' },
  ],
}

const perG = (cents: number, lb: number) => cents / (lb * 453.59237)

describe('ingredient cost', () => {
  it('turns a pack price into cost per base unit', () => {
    const c = ingredientCost(flour)
    expect(c.dimension).toBe('mass')
    close(c.perBaseAsPurchased, perG(1840, 25))
    close(c.perBaseUsable, perG(1840, 25))
  })

  it('applies yield loss', () => {
    const c = ingredientCost(salmon)
    close(c.perBaseUsable, perG(9900, 10) / 0.55)
  })

  it('handles case packs and counts', () => {
    close(ingredientCost(butter).perBaseAsPurchased, perG(9600, 36))
    close(ingredientCost(eggs).perBaseAsPurchased, 5400 / 180) // 30 cents an egg
  })

  it('treats a zero or missing yield as 100%', () => {
    close(ingredientCost({ ...flour, yieldPct: 0 }).perBaseUsable, perG(1840, 25))
  })
})

describe('recipe cost', () => {
  const ctx = makeContext([flour, butter, salmon, eggs, water], [dough, tart])

  it('adds up lines', () => {
    const c = costRecipe('dough', ctx)
    const expected = 500 * perG(1840, 25) + 250 * perG(9600, 36) + 2 * 30
    close(c.totalCents, expected)
    close(c.perBaseCents, expected / 1000)
    expect(c.allergens).toEqual(['gluten', 'eggs', 'milk'])
    expect(c.errors).toEqual([])
  })

  it('rolls sub-recipes up into dishes', () => {
    const doughTotal = 500 * perG(1840, 25) + 250 * perG(9600, 36) + 60
    const expected = 300 * (doughTotal / 1000) + 400 * (perG(9900, 10) / 0.55) + 90
    const c = costRecipe('tart', ctx)
    close(c.totalCents, expected)
    close(c.perYieldUnitCents, expected / 4)
    expect(c.allergens).toEqual(['gluten', 'eggs', 'fish', 'milk'])
    expect(c.ingredientIds.sort()).toEqual(['butter', 'eggs', 'flour', 'salmon', 'water'])
  })

  it('uses a sub-recipe by volume when it has a density', () => {
    const sauce: RecipeInput = { ...dough, id: 'sauce', name: 'Sauce', densityGPerMl: 1.1 }
    const dish: RecipeInput = {
      id: 'dish', name: 'Dish', yieldQty: 1, yieldUnit: 'portion',
      lines: [{ kind: 'recipe', recipeId: 'sauce', qty: 100, unit: 'ml' }],
    }
    const all = costAllRecipes(makeContext([flour, butter, eggs, water], [sauce, dish]))
    close(all.get('dish')!.totalCents, 110 * all.get('sauce')!.perBaseCents)
  })

  it('reports a missing density instead of guessing', () => {
    const r: RecipeInput = {
      id: 'r', name: 'R', yieldQty: 1, yieldUnit: 'portion',
      lines: [
        { kind: 'ingredient', ingredientId: 'butter', qty: 1, unit: 'cup' },
        { kind: 'ingredient', ingredientId: 'flour', qty: 100, unit: 'g' },
      ],
    }
    const c = costRecipe('r', makeContext([butter, flour], [r]))
    expect(c.lines[0].costCents).toBeNull()
    expect(c.lines[0].error).toMatch(/Butter.*density/)
    close(c.totalCents, 100 * perG(1840, 25))
    expect(c.errors).toHaveLength(1)
  })

  it('detects recipe loops', () => {
    const a: RecipeInput = { id: 'a', name: 'A', yieldQty: 1, yieldUnit: 'kg', lines: [{ kind: 'recipe', recipeId: 'b', qty: 1, unit: 'g' }] }
    const b: RecipeInput = { id: 'b', name: 'B', yieldQty: 1, yieldUnit: 'kg', lines: [{ kind: 'recipe', recipeId: 'a', qty: 1, unit: 'g' }] }
    const ctx2 = makeContext([], [a, b])
    expect(() => costRecipe('a', ctx2)).toThrow(CycleError)
    const all = costAllRecipes(ctx2)
    expect(all.get('a')!.errors[0]).toMatch(/Recipe loop/)
    expect(wouldCreateCycle('dough', 'tart', ctx.recipes)).toBe(true)
    expect(wouldCreateCycle('tart', 'dough', ctx.recipes)).toBe(false)
    expect(wouldCreateCycle('tart', 'tart', ctx.recipes)).toBe(true)
  })
})

describe('pricing', () => {
  it('suggests a price from a target food cost', () => {
    expect(suggestPrice(540, 0.3, 50)).toBe(1800)
    expect(suggestPrice(541, 0.3, 50)).toBe(1850)
    expect(suggestPrice(541, 0.3, 1)).toBe(1804)
    expect(suggestPrice(0, 0.3)).toBeNull()
  })

  it('flags dishes over target', () => {
    const ok = checkPrice(540, 1800, 0.3)
    expect(ok.foodCostPct).toBeCloseTo(0.3)
    expect(ok.overTarget).toBe(false)
    expect(ok.marginCents).toBe(1260)
    const over = checkPrice(600, 1800, 0.3)
    expect(over.overTarget).toBe(true)
    expect(over.gap).toBeCloseTo(0.0333333)
    expect(checkPrice(600, null, 0.3).foodCostPct).toBeNull()
  })
})

describe('menu engineering', () => {
  it('places dishes in the four quadrants', () => {
    // 4 dishes: popularity threshold = 0.7 / 4 = 17.5% of 1000 = 175 sold
    const a = analyzeMenu([
      { id: 'star', sold: 400, priceCents: 2800, costCents: 800 }, // margin 2000
      { id: 'plow', sold: 350, priceCents: 1600, costCents: 600 }, // margin 1000
      { id: 'puzzle', sold: 100, priceCents: 3400, costCents: 1000 }, // margin 2400
      { id: 'dog', sold: 150, priceCents: 1400, costCents: 700 }, // margin 700
    ])
    expect(a.totalSold).toBe(1000)
    close(a.popularityThreshold, 0.175)
    // (2000*400 + 1000*350 + 2400*100 + 700*150) / 1000 = 1495
    close(a.averageMarginCents, 1495)
    expect(Object.fromEntries(a.items.map((i) => [i.id, i.quadrant]))).toEqual({
      star: 'star', plow: 'plowhorse', puzzle: 'puzzle', dog: 'dog',
    })
    expect(a.totalMarginCents).toBe(1495000)
  })

  it('copes with no sales', () => {
    const a = analyzeMenu([{ id: 'x', sold: 0, priceCents: 1000, costCents: 300 }])
    expect(a.items[0].quadrant).toBe('puzzle')
    expect(analyzeMenu([]).items).toEqual([])
  })
})

describe('what-if', () => {
  const dishes = [{ recipeId: 'tart', name: 'Salmon tart', priceCents: 1600, targetPct: 0.3 }]

  it('changes prices by ingredient and by category, stacking', () => {
    const out = applyAdjustments([flour, butter, eggs], [
      { kind: 'category', category: 'dairy', pct: 10 },
      { kind: 'ingredient', ingredientId: 'butter', pct: 10 },
    ])
    expect(out[0].purchase.priceCents).toBe(1840)
    expect(out[1].purchase.priceCents).toBe(11616) // 9600 * 1.1 * 1.1
    expect(out[2].purchase.priceCents).toBe(5940)
  })

  it('finds dishes pushed over target', () => {
    const base = runScenario([flour, butter, salmon, eggs, water], [dough, tart], dishes, [])[0]
    expect(base.costAfter).toBeCloseTo(base.costBefore)
    expect(base.overTargetBefore).toBe(false) // ~ $4.42 on $16 = 27.6%
    const hit = runScenario([flour, butter, salmon, eggs, water], [dough, tart], dishes, [
      { kind: 'category', category: 'Seafood', pct: 20 },
    ])[0]
    expect(hit.costAfter).toBeGreaterThan(hit.costBefore)
    expect(hit.overTargetAfter).toBe(true)
    expect(hit.newlyOverTarget).toBe(true)
    expect(hit.suggestedPriceAfter).toBeGreaterThan(1600)
  })
})

describe('price import', () => {
  it('reads pack text', () => {
    expect(parsePack('25 lb')).toEqual({ packCount: 1, packSize: 25, packUnit: 'lb' })
    expect(parsePack('25# sack')).toEqual({ packCount: 1, packSize: 25, packUnit: 'lb' })
    expect(parsePack('6/1 gal')).toEqual({ packCount: 6, packSize: 1, packUnit: 'gal' })
    expect(parsePack('6 x 1 GAL')).toEqual({ packCount: 6, packSize: 1, packUnit: 'gal' })
    expect(parsePack('4x2.5 kg')).toEqual({ packCount: 4, packSize: 2.5, packUnit: 'kg' })
    expect(parsePack('case of 6 x 32 fl oz')).toEqual({ packCount: 6, packSize: 32, packUnit: 'fl_oz' })
    expect(parsePack('1/2 gal')).toEqual({ packCount: 1, packSize: 0.5, packUnit: 'gal' })
    expect(parsePack('12 ct')).toEqual({ packCount: 1, packSize: 12, packUnit: 'ea' })
    expect(parsePack('750ml')).toEqual({ packCount: 1, packSize: 750, packUnit: 'ml' })
    expect(parsePack('15 dz')).toEqual({ packCount: 1, packSize: 15, packUnit: 'dozen' })
    expect(parsePack('each')).toEqual({ packCount: 1, packSize: 1, packUnit: 'ea' })
    expect(parsePack('6/#10 can')).toBeNull()
    expect(parsePack('')).toBeNull()
  })

  it('guesses columns from headers', () => {
    expect(guessMapping(['Item #', 'Description', 'Pack/Size', 'Case Price'])).toEqual({ sku: 0, name: 1, pack: 2, price: 3 })
    expect(guessMapping(['SKU', 'Product Name', 'Qty per case', 'Unit', 'Price'])).toEqual({
      sku: 0, name: 1, packCount: 2, packUnit: 3, price: 4,
    })
  })

  const importable: ImportableIngredient[] = [
    { id: 'flour', name: 'All-purpose flour', supplierSku: 'DG-100', supplierId: 's1', purchase: flour.purchase, yieldPct: 100 },
    { id: 'butter', name: 'Unsalted butter', supplierSku: 'DA-200', supplierId: 's2', purchase: butter.purchase, yieldPct: 100 },
    { id: 'salmon', name: 'Salmon, whole Atlantic', supplierSku: null, supplierId: 's1', purchase: salmon.purchase, yieldPct: 55 },
  ]

  it('matches rows by code, name and similar name, and previews changes', () => {
    const mapping = { sku: 0, name: 1, pack: 2, price: 3 }
    const rows = [
      ['DG-100', 'AP flour', '25 lb', '$20.24'], // by code, +10%
      ['', 'UNSALTED BUTTER', '36/1 lb', '96.00'], // by name, unchanged
      ['', 'Atlantic salmon whole', '10 lb', '108.90'], // similar name
      ['X-1', 'Saffron', '1 oz', '30'], // unmatched
      ['DG-100', 'AP flour', '2 gal', '20'], // wrong dimension
      ['', 'Unsalted butter', '36/1 lb', 'call'], // bad price
      ['', '', '', ''], // blank row skipped
    ]
    const preview = previewImport(rows, mapping, importable, 's1')
    expect(preview).toHaveLength(6)
    expect(preview.map((p) => p.status)).toEqual(['update', 'unchanged', 'update', 'unmatched', 'error', 'error'])
    expect(preview[0].matchedBy).toBe('sku')
    expect(preview[0].changePct).toBeCloseTo(0.1)
    expect(preview[1].matchedBy).toBe('name')
    expect(preview[2].matchedBy).toBe('similar')
    expect(preview[2].ingredientId).toBe('salmon')
    expect(preview[4].message).toMatch(/volume/)
  })

  it('keeps the current pack when the file has only prices, and honours manual matches', () => {
    const preview = previewImport([['Saffron', '19.50']], { name: 0, price: 1 }, importable, null, { 0: 'flour' })
    expect(preview[0].ingredientId).toBe('flour')
    expect(preview[0].newPurchase).toEqual({ priceCents: 1950, packCount: 1, packSize: 25, packUnit: 'lb' })
    const skipped = previewImport([['All-purpose flour', '19.50']], { name: 0, price: 1 }, importable, null, { 0: null })
    expect(skipped[0].status).toBe('unmatched')
  })
})
