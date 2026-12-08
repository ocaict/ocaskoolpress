import { toNextJsHandler } from 'better-auth/next-js'

import { ensureMigrations } from '@/db'
import { auth } from '@/lib/auth'

const { GET: authGet, POST: authPost } = toNextJsHandler(auth)

/**
 * The local PGlite database has no separate migration step, so the schema is
 * brought up to date before the first auth request. On a real Postgres this
 * resolves to an already-applied no-op.
 */
export const GET: typeof authGet = async (request) => {
  await ensureMigrations()
  return authGet(request)
}

export const POST: typeof authGet = async (request) => {
  await ensureMigrations()
  return authPost(request)
}
