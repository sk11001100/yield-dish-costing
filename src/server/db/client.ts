// One PGlite database per process, saved in ./data/pglite (override with YIELD_DATA_DIR).
// Migrations from ./drizzle are applied on start, then the sample business is seeded if the database is empty.
//
// PGlite is single-connection and must never be opened twice on the same folder, so the instance lives on
// globalThis and survives hot module reloads in development.

import '@tanstack/react-start/server-only'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import * as schema from './schema'

export type Db = PgliteDatabase<typeof schema>

interface DbState {
  client: PGlite
  db: Db
  ready: Promise<void>
}

const globalState = globalThis as typeof globalThis & { __yieldDb?: DbState }

export const DATA_DIR = path.resolve(process.env.YIELD_DATA_DIR ?? 'data')

function open(): DbState {
  const dir = path.join(DATA_DIR, 'pglite')
  mkdirSync(dir, { recursive: true })
  const client = new PGlite(dir)
  const db = drizzle({ client, schema })
  const ready = (async () => {
    await client.waitReady
    await migrate(db, { migrationsFolder: path.resolve('drizzle') })
    const { seedIfEmpty } = await import('./seed')
    await seedIfEmpty(db)
  })()
  ready.catch((err) => console.error('[db] failed to start', err))
  return { client, db, ready }
}

function state(): DbState {
  globalState.__yieldDb ??= open()
  return globalState.__yieldDb
}

/** The database, usable straight away (queries wait for PGlite to open). */
export const db: Db = state().db

/** Resolves once migrations and the first-run seed are done. Await it before the first query of a request. */
export function dbReady(): Promise<void> {
  return state().ready
}

export async function closeDb(): Promise<void> {
  const s = globalState.__yieldDb
  if (!s) return
  await s.ready.catch(() => {})
  await s.client.close()
  globalState.__yieldDb = undefined
}
