// App tables. Auth tables (user, session, organization, member...) are in auth-schema.ts.
//
// Money: every stored price is integer cents. Quantities, yields and densities are Postgres `numeric`,
// read back as JS numbers (they are measurements, not money).

import { relations, sql } from 'drizzle-orm'
import { boolean, check, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { organization, user } from './auth-schema'

export * from './auth-schema'

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID())
const orgId = () =>
  text('organization_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' })
const qty = (name: string) => numeric(name, { mode: 'number' })
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const orgSettings = pgTable(
  'org_settings',
  {
    organizationId: orgId().primaryKey(),
    currency: text('currency').notNull().default('USD'),
    /** Default target food cost, 0-1 (0.30 = 30%). */
    defaultTargetPct: qty('default_target_pct').notNull().default(0.3),
    /** Suggested prices round up to this many cents (50 = .00 or .50). */
    priceStepCents: integer('price_step_cents').notNull().default(50),
    updatedAt: updatedAt(),
  },
  (t) => [check('target_range', sql`${t.defaultTargetPct} > 0 and ${t.defaultTargetPct} < 1`)],
)

export const suppliers = pgTable(
  'suppliers',
  {
    id: id(),
    organizationId: orgId(),
    name: text('name').notNull(),
    contactName: text('contact_name'),
    email: text('email'),
    phone: text('phone'),
    deliveryDays: text('delivery_days'),
    createdAt: createdAt(),
  },
  (t) => [index('suppliers_org_idx').on(t.organizationId)],
)

export const ingredients = pgTable(
  'ingredients',
  {
    id: id(),
    organizationId: orgId(),
    name: text('name').notNull(),
    category: text('category').notNull().default('Other'),
    supplierId: text('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    supplierSku: text('supplier_sku'),
    /** Current purchase: packCount x packSize packUnit for priceCents. History is in ingredient_prices. */
    priceCents: integer('price_cents').notNull(),
    packCount: qty('pack_count').notNull().default(1),
    packSize: qty('pack_size').notNull(),
    packUnit: text('pack_unit').notNull(),
    packLabel: text('pack_label'),
    yieldPct: qty('yield_pct').notNull().default(100),
    densityGPerMl: qty('density_g_per_ml'),
    gramsPerEach: qty('grams_per_each'),
    allergens: text('allergens').array().notNull().default(sql`'{}'::text[]`),
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('ingredients_org_idx').on(t.organizationId),
    uniqueIndex('ingredients_org_name_idx').on(t.organizationId, sql`lower(${t.name})`),
    check('price_positive', sql`${t.priceCents} >= 0`),
    check('yield_range', sql`${t.yieldPct} > 0 and ${t.yieldPct} <= 100`),
  ],
)

export const ingredientPrices = pgTable(
  'ingredient_prices',
  {
    id: id(),
    organizationId: orgId(),
    ingredientId: text('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    supplierId: text('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    priceCents: integer('price_cents').notNull(),
    packCount: qty('pack_count').notNull(),
    packSize: qty('pack_size').notNull(),
    packUnit: text('pack_unit').notNull(),
    /** "manual", "import" or "seed". */
    source: text('source').notNull(),
    importId: text('import_id'),
    effectiveAt: timestamp('effective_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
  },
  (t) => [index('ingredient_prices_ing_idx').on(t.ingredientId, t.effectiveAt)],
)

export const recipes = pgTable(
  'recipes',
  {
    id: id(),
    organizationId: orgId(),
    name: text('name').notNull(),
    /** "dish" is sold on the menu; "prep" is a batch recipe used inside other recipes. */
    kind: text('kind', { enum: ['dish', 'prep'] }).notNull(),
    category: text('category').notNull().default('Mains'),
    description: text('description'),
    method: text('method'),
    yieldQty: qty('yield_qty').notNull(),
    yieldUnit: text('yield_unit').notNull(),
    densityGPerMl: qty('density_g_per_ml'),
    gramsPerEach: qty('grams_per_each'),
    menuPriceCents: integer('menu_price_cents'),
    /** Null uses the organization's default target. */
    targetPct: qty('target_pct'),
    onMenu: boolean('on_menu').notNull().default(true),
    /** Photo file name in /images, without extension. */
    image: text('image'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('recipes_org_idx').on(t.organizationId)],
)

export const recipeLines = pgTable(
  'recipe_lines',
  {
    id: id(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    ingredientId: text('ingredient_id').references(() => ingredients.id, { onDelete: 'restrict' }),
    subRecipeId: text('sub_recipe_id').references(() => recipes.id, { onDelete: 'restrict' }),
    qty: qty('qty').notNull(),
    unit: text('unit').notNull(),
    note: text('note'),
  },
  (t) => [
    index('recipe_lines_recipe_idx').on(t.recipeId),
    check('one_source', sql`(${t.ingredientId} is null) <> (${t.subRecipeId} is null)`),
  ],
)

/** Portions sold per dish per month, typed in or imported. */
export const salesCounts = pgTable(
  'sales_counts',
  {
    organizationId: orgId(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    /** "2026-11" */
    period: text('period').notNull(),
    sold: integer('sold').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.recipeId, t.period] }), index('sales_org_period_idx').on(t.organizationId, t.period)],
)

export interface MarginDrop {
  recipeId: string
  name: string
  costBefore: number
  costAfter: number
  marginBefore: number | null
  marginAfter: number | null
  overTargetAfter: boolean
}

export const priceImports = pgTable(
  'price_imports',
  {
    id: id(),
    organizationId: orgId(),
    supplierId: text('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    fileName: text('file_name').notNull(),
    rowCount: integer('row_count').notNull(),
    updatedCount: integer('updated_count').notNull(),
    marginDrops: jsonb('margin_drops').$type<MarginDrop[]>().notNull().default([]),
    createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('price_imports_org_idx').on(t.organizationId, t.createdAt)],
)

export const ingredientsRelations = relations(ingredients, ({ one, many }) => ({
  supplier: one(suppliers, { fields: [ingredients.supplierId], references: [suppliers.id] }),
  prices: many(ingredientPrices),
}))

export const recipesRelations = relations(recipes, ({ many }) => ({
  lines: many(recipeLines, { relationName: 'lines' }),
}))

export const recipeLinesRelations = relations(recipeLines, ({ one }) => ({
  recipe: one(recipes, { fields: [recipeLines.recipeId], references: [recipes.id], relationName: 'lines' }),
  ingredient: one(ingredients, { fields: [recipeLines.ingredientId], references: [ingredients.id] }),
  subRecipe: one(recipes, { fields: [recipeLines.subRecipeId], references: [recipes.id] }),
}))
