// Starts a dev server for the browser tests on port 3201 with its own, freshly seeded database,
// so tests never touch your local data in ./data.
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import path from 'node:path'

const dataDir = path.resolve('.e2e-data')
rmSync(dataDir, { recursive: true, force: true })

const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'dev', '--host', '127.0.0.1', '--port', '3201', '--strictPort', '--bypass-lock'], {
  stdio: 'inherit',
  env: { ...process.env, YIELD_DATA_DIR: dataDir, YIELD_VITE_CACHE: 'node_modules/.vite-e2e', YIELD_DISABLE_RATE_LIMIT: '1', BETTER_AUTH_URL: 'http://127.0.0.1:3201' },
})
const stop = () => child.kill()
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
child.on('exit', (code) => process.exit(code ?? 0))
