// Sample business: Harbor Street Kitchen, a fictional bistro. Prices are realistic US foodservice
// case prices (late 2026). Everything here is made up for the demo.

import type { Allergen } from '@/core/allergens'
import type { Unit } from '@/core/units'

export const BUSINESS = { name: 'Harbor Street Kitchen', slug: 'harbor-street-kitchen' }

export const DEMO_PASSWORD = 'yield-demo-2026'

export const DEMO_USERS = [
  { key: 'owner', name: 'Maya Torres', email: 'owner@harborstreet.demo', role: 'owner', title: 'Owner' },
  { key: 'chef', name: 'Daniel Reyes', email: 'chef@harborstreet.demo', role: 'chef', title: 'Head chef' },
  { key: 'viewer', name: 'Priya Shah', email: 'viewer@harborstreet.demo', role: 'viewer', title: 'Bookkeeper' },
] as const

export const SUPPLIERS = {
  harborline: {
    name: 'Harborline Seafood Co.',
    contactName: 'Tom Okafor',
    email: 'orders@harborline.example',
    phone: '(207) 555-0142',
    deliveryDays: 'Tue, Fri',
  },
  greenleaf: {
    name: 'Greenleaf Produce',
    contactName: 'Ana Lindqvist',
    email: 'sales@greenleafproduce.example',
    phone: '(207) 555-0187',
    deliveryDays: 'Mon, Wed, Fri',
  },
  cascade: {
    name: 'Cascade Foodservice',
    contactName: 'Rob Delaney',
    email: 'rob.delaney@cascadefs.example',
    phone: '(800) 555-0110',
    deliveryDays: 'Mon, Thu',
  },
  bellwether: {
    name: 'Bellwether Meats',
    contactName: 'Grace Whitfield',
    email: 'orders@bellwethermeats.example',
    phone: '(207) 555-0163',
    deliveryDays: 'Wed, Sat',
  },
} as const

export type SupplierKey = keyof typeof SUPPLIERS

export interface SeedIngredient {
  name: string
  category: string
  supplier: SupplierKey
  sku: string
  /** Case price in dollars, as written on the invoice. */
  price: string
  pack: [count: number, size: number, unit: Unit]
  label?: string
  yieldPct?: number
  density?: number
  each?: number
  allergens?: Allergen[]
  /** Price drift over the last six months, used to build price history. Positive = prices rose. */
  trend?: number
}

export const INGREDIENTS: SeedIngredient[] = [
  // Seafood
  { name: 'Atlantic salmon, whole', category: 'Seafood', supplier: 'harborline', sku: 'HS-1102', price: '92.50', pack: [1, 10, 'lb'], label: 'fish, about 10 lb', yieldPct: 55, allergens: ['fish'], trend: 0.06 },
  { name: 'Sea scallops U10', category: 'Seafood', supplier: 'harborline', sku: 'HS-2210', price: '142.00', pack: [1, 5, 'lb'], label: 'bag', yieldPct: 96, allergens: ['molluscs'], trend: 0.09 },
  { name: 'PEI mussels', category: 'Seafood', supplier: 'harborline', sku: 'HS-2301', price: '36.00', pack: [1, 10, 'lb'], label: 'bag', yieldPct: 90, allergens: ['molluscs'], trend: -0.02 },
  { name: 'Cod loin, skinless', category: 'Seafood', supplier: 'harborline', sku: 'HS-1240', price: '124.00', pack: [1, 10, 'lb'], label: 'box', yieldPct: 95, allergens: ['fish'], trend: 0.04 },

  // Beef, pork, poultry
  { name: 'Beef short rib, bone-in', category: 'Beef', supplier: 'bellwether', sku: 'BW-118', price: '189.00', pack: [1, 20, 'lb'], label: 'case', yieldPct: 58, trend: 0.12 },
  { name: 'Beef ribeye, boneless', category: 'Beef', supplier: 'bellwether', sku: 'BW-112', price: '199.20', pack: [1, 12, 'lb'], label: 'whole loin', yieldPct: 88, trend: 0.13 },
  { name: 'Ground beef 80/20', category: 'Beef', supplier: 'bellwether', sku: 'BW-150', price: '58.90', pack: [1, 10, 'lb'], label: 'chub', trend: 0.1 },
  { name: 'Bacon, thick cut', category: 'Pork', supplier: 'bellwether', sku: 'BW-310', price: '84.00', pack: [1, 15, 'lb'], label: 'case', trend: 0.03 },
  { name: 'Chicken stock, low sodium', category: 'Dry goods', supplier: 'cascade', sku: 'CF-40122', price: '41.40', pack: [12, 32, 'fl_oz'], label: 'case', density: 1.01, allergens: ['celery'], trend: 0.02 },

  // Produce
  { name: 'Yellow onions', category: 'Produce', supplier: 'greenleaf', sku: 'GL-101', price: '31.50', pack: [1, 50, 'lb'], label: 'sack', yieldPct: 90, each: 250, trend: 0.04 },
  { name: 'Shallots', category: 'Produce', supplier: 'greenleaf', sku: 'GL-104', price: '15.20', pack: [1, 5, 'lb'], label: 'bag', yieldPct: 86, each: 40 },
  { name: 'Garlic, peeled', category: 'Produce', supplier: 'greenleaf', sku: 'GL-110', price: '22.40', pack: [1, 5, 'lb'], label: 'jar', each: 5, trend: 0.05 },
  { name: 'Carrots', category: 'Produce', supplier: 'greenleaf', sku: 'GL-120', price: '19.75', pack: [1, 25, 'lb'], label: 'bag', yieldPct: 85 },
  { name: 'Celery', category: 'Produce', supplier: 'greenleaf', sku: 'GL-122', price: '36.00', pack: [1, 30, 'lb'], label: 'case', yieldPct: 78, allergens: ['celery'] },
  { name: 'Russet potatoes', category: 'Produce', supplier: 'greenleaf', sku: 'GL-130', price: '26.50', pack: [1, 50, 'lb'], label: 'sack', yieldPct: 82, trend: -0.03 },
  { name: 'Yukon Gold potatoes', category: 'Produce', supplier: 'greenleaf', sku: 'GL-131', price: '37.00', pack: [1, 50, 'lb'], label: 'sack', yieldPct: 88 },
  { name: 'Lemons', category: 'Produce', supplier: 'greenleaf', sku: 'GL-150', price: '54.00', pack: [1, 115, 'ea'], label: 'case, 115 ct', each: 110, trend: 0.08 },
  { name: 'Romaine hearts', category: 'Produce', supplier: 'greenleaf', sku: 'GL-160', price: '44.00', pack: [1, 48, 'ea'], label: 'case, 48 ct', yieldPct: 85, each: 280 },
  { name: 'Baby arugula', category: 'Produce', supplier: 'greenleaf', sku: 'GL-162', price: '23.00', pack: [1, 4, 'lb'], label: 'case', yieldPct: 95 },
  { name: 'Cremini mushrooms', category: 'Produce', supplier: 'greenleaf', sku: 'GL-170', price: '32.50', pack: [1, 10, 'lb'], label: 'case', yieldPct: 95 },
  { name: 'Asparagus', category: 'Produce', supplier: 'greenleaf', sku: 'GL-175', price: '48.00', pack: [1, 11, 'lb'], label: 'case', yieldPct: 70, trend: 0.07 },
  { name: 'Butternut squash', category: 'Produce', supplier: 'greenleaf', sku: 'GL-180', price: '38.50', pack: [1, 35, 'lb'], label: 'case', yieldPct: 72 },
  { name: 'Granny Smith apples', category: 'Produce', supplier: 'greenleaf', sku: 'GL-190', price: '49.00', pack: [1, 40, 'lb'], label: 'case', yieldPct: 78, each: 180 },
  { name: 'Cherry tomatoes', category: 'Produce', supplier: 'greenleaf', sku: 'GL-195', price: '29.00', pack: [12, 1, 'lb'], label: 'flat', yieldPct: 97 },

  // Herbs
  { name: 'Flat-leaf parsley', category: 'Herbs', supplier: 'greenleaf', sku: 'GL-210', price: '36.00', pack: [1, 60, 'ea'], label: 'case, 60 bunches', yieldPct: 70, each: 60 },
  { name: 'Thyme', category: 'Herbs', supplier: 'greenleaf', sku: 'GL-214', price: '14.00', pack: [1, 1, 'lb'], label: 'bag', yieldPct: 60 },
  { name: 'Chives', category: 'Herbs', supplier: 'greenleaf', sku: 'GL-216', price: '15.50', pack: [1, 1, 'lb'], label: 'bag', yieldPct: 90 },
  { name: 'Sage', category: 'Herbs', supplier: 'greenleaf', sku: 'GL-218', price: '16.00', pack: [1, 1, 'lb'], label: 'bag', yieldPct: 75 },

  // Dairy and eggs
  { name: 'Unsalted butter', category: 'Dairy', supplier: 'cascade', sku: 'CF-20110', price: '122.40', pack: [36, 1, 'lb'], label: 'case', density: 0.91, allergens: ['milk'], trend: 0.07 },
  { name: 'Heavy cream', category: 'Dairy', supplier: 'cascade', sku: 'CF-20140', price: '47.40', pack: [12, 1, 'qt'], label: 'case', density: 1.0, allergens: ['milk'], trend: 0.04 },
  { name: 'Whole milk', category: 'Dairy', supplier: 'cascade', sku: 'CF-20150', price: '19.80', pack: [4, 1, 'gal'], label: 'case', density: 1.03, allergens: ['milk'] },
  { name: 'Large eggs', category: 'Dairy', supplier: 'cascade', sku: 'CF-20200', price: '52.50', pack: [1, 15, 'dozen'], label: 'case', each: 50, allergens: ['eggs'], trend: -0.15 },
  { name: 'Parmigiano Reggiano', category: 'Dairy', supplier: 'cascade', sku: 'CF-21010', price: '142.00', pack: [1, 10, 'lb'], label: 'wedge', yieldPct: 92, allergens: ['milk'], trend: 0.05 },
  { name: 'Gruyère', category: 'Dairy', supplier: 'cascade', sku: 'CF-21030', price: '71.40', pack: [1, 6, 'lb'], label: 'wheel quarter', yieldPct: 95, allergens: ['milk'] },
  { name: 'Crème fraîche', category: 'Dairy', supplier: 'cascade', sku: 'CF-20180', price: '34.20', pack: [6, 16, 'oz'], label: 'case', density: 1.0, allergens: ['milk'] },

  // Dry goods
  { name: 'All-purpose flour', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30010', price: '27.20', pack: [1, 50, 'lb'], label: 'sack', density: 0.53, allergens: ['gluten'], trend: 0.02 },
  { name: 'Arborio rice', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30050', price: '39.60', pack: [4, 5, 'lb'], label: 'case', density: 0.85 },
  { name: 'Granulated sugar', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30020', price: '42.00', pack: [1, 50, 'lb'], label: 'sack', density: 0.85 },
  { name: 'Kosher salt', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30100', price: '37.80', pack: [9, 3, 'lb'], label: 'case', density: 0.57 },
  { name: 'Flaky sea salt', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30105', price: '57.00', pack: [6, 250, 'g'], label: 'case of tubs', density: 0.45 },
  { name: 'Black pepper, ground', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30110', price: '13.40', pack: [1, 1, 'lb'], label: 'tub', density: 0.47 },
  { name: 'Panko breadcrumbs', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30210', price: '49.50', pack: [1, 25, 'lb'], label: 'bag', density: 0.21, allergens: ['gluten'] },
  { name: 'Dark chocolate 70%', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30300', price: '96.00', pack: [1, 11, 'lb'], label: 'bag of callets', allergens: ['soy', 'milk'], trend: 0.18 },
  { name: 'Vanilla extract', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30320', price: '59.00', pack: [1, 32, 'fl_oz'], label: 'bottle', density: 0.88 },
  { name: 'Walnut halves', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30410', price: '44.00', pack: [1, 5, 'lb'], label: 'bag', allergens: ['tree_nuts'] },
  { name: 'Capers, nonpareil', category: 'Dry goods', supplier: 'cascade', sku: 'CF-30520', price: '11.90', pack: [1, 32, 'oz'], label: 'jar', yieldPct: 70 },

  // Bakery
  { name: 'Brioche buns', category: 'Bakery', supplier: 'cascade', sku: 'CF-50110', price: '36.00', pack: [1, 48, 'ea'], label: 'case, 48 ct', each: 75, allergens: ['gluten', 'eggs', 'milk', 'sesame'] },
  { name: 'Sourdough loaf', category: 'Bakery', supplier: 'cascade', sku: 'CF-50140', price: '55.20', pack: [1, 12, 'ea'], label: 'case, 12 loaves', each: 900, allergens: ['gluten'] },

  // Oils, vinegars and wine
  { name: 'Extra virgin olive oil', category: 'Oils & vinegars', supplier: 'cascade', sku: 'CF-60010', price: '124.00', pack: [4, 1, 'gal'], label: 'case', density: 0.91, trend: 0.11 },
  { name: 'Canola frying oil', category: 'Oils & vinegars', supplier: 'cascade', sku: 'CF-60030', price: '43.50', pack: [1, 35, 'lb'], label: 'jug', density: 0.92, trend: 0.06 },
  { name: 'Red wine vinegar', category: 'Oils & vinegars', supplier: 'cascade', sku: 'CF-60110', price: '27.60', pack: [4, 1, 'gal'], label: 'case', density: 1.01, allergens: ['sulphites'] },
  { name: 'Sherry vinegar', category: 'Oils & vinegars', supplier: 'cascade', sku: 'CF-60120', price: '46.00', pack: [4, 1, 'l'], label: 'case', density: 1.01, allergens: ['sulphites'] },
  { name: 'Dry white wine (cooking)', category: 'Oils & vinegars', supplier: 'cascade', sku: 'CF-60210', price: '98.40', pack: [12, 750, 'ml'], label: 'case', density: 0.99, allergens: ['sulphites'] },
  { name: 'Red wine (cooking)', category: 'Oils & vinegars', supplier: 'cascade', sku: 'CF-60220', price: '110.40', pack: [12, 750, 'ml'], label: 'case', density: 0.99, allergens: ['sulphites'] },

  // Condiments
  { name: 'Mayonnaise', category: 'Condiments', supplier: 'cascade', sku: 'CF-70010', price: '57.20', pack: [4, 1, 'gal'], label: 'case', density: 0.91, allergens: ['eggs'] },
  { name: 'Dijon mustard', category: 'Condiments', supplier: 'cascade', sku: 'CF-70030', price: '54.80', pack: [4, 1, 'gal'], label: 'case', density: 1.05, allergens: ['mustard', 'sulphites'] },
  { name: 'Worcestershire sauce', category: 'Condiments', supplier: 'cascade', sku: 'CF-70050', price: '38.40', pack: [4, 1, 'gal'], label: 'case', density: 1.1, allergens: ['fish'] },
  { name: 'Honey', category: 'Condiments', supplier: 'cascade', sku: 'CF-70080', price: '98.00', pack: [6, 5, 'lb'], label: 'case', density: 1.42 },
  { name: 'Anchovy fillets in oil', category: 'Condiments', supplier: 'cascade', sku: 'CF-70120', price: '42.00', pack: [12, 2, 'oz'], label: 'case of tins', yieldPct: 85, allergens: ['fish'] },
  { name: 'Sparkling water', category: 'Condiments', supplier: 'cascade', sku: 'CF-70200', price: '18.00', pack: [24, 1, 'l'], label: 'case', density: 1.0 },
]

/** A recipe line: an ingredient name, or "@" + a batch recipe name. */
export type SeedLine = [source: string, qty: number, unit: Unit, note?: string]

export interface SeedRecipe {
  name: string
  kind: 'dish' | 'prep'
  category: string
  description?: string
  method?: string
  yield: [qty: number, unit: Unit]
  density?: number
  each?: number
  /** Menu price in dollars (dishes only). */
  price?: string
  target?: number
  image?: string
  lines: SeedLine[]
  /** Portions sold in Sep, Oct, Nov 2026 (dishes only). */
  sales?: [number, number, number]
}

export const PREP_RECIPES: SeedRecipe[] = [
  {
    name: 'Garlic confit', kind: 'prep', category: 'Sauces & bases', yield: [1.2, 'kg'], density: 0.95,
    description: 'Whole garlic cloves cooked slowly in olive oil. Cloves and oil are both used.',
    method: 'Cover peeled cloves with oil. Cook at 250°F for 90 minutes until soft and golden. Cool and keep refrigerated up to 2 weeks.',
    lines: [['Garlic, peeled', 600, 'g'], ['Extra virgin olive oil', 700, 'ml'], ['Thyme', 10, 'g']],
  },
  {
    name: 'Garlic aioli', kind: 'prep', category: 'Sauces & bases', yield: [1.1, 'l'], density: 0.93,
    method: 'Blend confit garlic with lemon juice, fold into mayonnaise, season.',
    lines: [['Mayonnaise', 1, 'l'], ['@Garlic confit', 120, 'g'], ['Lemons', 2, 'ea', 'juice'], ['Kosher salt', 1, 'tsp']],
  },
  {
    name: 'House Caesar dressing', kind: 'prep', category: 'Sauces & bases', yield: [1, 'l'], density: 0.96,
    method: 'Blend anchovies, garlic confit, mustard, lemon and Worcestershire. Stream in oil, fold in mayonnaise and parmesan.',
    lines: [
      ['Mayonnaise', 500, 'ml'], ['Anchovy fillets in oil', 60, 'g'], ['@Garlic confit', 80, 'g'],
      ['Dijon mustard', 2, 'tbsp'], ['Lemons', 3, 'ea', 'juice'], ['Worcestershire sauce', 1, 'tbsp'],
      ['Extra virgin olive oil', 200, 'ml'], ['Parmigiano Reggiano', 120, 'g'], ['Black pepper, ground', 1, 'tsp'],
    ],
  },
  {
    name: 'Lemon beurre blanc', kind: 'prep', category: 'Sauces & bases', yield: [900, 'ml'], density: 0.95,
    method: 'Reduce wine and shallots to a glaze, add cream, reduce by half. Whisk in cold butter off the heat. Hold warm.',
    lines: [
      ['Dry white wine (cooking)', 300, 'ml'], ['Shallots', 80, 'g'], ['Heavy cream', 200, 'ml'],
      ['Unsalted butter', 500, 'g'], ['Lemons', 2, 'ea', 'juice and zest'], ['Kosher salt', 1, 'tsp'],
    ],
  },
  {
    name: 'Red wine jus', kind: 'prep', category: 'Sauces & bases', yield: [2, 'l'], density: 1.02,
    method: 'Sweat shallots, add wine and reduce by two thirds. Add stock and thyme, reduce to coating consistency, mount with butter.',
    lines: [
      ['Red wine (cooking)', 1.5, 'l'], ['Chicken stock, low sodium', 3, 'l'], ['Shallots', 200, 'g'],
      ['Thyme', 15, 'g'], ['Unsalted butter', 100, 'g'],
    ],
  },
  {
    name: 'Yukon mash', kind: 'prep', category: 'Sides', yield: [5, 'kg'],
    method: 'Simmer peeled potatoes, rice while hot, beat in warm cream and butter. Season.',
    lines: [['Yukon Gold potatoes', 4, 'kg'], ['Heavy cream', 600, 'ml'], ['Unsalted butter', 450, 'g'], ['Kosher salt', 30, 'g']],
  },
  {
    name: 'Hand-cut fries', kind: 'prep', category: 'Sides', yield: [4, 'kg'],
    method: 'Cut, rinse and blanch at 300°F. Fry to order at 375°F and salt straight away. Oil is the amount absorbed plus a share of each fryer change.',
    lines: [['Russet potatoes', 5, 'kg'], ['Canola frying oil', 600, 'g'], ['Kosher salt', 40, 'g']],
  },
  {
    name: 'Herb butter', kind: 'prep', category: 'Sauces & bases', yield: [1.1, 'kg'],
    method: 'Beat softened butter with chopped herbs, confit garlic and seasoning. Roll in film and chill.',
    lines: [
      ['Unsalted butter', 1, 'kg'], ['Flat-leaf parsley', 2, 'ea', 'bunches'], ['Chives', 40, 'g'],
      ['@Garlic confit', 60, 'g'], ['Kosher salt', 12, 'g'], ['Lemons', 1, 'ea', 'zest'],
    ],
  },
  {
    name: 'Tartar sauce', kind: 'prep', category: 'Sauces & bases', yield: [1.2, 'l'], density: 0.95,
    lines: [
      ['Mayonnaise', 1, 'l'], ['Capers, nonpareil', 80, 'g'], ['Shallots', 60, 'g'],
      ['Flat-leaf parsley', 1, 'ea', 'bunch'], ['Lemons', 2, 'ea', 'juice'],
    ],
  },
  {
    name: 'Pastry dough', kind: 'prep', category: 'Pastry', yield: [1.6, 'kg'],
    method: 'Rub cold butter into flour, sugar and salt. Bind with eggs and a little cold water. Rest 2 hours before rolling.',
    lines: [
      ['All-purpose flour', 800, 'g'], ['Unsalted butter', 500, 'g'], ['Granulated sugar', 120, 'g'],
      ['Large eggs', 3, 'ea'], ['Kosher salt', 8, 'g'],
    ],
  },
]

export const DISHES: SeedRecipe[] = [
  {
    name: 'Seared sea scallops', kind: 'dish', category: 'Starters', price: '24.00', image: 'seared-scallops',
    description: 'Three U10 scallops, butternut squash purée, brown butter and sage.',
    yield: [1, 'portion'],
    lines: [
      ['Sea scallops U10', 130, 'g', '3 scallops'], ['Butternut squash', 120, 'g', 'purée'],
      ['Unsalted butter', 30, 'g'], ['Sage', 2, 'g'], ['Heavy cream', 20, 'ml'], ['Kosher salt', 2, 'g'],
    ],
    sales: [260, 290, 310],
  },
  {
    name: 'Steamed PEI mussels', kind: 'dish', category: 'Starters', price: '19.00', image: 'steamed-mussels',
    description: 'White wine, shallot, garlic and cream, with grilled sourdough.',
    yield: [1, 'portion'],
    lines: [
      ['PEI mussels', 450, 'g'], ['Dry white wine (cooking)', 60, 'ml'], ['Shallots', 25, 'g'],
      ['@Garlic confit', 15, 'g'], ['Heavy cream', 40, 'ml'], ['Flat-leaf parsley', 0.2, 'ea'],
      ['Sourdough loaf', 90, 'g', '2 slices'], ['Unsalted butter', 15, 'g'],
    ],
    sales: [180, 170, 150],
  },
  {
    name: 'Harbor Caesar', kind: 'dish', category: 'Starters', price: '14.00', image: 'harbor-caesar',
    description: 'Romaine hearts, house Caesar dressing, parmesan and sourdough croutons.',
    yield: [1, 'portion'],
    lines: [
      ['Romaine hearts', 1, 'ea'], ['@House Caesar dressing', 60, 'ml'], ['Parmigiano Reggiano', 20, 'g'],
      ['Sourdough loaf', 40, 'g', 'croutons'], ['Extra virgin olive oil', 10, 'ml'], ['Lemons', 0.25, 'ea'],
    ],
    sales: [520, 545, 560],
  },
  {
    name: 'Butternut squash soup', kind: 'dish', category: 'Starters', price: '12.00', image: 'squash-soup',
    description: 'Roasted squash, crème fraîche, toasted walnuts and sage.',
    yield: [10, 'portion'],
    lines: [
      ['Butternut squash', 2.5, 'kg'], ['Yellow onions', 2, 'ea'], ['Unsalted butter', 100, 'g'],
      ['Chicken stock, low sodium', 2, 'l'], ['Heavy cream', 250, 'ml'], ['Crème fraîche', 200, 'g'],
      ['Walnut halves', 100, 'g'], ['Sage', 8, 'g'], ['Kosher salt', 20, 'g'], ['Sherry vinegar', 2, 'tbsp'],
    ],
    sales: [140, 205, 240],
  },
  {
    name: 'Pan-roasted salmon', kind: 'dish', category: 'Mains', price: '31.00', image: 'pan-roasted-salmon',
    description: 'Crisp-skin salmon, asparagus, lemon beurre blanc.',
    yield: [1, 'portion'],
    lines: [
      ['Atlantic salmon, whole', 170, 'g', 'portioned fillet'], ['Asparagus', 120, 'g'],
      ['@Lemon beurre blanc', 70, 'ml'], ['Extra virgin olive oil', 10, 'ml'], ['Chives', 2, 'g'], ['Kosher salt', 3, 'g'],
    ],
    sales: [610, 640, 655],
  },
  {
    name: 'Braised short rib', kind: 'dish', category: 'Mains', price: '36.00', image: 'braised-short-rib',
    description: 'Red wine braised short rib, Yukon mash, glazed carrots, red wine jus.',
    yield: [1, 'portion'],
    lines: [
      ['Beef short rib, bone-in', 300, 'g', 'cooked weight off the bone'], ['@Yukon mash', 180, 'g'],
      ['@Red wine jus', 90, 'ml'], ['Carrots', 80, 'g'], ['Honey', 1, 'tsp'], ['Thyme', 1, 'g'],
    ],
    sales: [480, 520, 590],
  },
  {
    name: 'Harbor Street burger', kind: 'dish', category: 'Mains', price: '19.00', image: 'harbor-street-burger',
    description: '7 oz chuck patty, Gruyère, thick-cut bacon, garlic aioli, brioche, hand-cut fries.',
    yield: [1, 'portion'],
    lines: [
      ['Ground beef 80/20', 7, 'oz'], ['Brioche buns', 1, 'ea'], ['Gruyère', 30, 'g'],
      ['Bacon, thick cut', 40, 'g'], ['@Garlic aioli', 30, 'ml'], ['Romaine hearts', 0.1, 'ea'],
      ['Yellow onions', 0.15, 'ea'], ['@Hand-cut fries', 180, 'g'],
    ],
    sales: [880, 910, 940],
  },
  {
    name: 'Ribeye steak frites', kind: 'dish', category: 'Mains', price: '42.00', target: 0.35, image: 'ribeye-steak-frites',
    description: '12 oz ribeye, herb butter, hand-cut fries, arugula.',
    yield: [1, 'portion'],
    lines: [
      ['Beef ribeye, boneless', 12, 'oz'], ['@Herb butter', 30, 'g'], ['@Hand-cut fries', 200, 'g'],
      ['Baby arugula', 25, 'g'], ['Extra virgin olive oil', 5, 'ml'], ['Kosher salt', 4, 'g'], ['Black pepper, ground', 1, 'g'],
    ],
    sales: [300, 315, 335],
  },
  {
    name: 'Wild mushroom risotto', kind: 'dish', category: 'Mains', price: '24.00', image: 'mushroom-risotto',
    description: 'Arborio rice, roasted cremini, white wine, parmesan and thyme.',
    yield: [4, 'portion'],
    lines: [
      ['Arborio rice', 320, 'g'], ['Cremini mushrooms', 500, 'g'], ['Shallots', 80, 'g'],
      ['Dry white wine (cooking)', 150, 'ml'], ['Chicken stock, low sodium', 1.2, 'l'],
      ['Parmigiano Reggiano', 100, 'g'], ['Unsalted butter', 60, 'g'], ['Thyme', 4, 'g'], ['Extra virgin olive oil', 30, 'ml'],
    ],
    sales: [190, 175, 185],
  },
  {
    name: 'Fish & chips', kind: 'dish', category: 'Mains', price: '23.00', image: 'fish-and-chips',
    description: 'Cod in a crisp batter, hand-cut fries, tartar sauce and lemon.',
    yield: [1, 'portion'],
    lines: [
      ['Cod loin, skinless', 200, 'g'], ['All-purpose flour', 60, 'g', 'batter'], ['Sparkling water', 80, 'ml', 'batter'],
      ['Canola frying oil', 40, 'g'], ['@Hand-cut fries', 200, 'g'], ['@Tartar sauce', 45, 'ml'], ['Lemons', 0.25, 'ea'],
    ],
    sales: [560, 590, 600],
  },
  {
    name: 'Apple tart', kind: 'dish', category: 'Desserts', price: '11.00', image: 'apple-tart',
    description: 'Thin pastry, Granny Smith apples, honey glaze, vanilla crème fraîche.',
    yield: [6, 'portion'],
    lines: [
      ['@Pastry dough', 450, 'g'], ['Granny Smith apples', 6, 'ea'], ['Unsalted butter', 60, 'g'],
      ['Granulated sugar', 60, 'g'], ['Honey', 40, 'g'], ['Crème fraîche', 200, 'g'], ['Heavy cream', 150, 'ml'], ['Vanilla extract', 1, 'tsp'],
    ],
    sales: [230, 250, 270],
  },
  {
    name: 'Chocolate pot de crème', kind: 'dish', category: 'Desserts', price: '10.00', image: 'chocolate-pot-de-creme',
    description: 'Dark chocolate custard, whipped crème fraîche, flaky salt.',
    yield: [6, 'portion'],
    lines: [
      ['Dark chocolate 70%', 200, 'g'], ['Heavy cream', 500, 'ml'], ['Whole milk', 150, 'ml'],
      ['Large eggs', 6, 'ea', 'yolks'], ['Granulated sugar', 70, 'g'], ['Crème fraîche', 120, 'g'], ['Flaky sea salt', 3, 'g'],
    ],
    sales: [310, 330, 360],
  },
]

export const SALES_PERIODS = ['2026-09', '2026-10', '2026-11'] as const
