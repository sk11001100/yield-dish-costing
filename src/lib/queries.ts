import { queryOptions } from '@tanstack/react-query'
import { getDashboardFn } from '@/functions/dashboard'
import { listImportsFn } from '@/functions/imports'
import { getIngredientFn, getIngredientOptionsFn, listIngredientsFn } from '@/functions/ingredients'
import { getEngineeringFn, getMenuPricingFn, getWhatIfOptionsFn } from '@/functions/menu'
import { getRecipeEditorFn, listRecipesFn } from '@/functions/recipes'
import { getTeamFn } from '@/functions/team'
import { getViewerFn } from '@/functions/viewer'

export const viewerQuery = queryOptions({
  queryKey: ['viewer'],
  queryFn: () => getViewerFn(),
  staleTime: 60_000,
})

export type ViewerData = NonNullable<Awaited<ReturnType<typeof getViewerFn>>>

export const dashboardQuery = queryOptions({ queryKey: ['dashboard'], queryFn: () => getDashboardFn() })

export const ingredientsQuery = queryOptions({ queryKey: ['ingredients'], queryFn: () => listIngredientsFn() })

export const ingredientQuery = (id: string) =>
  queryOptions({ queryKey: ['ingredients', id], queryFn: () => getIngredientFn({ data: { id } }) })

export const ingredientOptionsQuery = queryOptions({ queryKey: ['ingredient-options'], queryFn: () => getIngredientOptionsFn() })

export const recipesQuery = queryOptions({ queryKey: ['recipes'], queryFn: () => listRecipesFn() })

export const recipeEditorQuery = (id: string, kind?: 'dish' | 'prep') =>
  queryOptions({ queryKey: ['recipes', id, kind ?? null], queryFn: () => getRecipeEditorFn({ data: { id, kind } }), staleTime: 0 })

export const menuPricingQuery = queryOptions({ queryKey: ['menu'], queryFn: () => getMenuPricingFn() })

export const engineeringQuery = (period?: string) =>
  queryOptions({ queryKey: ['engineering', period ?? null], queryFn: () => getEngineeringFn({ data: { period } }) })

export const whatIfOptionsQuery = queryOptions({ queryKey: ['what-if-options'], queryFn: () => getWhatIfOptionsFn() })

export const importsQuery = queryOptions({ queryKey: ['imports'], queryFn: () => listImportsFn() })

export const teamQuery = queryOptions({ queryKey: ['team'], queryFn: () => getTeamFn() })

/** Query keys whose data depends on prices or recipes; refreshed after any change to them. */
export const COSTING_KEYS = [['dashboard'], ['ingredients'], ['recipes'], ['menu'], ['engineering'], ['imports']] as const
