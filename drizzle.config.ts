import { defineConfig } from 'drizzle-kit'

// Only used to generate SQL migrations (`bun run db:generate`). The app applies them itself on start.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/server/db/schema.ts',
  out: './drizzle',
})
