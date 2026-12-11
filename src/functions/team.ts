import { createServerFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'
import { and, asc, count, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { isRole, ROLES } from '@/core/permissions'
import { inviteSchema, settingsSchema, supplierSchema } from '@/core/schemas'
import { auth } from '@/server/auth'
import { loadSettings } from '@/server/costing-service'
import { db, dbReady } from '@/server/db/client'
import { ingredients, invitation, member, organization, orgSettings, suppliers, user } from '@/server/db/schema'
import { HttpError, requirePermission } from '@/server/session'
import { authed } from './middleware'

export const getTeamFn = createServerFn({ method: 'GET' })
  .middleware([authed])
  .handler(async ({ context: { viewer } }) => {
    const orgId = viewer.organization.id
    const [members, invites, settings, supplierRows] = await Promise.all([
      db
        .select({ id: member.id, role: member.role, joinedAt: member.createdAt, userId: user.id, name: user.name, email: user.email })
        .from(member)
        .innerJoin(user, eq(member.userId, user.id))
        .where(eq(member.organizationId, orgId))
        .orderBy(asc(member.createdAt)),
      db
        .select()
        .from(invitation)
        .where(and(eq(invitation.organizationId, orgId), eq(invitation.status, 'pending')))
        .orderBy(desc(invitation.createdAt)),
      loadSettings(db, orgId),
      db
        .select({
          id: suppliers.id,
          name: suppliers.name,
          contactName: suppliers.contactName,
          email: suppliers.email,
          phone: suppliers.phone,
          deliveryDays: suppliers.deliveryDays,
          ingredientCount: count(ingredients.id),
        })
        .from(suppliers)
        .leftJoin(ingredients, eq(ingredients.supplierId, suppliers.id))
        .where(eq(suppliers.organizationId, orgId))
        .groupBy(suppliers.id)
        .orderBy(asc(suppliers.name)),
    ])
    const canManage = viewer.role === 'owner'
    return {
      organization: viewer.organization,
      settings,
      members: members.map((m) => ({ ...m, role: isRole(m.role) ? m.role : 'viewer', isYou: m.userId === viewer.user.id })),
      // Only owners see invitations (the link lets someone join).
      invitations: canManage
        ? invites
            .filter((i) => i.expiresAt > new Date())
            .map((i) => ({ id: i.id, email: i.email, role: isRole(i.role) ? i.role : 'viewer', expiresAt: i.expiresAt }))
        : [],
      suppliers: supplierRows,
    }
  })

export const updateSettingsFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(settingsSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editSettings')
    const orgId = viewer.organization.id
    await db.transaction(async (tx) => {
      await tx.update(organization).set({ name: data.name }).where(eq(organization.id, orgId))
      await tx
        .insert(orgSettings)
        .values({ organizationId: orgId, currency: data.currency, defaultTargetPct: data.defaultTargetPct, priceStepCents: data.priceStepCents })
        .onConflictDoUpdate({
          target: orgSettings.organizationId,
          set: { currency: data.currency, defaultTargetPct: data.defaultTargetPct, priceStepCents: data.priceStepCents },
        })
    })
    return { ok: true }
  })

export const changeRoleFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ memberId: z.string(), role: z.enum(ROLES) }))
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'manageTeam')
    const orgId = viewer.organization.id
    const [target] = await db.select().from(member).where(and(eq(member.id, data.memberId), eq(member.organizationId, orgId)))
    if (!target) throw new HttpError(404, 'That person is no longer on the team.')
    if (target.role === 'owner' && data.role !== 'owner') await assertAnotherOwner(orgId, target.id)
    await db.update(member).set({ role: data.role }).where(eq(member.id, target.id))
    return { ok: true }
  })

export const removeMemberFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ memberId: z.string() }))
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'manageTeam')
    const orgId = viewer.organization.id
    const [target] = await db.select().from(member).where(and(eq(member.id, data.memberId), eq(member.organizationId, orgId)))
    if (!target) return { ok: true }
    if (target.userId === viewer.user.id) throw new HttpError(400, 'You can’t remove yourself.')
    if (target.role === 'owner') await assertAnotherOwner(orgId, target.id)
    await db.delete(member).where(eq(member.id, target.id))
    return { ok: true }
  })

async function assertAnotherOwner(orgId: string, exceptMemberId: string) {
  const owners = await db.select({ id: member.id }).from(member).where(and(eq(member.organizationId, orgId), eq(member.role, 'owner')))
  if (owners.filter((o) => o.id !== exceptMemberId).length === 0) {
    throw new HttpError(400, 'A business needs at least one owner. Make someone else owner first.')
  }
}

/** Creates an invitation. There is no email service: the owner copies the link and sends it themselves. */
export const createInviteFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(inviteSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'manageTeam')
    const email = data.email.toLowerCase()
    const [existing] = await db
      .select({ id: member.id })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(and(eq(member.organizationId, viewer.organization.id), eq(user.email, email)))
    if (existing) throw new HttpError(400, 'That person is already on the team.')
    const invite = await auth.api.createInvitation({
      headers: getRequestHeaders(),
      body: { email, role: data.role, organizationId: viewer.organization.id, resend: true },
    })
    return { id: invite.id }
  })

export const cancelInviteFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(z.object({ invitationId: z.string() }))
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'manageTeam')
    await auth.api.cancelInvitation({ headers: getRequestHeaders(), body: { invitationId: data.invitationId } })
    return { ok: true }
  })

/** Public: what an invitation link is for. Shows only the business name, the role and the invited email. */
export const getInviteFn = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.string().max(64) }))
  .handler(async ({ data }) => {
    await dbReady()
    const [row] = await db
      .select({ id: invitation.id, email: invitation.email, role: invitation.role, status: invitation.status, expiresAt: invitation.expiresAt, orgName: organization.name })
      .from(invitation)
      .innerJoin(organization, eq(invitation.organizationId, organization.id))
      .where(eq(invitation.id, data.id))
    if (!row) return null
    const usable = row.status === 'pending' && row.expiresAt > new Date()
    return { ...row, usable }
  })

export const acceptInviteFn = createServerFn({ method: 'POST' })
  .validator(z.object({ invitationId: z.string().max(64) }))
  .handler(async ({ data }) => {
    await dbReady()
    const headers = getRequestHeaders()
    try {
      const result = await auth.api.acceptInvitation({ headers, body: { invitationId: data.invitationId } })
      const orgId = result?.member.organizationId
      if (orgId) await auth.api.setActiveOrganization({ headers, body: { organizationId: orgId } })
    } catch (err) {
      const message = err instanceof Error ? err.message : ''
      throw new HttpError(400, /recipient/i.test(message) ? 'This invitation was sent to a different email address.' : 'This invitation is no longer valid.')
    }
    return { ok: true }
  })

export const saveSupplierFn = createServerFn({ method: 'POST' })
  .middleware([authed])
  .validator(supplierSchema)
  .handler(async ({ data, context: { viewer } }) => {
    requirePermission(viewer, 'editIngredients')
    const orgId = viewer.organization.id
    const values = { name: data.name, contactName: data.contactName, email: data.email, phone: data.phone, deliveryDays: data.deliveryDays }
    if (data.id) {
      await db.update(suppliers).set(values).where(and(eq(suppliers.id, data.id), eq(suppliers.organizationId, orgId)))
      return { id: data.id }
    }
    const [row] = await db.insert(suppliers).values({ organizationId: orgId, ...values }).returning({ id: suppliers.id })
    return { id: row.id }
  })
