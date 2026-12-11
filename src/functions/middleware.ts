import { createMiddleware } from '@tanstack/react-start'
import { requireViewer } from '@/server/session'

/** Requires a signed-in member and passes `viewer` (user, organization, role) to the server function. */
export const authed = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const viewer = await requireViewer()
  return next({ context: { viewer } })
})
