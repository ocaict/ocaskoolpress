import { eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

import { db, ensureMigrations } from '@/db'
import { schools } from '@/db/schema'
import { auth } from '@/lib/auth'

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getSession>>>['user']

/** The session for this request, or null. Cached per request. */
export const getSession = cache(async () => {
  await ensureMigrations()
  return auth.api.getSession({ headers: await headers() })
})

/**
 * Every page under /dashboard calls this. It is the real guard — middleware
 * only bounces obvious cases, because a cookie existing does not mean a
 * session row does.
 */
export const requireUser = async (): Promise<CurrentUser> => {
  const session = await getSession()
  if (!session) redirect('/login')
  return session.user
}

/** The signed-in user's school. Null only for platform super-admins. */
export const getCurrentSchool = async (schoolId: string | null | undefined) => {
  if (!schoolId) return null
  const [school] = await db.select().from(schools).where(eq(schools.id, schoolId)).limit(1)
  return school ?? null
}
