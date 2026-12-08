import fs from 'node:fs'
import path from 'node:path'

import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'

import * as schema from './schema'

/**
 * Database handle.
 *
 * Local development runs on PGlite — a full Postgres compiled to WebAssembly,
 * stored in `.data/pg`, with no server and no account. The schema and every
 * query are ordinary Postgres, so pointing production at Neon is a driver
 * swap here and nothing else.
 *
 * PGlite allows exactly one process per data directory, so never open it from
 * a script while `npm run dev` is running.
 */
const MIGRATIONS_FOLDER = path.join(process.cwd(), 'drizzle')

export type Database = ReturnType<typeof createPool>['db']

function createPool() {
  const dataDir = path.join(process.cwd(), '.data', 'pg')
  // PGlite creates its own directory but not the parent.
  fs.mkdirSync(path.dirname(dataDir), { recursive: true })
  const client = new PGlite(dataDir)
  const db = drizzle(client, { schema })
  return { client, db }
}

/**
 * Next's dev server re-evaluates modules on every edit. Cache the handle on
 * globalThis, or each reload would open the data directory a second time.
 */
const globalForDb = globalThis as unknown as {
  __ocasDb?: ReturnType<typeof createPool>
  __ocasMigrated?: Promise<void>
}

const pool = globalForDb.__ocasDb ?? createPool()
if (process.env.NODE_ENV !== 'production') globalForDb.__ocasDb = pool

export const db = pool.db
export { schema }

/** Apply pending migrations once per process, in order, from ./drizzle. */
export function ensureMigrations(): Promise<void> {
  if (!globalForDb.__ocasMigrated) {
    globalForDb.__ocasMigrated = migrate(pool.db, {
      migrationsFolder: MIGRATIONS_FOLDER,
    }).catch((error: unknown) => {
      // Reset so a later request retries instead of caching the failure.
      globalForDb.__ocasMigrated = undefined
      throw new Error(
        'Could not open the local database at .data/pg. PGlite allows one ' +
          'process per data directory: stop any other dev server or build, ' +
          'then retry. To wipe and re-seed: npm run db:reset',
        { cause: error }
      )
    })
  }
  return globalForDb.__ocasMigrated
}
