// Zod schemas shared by the forms (client) and the server functions (server), so both check the same rules.

import { z } from 'zod'
import { ALLERGEN_CODES } from './allergens'
import { CURRENCY_CODES } from './money'
import { ROLES } from './permissions'
import { UNIT_CODES, type Unit } from './units'

const id = z.string().min(1).max(64)
const unit = z.enum(UNIT_CODES as [Unit, ...Unit[]])
const positive = (label: string) => z.number({ error: `${label} is required` }).positive(`${label} must be more than zero`)
const optionalPositive = z.number().positive().nullable()

export const ingredientSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(120),
  category: z.string().trim().min(1, 'Category is required').max(60),
  supplierId: id.nullable(),
  supplierSku: z.string().trim().max(60).nullable(),
  priceCents: z.number().int('Price must be in cents').min(0, 'Price can’t be negative').max(100_000_00),
  packCount: positive('Packs per case').max(10_000),
  packSize: positive('Pack size').max(1_000_000),
  packUnit: unit,
  packLabel: z.string().trim().max(60).nullable(),
  yieldPct: z.number().gt(0, 'Yield must be more than 0%').max(100, 'Yield can’t be over 100%'),
  densityGPerMl: optionalPositive,
  gramsPerEach: optionalPositive,
  allergens: z.array(z.enum(ALLERGEN_CODES as [string, ...string[]])).max(14),
  notes: z.string().max(2000).nullable(),
})
export type IngredientForm = z.infer<typeof ingredientSchema>

export const recipeLineSchema = z
  .object({
    ingredientId: id.nullable(),
    subRecipeId: id.nullable(),
    qty: z.number({ error: 'Quantity is required' }).min(0, 'Quantity can’t be negative').max(1_000_000),
    unit,
    note: z.string().trim().max(120).nullable(),
  })
  .refine((l) => (l.ingredientId === null) !== (l.subRecipeId === null), 'Pick an ingredient or a batch recipe')

export const recipeSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(120),
  kind: z.enum(['dish', 'prep']),
  category: z.string().trim().min(1, 'Category is required').max(60),
  description: z.string().trim().max(500).nullable(),
  method: z.string().max(5000).nullable(),
  yieldQty: positive('Yield'),
  yieldUnit: unit,
  densityGPerMl: optionalPositive,
  gramsPerEach: optionalPositive,
  menuPriceCents: z.number().int().min(0).max(100_000_00).nullable(),
  /** Food-cost target as a ratio (0.3 = 30%); null uses the business default. */
  targetPct: z.number().gt(0).lt(1).nullable(),
  onMenu: z.boolean(),
  lines: z.array(recipeLineSchema).max(100),
})
export type RecipeForm = z.infer<typeof recipeSchema>

export const menuPriceSchema = z.object({
  recipeId: id,
  menuPriceCents: z.number().int().min(0).max(100_000_00).nullable(),
  targetPct: z.number().gt(0).lt(1).nullable().optional(),
})

export const settingsSchema = z.object({
  name: z.string().trim().min(1, 'Business name is required').max(80),
  currency: z.enum(CURRENCY_CODES as [string, ...string[]]),
  defaultTargetPct: z.number().gt(0.05, 'Target must be above 5%').lt(0.8, 'Target must be below 80%'),
  priceStepCents: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(25), z.literal(50), z.literal(100)]),
})
export type SettingsForm = z.infer<typeof settingsSchema>

export const supplierSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, 'Name is required').max(80),
  contactName: z.string().trim().max(80).nullable(),
  email: z.string().trim().max(120).nullable(),
  phone: z.string().trim().max(40).nullable(),
  deliveryDays: z.string().trim().max(60).nullable(),
})

export const inviteSchema = z.object({
  email: z.email('Enter a valid email'),
  role: z.enum(ROLES),
})

export const salesSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/, 'Period must look like 2026-11'),
  counts: z.array(z.object({ recipeId: id, sold: z.number().int().min(0).max(1_000_000) })).max(500),
})

export const adjustmentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ingredient'), ingredientId: id, pct: z.number().min(-90).max(500) }),
  z.object({ kind: z.literal('category'), category: z.string().min(1).max(60), pct: z.number().min(-90).max(500) }),
])

export const columnMappingSchema = z.object({
  sku: z.number().int().min(0).optional(),
  name: z.number().int().min(0).optional(),
  price: z.number().int().min(0).optional(),
  pack: z.number().int().min(0).optional(),
  packCount: z.number().int().min(0).optional(),
  packSize: z.number().int().min(0).optional(),
  packUnit: z.number().int().min(0).optional(),
})

export const importPreviewSchema = z.object({
  supplierId: id.nullable(),
  rows: z.array(z.array(z.string().max(500)).max(50)).max(5000),
  mapping: columnMappingSchema,
  /** Manual matches: row index -> ingredient id, or null to skip the row. */
  overrides: z.record(z.string(), id.nullable()),
})

export const importApplySchema = importPreviewSchema.extend({
  fileName: z.string().max(200),
  /** Row indexes the person ticked in the preview. */
  apply: z.array(z.number().int().min(0)).max(5000),
})
