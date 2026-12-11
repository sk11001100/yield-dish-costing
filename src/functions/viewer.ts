import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { slugify } from '@/lib/format'
import { auth } from '@/server/auth'
import { loadSettings } from '@/server/costing-service'
import { db } from '@/server/db/client'
import { seedSampleKitchen } from '@/server/db/seed'
import { getViewer, HttpError } from '@/server/session'
import { getRequestHeaders } from '@tanstack/react-start/server'

/** The signed-in person, their kitchen, role and money settings, or null when signed out. */
export const getViewerFn = createServerFn({ method: 'GET' }).handler(async () => {
  const viewer = await getViewer()
  if (!viewer) return null
  const settings = await loadSettings(db, viewer.organization.id)
  return { ...viewer, settings }
})

/**
 * After sign-up: creates the person's own kitchen, filled with a private copy of the sample data,
 * and makes it their active organization.
 */
export const createKitchenFn = createServerFn({ method: 'POST' })
  .validator(z.object({ name: z.string().trim().min(1, 'Business name is required').max(80) }))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders()
    const session = await auth.api.getSession({ headers })
    if (!session) throw new HttpError(401, 'Please sign in again.')
    const existing = await getViewer(headers)
    if (existing) return { organizationId: existing.organization.id }

    const slug = `${slugify(data.name)}-${crypto.randomUUID().slice(0, 6)}`
    const org = await auth.api.createOrganization({ headers, body: { name: data.name, slug } })
    if (!org) throw new Error('Could not create the business.')
    await seedSampleKitchen(db, org.id, session.user.id)
    await auth.api.setActiveOrganization({ headers, body: { organizationId: org.id } })
    return { organizationId: org.id }
  })
