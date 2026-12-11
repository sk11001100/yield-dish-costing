import { createServerFn } from '@tanstack/react-start'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { wouldCreateCycle } from '@/core/costing'
import { can } from '@/core/permissions'
import { checkPrice } from '@/core/pricing'
import { recipeSchema } from '@/core/schemas'
import { dimensionOf, toBase, type Unit } from '@/core/units'
import { computeCosts, loadCostingData, targetFor } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { recipeLines, recipes } from '@/server/db/schema'
import { HttpError, requirePermission } from '@/server/session'
import { authed } from './middleware'

export const listRecipesFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    const data = await loadCostingData(db, viewer.organization.id)
    const costs = computeCosts(data)
    const showMoney = can(viewer.role, 'seeMargins')

    const usedBy = new Map<string, Set<string>>()
    for (const r of data.recipes)
      for (const l of r.lines) if (l.kind === 'recipe') (usedBy.get(l.recipeId) ?? usedBy.set(l.recipeId, new Set()).get(l.recipeId)!).add(r.id)

    const items = data.recipeRows.map((row) => {
      const cost = costs.get(row.id)!
      const target = targetFor(row, data.settings)
      const check = checkPrice(cost.perYieldUnitCents, row.menuPriceCents, target, data.settings.priceStepCents)
      return {
        id: row.id,
        name: row.name,
        kind: row.kind,
        category: row.category,
        description: row.description,
        image: row.image,
        onMenu: row.onMenu,
        yieldQty: row.yieldQty,
        yieldUnit: row.yieldUnit as Unit,
        totalCents: cost.totalCents,
        perYieldUnitCents: cost.perYieldUnitCents,
        allergens: cost.allergens,
        hasErrors: cost.errors.length > 0,
        lineCount: row.id ? data.recipes.find((r) => r.id === row.id)!.lines.length : 0,
        usedByCount: usedBy.get(row.id)?.size ?? 0,
        updatedAt: row.updatedAt,
        // Prices and margins only for roles that may see them.
        ...(showMoney && row.kind === 'dish'
          ? { menuPriceCents: row.menuPriceCents, foodCostPct: check.foodCostPct, targetPct: target, overTarget: check.overTarget }
          : { menuPriceCents: null, foodCostPct: null, targetPct: null, overTarget: false }),
      }
    })
    return { items, currency: data.settings.currency, showMoney }
  })

export type RecipeListItem = Awaited<ReturnType<typeof listRecipesFn>>['items'][number]

/**
 * Everything the recipe editor needs: the recipe, and the inputs to cost it live in the browser
 * (all ingredients and batch recipes, so sub-recipes roll up exactly as on the server).
 */
export const getRecipeEditorFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .validator(z.object({ id: z.string(), kind: z.enum(['dish', 'prep']).optional() }))
  .handler(async ({ data: { id, kind }, context: { viewer } }) => {
    const data = await loadCostingData(db, viewer.organization.id)
    const showMoney = can(viewer.role, 'seeMargins')
    const isNew = id === 'new'
    const row = isNew ? null : data.recipeRows.find((r) => r.id === id)
    if (!isNew && !row) throw new HttpError(404, 'Recipe not found.')

    const input = row ? data.recipes.find((r) => r.id === row.id)! : null
    const lineNotes = row
      ? await db.select({ id: recipeLines.id, note: recipeLines.note }).from(recipeLines).where(eq(recipeLines.recipeId, row.id))
      : []
    const notes = new Map(lineNotes.map((l) => [l.id, l.note]))
    const usedBy = row
      ? data.recipes.filter((r) => r.lines.some((l) => l.kind === 'recipe' && l.recipeId === row.id)).map((r) => ({ id: r.id, name: r.name }))
      : []

    const recipe = {
      id: row?.id,
      name: row?.name ?? '',
      kind: (row?.kind ?? kind ?? 'dish') as 'dish' | 'prep',
      category: row?.category ?? ((kind ?? 'dish') === 'dish' ? 'Mains' : 'Sauces & bases'),
      description: row?.description ?? null,
      method: row?.method ?? null,
      yieldQty: row?.yieldQty ?? 1,
      yieldUnit: (row?.yieldUnit ?? ((kind ?? 'dish') === 'dish' ? 'portion' : 'kg')) as Unit,
      densityGPerMl: row?.densityGPerMl ?? null,
      gramsPerEach: row?.gramsPerEach ?? null,
      menuPriceCents: showMoney ? (row?.menuPriceCents ?? null) : null,
      targetPct: showMoney ? (row?.targetPct ?? null) : null,
      onMenu: row?.onMenu ?? true,
      image: row?.image ?? null,
      updatedAt: row?.updatedAt ?? null,
      lines: (input?.lines ?? []).map((l) => ({
        ingredientId: l.kind === 'ingredient' ? l.ingredientId : null,
        subRecipeId: l.kind === 'recipe' ? l.recipeId : null,
        qty: l.qty,
        unit: l.unit,
        note: (l.id && notes.get(l.id)) || null,
      })),
    }

    const categories = [...new Set(data.recipeRows.map((r) => r.category))].sort()
    return {
      recipe,
      ingredients: data.ingredients.map((i) => ({ ...i, dimension: dimensionOf(i.purchase.packUnit) })),
      // Batch recipes that can be used as a line (never the recipe itself).
      preps: data.recipes
        .filter((r) => data.recipeRows.find((x) => x.id === r.id)?.kind === 'prep')
        .map((r) => ({ ...r, dimension: dimensionOf(r.yieldUnit) })),
      allRecipes: data.recipes,
      categories,
      usedBy,
      settings: data.settings,
      showMoney,
      canEdit: can(viewer.role, 'editRecipes'),
      canEditPrice: can(viewer.role, 'editMenuPrices'),
    }
  })

export type RecipeEditorData = Awaited<ReturnType<typeof getRecipeEditorFn>>

export const saveRecipeFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(recipeSchema)
  .handler(async ({ data: form, context: { viewer } }) => {
    requirePermission(viewer, 'editRecipes')
    const orgId = viewer.organization.id
    const data = await loadCostingData(db, orgId)

    const existing = form.id ? data.recipeRows.find((r) => r.id === form.id) : null
    if (form.id && !existing) throw new HttpError(404, 'Recipe not found.')
    if (existing && existing.kind !== form.kind) {
      const usedAsSub = data.recipes.some((r) => r.lines.some((l) => l.kind === 'recipe' && l.recipeId === existing.id))
      if (usedAsSub && form.kind === 'dish') throw new HttpError(400, 'This batch recipe is used in other recipes, so it can’t become a dish.')
    }

    // Every line must point at this organization's own ingredients and batch recipes, in a unit that converts.
    const ingredientsById = new Map(data.ingredients.map((i) => [i.id, i]))
    const prepsById = new Map(data.recipes.filter((r) => data.recipeRows.find((x) => x.id === r.id)?.kind === 'prep').map((r) => [r.id, r]))
    form.lines.forEach((line, i) => {
      const n = i + 1
      if (line.ingredientId) {
        const ing = ingredientsById.get(line.ingredientId)
        if (!ing) throw new HttpError(400, `Line ${n}: unknown ingredient.`)
        try {
          toBase(1, line.unit, dimensionOf(ing.purchase.packUnit), ing)
        } catch (err) {
          throw new HttpError(400, `Line ${n} (${ing.name}): ${(err as Error).message}`)
        }
      } else if (line.subRecipeId) {
        const sub = prepsById.get(line.subRecipeId)
        if (!sub) throw new HttpError(400, `Line ${n}: unknown batch recipe.`)
        if (form.id && wouldCreateCycle(form.id, sub.id, new Map(data.recipes.map((r) => [r.id, r])))) {
          throw new HttpError(400, `Line ${n}: ${sub.name} already uses this recipe, so it can’t be used here.`)
        }
        try {
          toBase(1, line.unit, dimensionOf(sub.yieldUnit), sub)
        } catch (err) {
          throw new HttpError(400, `Line ${n} (${sub.name}): ${(err as Error).message}`)
        }
      }
    })

    // A chef can edit the recipe but not its price or target: keep what is stored.
    const mayPrice = can(viewer.role, 'editMenuPrices')
    const values = {
      name: form.name,
      kind: form.kind,
      category: form.category,
      description: form.description || null,
      method: form.method || null,
      yieldQty: form.yieldQty,
      yieldUnit: form.yieldUnit,
      densityGPerMl: form.densityGPerMl,
      gramsPerEach: form.gramsPerEach,
      onMenu: form.kind === 'dish' ? form.onMenu : false,
      menuPriceCents: form.kind === 'dish' ? (mayPrice ? form.menuPriceCents : (existing?.menuPriceCents ?? null)) : null,
      targetPct: form.kind === 'dish' ? (mayPrice ? form.targetPct : (existing?.targetPct ?? null)) : null,
    }

    return db.transaction(async (tx) => {
      let id = form.id
      if (id) {
        await tx.update(recipes).set(values).where(and(eq(recipes.id, id), eq(recipes.organizationId, orgId)))
        await tx.delete(recipeLines).where(eq(recipeLines.recipeId, id))
      } else {
        const [row] = await tx.insert(recipes).values({ organizationId: orgId, ...values }).returning({ id: recipes.id })
        id = row.id
      }
      if (form.lines.length > 0) {
        await tx.insert(recipeLines).values(
          form.lines.map((l, position) => ({
            recipeId: id!,
            position,
            ingredientId: l.ingredientId,
            subRecipeId: l.subRecipeId,
            qty: l.qty,
            unit: l.unit,
            note: l.note || null,
          })),
        )
      }
      return { id: id! }
    })
  })

export const deleteRecipeFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editRecipes')
    const orgId = viewer.organization.id
    const users = await db
      .select({ name: recipes.name })
      .from(recipeLines)
      .innerJoin(recipes, eq(recipeLines.recipeId, recipes.id))
      .where(and(eq(recipeLines.subRecipeId, data.id), eq(recipes.organizationId, orgId)))
    if (users.length > 0) {
      const names = [...new Set(users.map((u) => u.name))]
      throw new HttpError(400, `Used in ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}. Remove it from those recipes first.`)
    }
    await db.delete(recipes).where(and(eq(recipes.id, data.id), eq(recipes.organizationId, orgId)))
    return { ok: true }
  })

export const duplicateRecipeFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editRecipes')
    const orgId = viewer.organization.id
    const [row] = await db.select().from(recipes).where(and(eq(recipes.id, data.id), eq(recipes.organizationId, orgId)))
    if (!row) throw new HttpError(404, 'Recipe not found.')
    const lines = await db.select().from(recipeLines).where(eq(recipeLines.recipeId, row.id))
    return db.transaction(async (tx) => {
      const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = row
      const [copy] = await tx
        .insert(recipes)
        .values({ ...rest, name: `${row.name} (copy)`, onMenu: false })
        .returning({ id: recipes.id })
      if (lines.length)
        await tx.insert(recipeLines).values(lines.map(({ id: _l, recipeId: _r, ...l }) => ({ ...l, recipeId: copy.id })))
      return { id: copy.id }
    })
  })
