// Who is asking: the signed-in user, their organization (kitchen) and their role in it.

import '@tanstack/react-start/server-only'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, eq } from 'drizzle-orm'
import { can, isRole, type Permission, type Role } from '@/core/permissions'
import { auth } from './auth'
import { db, dbReady } from './db/client'
import { member, organization } from './db/schema'

export interface Viewer {
  user: { id: string; name: string; email: string }
  organization: { id: string; name: string; slug: string }
  role: Role
  memberId: string
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

/** The current viewer, or null when signed out. Accepts explicit headers for server routes. */
export async function getViewer(headers?: Headers): Promise<Viewer | null> {
  await dbReady()
  const session = await auth.api.getSession({ headers: headers ?? getRequestHeaders() })
  if (!session) return null

  const activeOrgId = (session.session as { activeOrganizationId?: string | null }).activeOrganizationId
  const memberships = await db
    .select({ memberId: member.id, role: member.role, org: organization })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(eq(member.userId, session.user.id))
    .orderBy(asc(member.createdAt))
  const membership = memberships.find((m) => m.org.id === activeOrgId) ?? memberships[0]
  if (!membership || !isRole(membership.role)) return null

  return {
    user: { id: session.user.id, name: session.user.name, email: session.user.email },
    organization: { id: membership.org.id, name: membership.org.name, slug: membership.org.slug },
    role: membership.role,
    memberId: membership.memberId,
  }
}

export async function requireViewer(headers?: Headers): Promise<Viewer> {
  const viewer = await getViewer(headers)
  if (!viewer) throw new HttpError(401, 'Please sign in again.')
  return viewer
}

export function requirePermission(viewer: Viewer, permission: Permission): void {
  if (!can(viewer.role, permission)) {
    throw new HttpError(403, 'Your role doesn’t allow this. Ask the owner if you need access.')
  }
}

/** True if `userId` is a member of `organizationId` with one of `roles`. */
export async function hasRole(userId: string, organizationId: string, roles: Role[]): Promise<boolean> {
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, organizationId)))
  return !!row && isRole(row.role) && roles.includes(row.role)
}
