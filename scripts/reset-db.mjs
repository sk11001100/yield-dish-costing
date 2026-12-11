// Deletes the local database so the next start creates a fresh copy of the demo kitchen.
// Stop the dev server first (PGlite keeps the folder open while it runs).
import { existsSync, rmSync } from 'node:fs'
import path from 'node:path'

const dir = path.resolve(process.env.YIELD_DATA_DIR ?? 'data', 'pglite')
if (!existsSync(dir)) {
  console.log('No local database yet. It is created on the next start.')
} else {
  rmSync(dir, { recursive: true, force: true })
  console.log(`Deleted ${dir}. The demo kitchen is recreated on the next start.`)
}
