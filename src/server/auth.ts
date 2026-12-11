// Better Auth: email + password, sessions in the local database, organizations with three roles.
// Nothing leaves this machine: no email service (invitations are shared as links), no outside auth provider.

import '@tanstack/react-start/server-only'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { organization } from 'better-auth/plugins'
import { createAccessControl } from 'better-auth/plugins/access'
import { defaultStatements, ownerAc, memberAc } from 'better-auth/plugins/organization/access'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { DATA_DIR, db } from './db/client'
import * as schema from './db/schema'

/** A random secret created on first start and kept next to the database (never committed). */
function authSecret(): string {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET
  const file = path.join(DATA_DIR, 'auth-secret')
  if (existsSync(file)) return readFileSync(file, 'utf8').trim()
  mkdirSync(DATA_DIR, { recursive: true })
  const secret = randomBytes(32).toString('base64url')
  writeFileSync(file, secret, { mode: 0o600 })
  return secret
}

// Organization roles. App permissions (who sees margins, who edits recipes) live in core/permissions.ts;
// these only control what each role may do to the organization itself (invite, remove members...).
const ac = createAccessControl(defaultStatements)
const roles = {
  owner: ac.newRole(ownerAc.statements),
  chef: ac.newRole(memberAc.statements),
  viewer: ac.newRole(memberAc.statements),
}

export const auth = betterAuth({
  appName: 'Yield',
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://127.0.0.1:3200',
  trustedOrigins: ['http://127.0.0.1:3200', 'http://127.0.0.1:3201'],
  secret: authSecret(),
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  session: { expiresIn: 60 * 60 * 24 * 14, cookieCache: { enabled: true, maxAge: 60 } },
  // Sign-in is limited to a few attempts per 10 seconds per IP (Better Auth's defaults). Only the throwaway
  // browser-test server turns this off, because the tests sign in many times in a row.
  rateLimit: { enabled: process.env.YIELD_DISABLE_RATE_LIMIT !== '1', window: 60, max: 100 },
  plugins: [
    organization({ ac, roles, creatorRole: 'owner', allowUserToCreateOrganization: true }),
    tanstackStartCookies(),
  ],
})
