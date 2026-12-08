import type { Config } from 'drizzle-kit'

/**
 * `drizzle-kit generate` is offline: it reads the schema and writes SQL to
 * ./drizzle. Applying migrations is done at runtime for the local PGlite
 * database and by CI against Neon in production.
 */
export default {
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
} satisfies Config
