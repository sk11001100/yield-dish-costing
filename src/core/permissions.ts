// Team roles. The server checks these on every request; the UI uses the same rules to hide controls.
//
// - owner:  everything, including margins, menu prices, team and settings
// - chef:   edits ingredients, recipes and supplier prices; sees costs, but not menu prices or margins
// - viewer: reads everything the owner can see, changes nothing (a bookkeeper or investor)

export const ROLES = ['owner', 'chef', 'viewer'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_INFO: Record<Role, { label: string; summary: string }> = {
  owner: { label: 'Owner', summary: 'Everything, including menu prices, margins, team and settings.' },
  chef: { label: 'Chef', summary: 'Edits ingredients, recipes and supplier prices. Sees costs, not margins.' },
  viewer: { label: 'Viewer', summary: 'Reads everything, changes nothing.' },
}

export type Permission =
  | 'seeMargins'
  | 'editIngredients'
  | 'editRecipes'
  | 'importPrices'
  | 'editMenuPrices'
  | 'editSales'
  | 'manageTeam'
  | 'editSettings'

const GRANTS: Record<Role, readonly Permission[]> = {
  owner: ['seeMargins', 'editIngredients', 'editRecipes', 'importPrices', 'editMenuPrices', 'editSales', 'manageTeam', 'editSettings'],
  chef: ['editIngredients', 'editRecipes', 'importPrices'],
  viewer: ['seeMargins'],
}

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return !!role && GRANTS[role].includes(permission)
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}
