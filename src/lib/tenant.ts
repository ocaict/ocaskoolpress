import { eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import { db } from '@/db'
import { schools } from '@/db/schema'
import type { Role } from '@/db/schema'
import { getSession, requireUser } from '@/lib/session'

export type Tenant = typeof schools.$inferSelect
export type TenantUser = Awaited<ReturnType<typeof requireUser>>

/**
 * The school this request belongs to.
 *
 * Two sources, in order:
 *   1. The `/s/:slug` prefix, put on the request by `src/middleware.ts`.
 *   2. The signed-in user's own school, for unprefixed URLs.
 *
 * Cached per request, so a page, its layout and every component share one
 * lookup.
 */
export const getTenant = cache(async (): Promise<Tenant | null> => {
  const requestHeaders = await headers()
  const slug = requestHeaders.get('x-ocas-school-slug')

  if (slug) {
    const [school] = await db.select().from(schools).where(eq(schools.slug, slug)).limit(1)
    return school && school.isActive ? school : null
  }

  const session = await getSession()
  const schoolId = session?.user.schoolId
  if (!schoolId) return null

  const [school] = await db.select().from(schools).where(eq(schools.id, schoolId)).limit(1)
  return school && school.isActive ? school : null
})

/** The slug from the URL, if the request came in through `/s/:slug`. */
export const getRequestedSlug = cache(async (): Promise<string | null> => {
  const requestHeaders = await headers()
  return requestHeaders.get('x-ocas-school-slug')
})

/**
 * The guard every school-scoped page calls.
 *
 * Redirects to sign-in when there is no session, 404s when the URL names a
 * school that does not exist — and 404s when it names a school the user does
 * not belong to. Deliberately the same response as "not found": a signed-in
 * admin of school A must not be able to probe which slugs exist.
 */
export const requireUserTenant = async (): Promise<{ user: Awaited<ReturnType<typeof requireUser>>; tenant: Tenant }> => {
  const user = await requireUser()
  const tenant = await getTenant()

  if (!tenant) notFound()
  if (user.schoolId !== tenant.id) notFound()
  // A deactivated staff member keeps a valid session cookie until it expires.
  // Every route, action and API must reject them — not just the dashboard shell.
  if (user.isActive === false) notFound()

  return { user, tenant }
}

/**
 * Any signed-in member of this school with one of the allowed roles.
 *
 * Server actions and route handlers are endpoints in their own right; a page
 * guard protects rendering but says nothing about a POST made directly.
 */
export const requireRoleTenant = async (
  ...allowed: Role[]
): Promise<{ user: TenantUser; tenant: Tenant }> => {
  const { user, tenant } = await requireUserTenant()
  const role = user.role as Role | undefined
  if (!role || !allowed.includes(role)) notFound()
  return { user, tenant }
}

/** Exams, marks and results: admins and teachers only. */
export const requireAcademicTenant = () =>
  requireRoleTenant('admin', 'super_admin', 'teacher')

/** Parent portal: a parent, never a pupil or another role. */
export const requireParentTenant = () => requireRoleTenant('parent')

/**
 * Setup pages and actions: an admin of this school, nobody else.
 *
 * 404 rather than 403, for the same reason cross-tenant reads do — a teacher
 * should not learn that an admin area exists at a URL they guessed.
 */
export const requireAdminTenant = async (): Promise<{
  user: Awaited<ReturnType<typeof requireUser>>
  tenant: Tenant
}> => {
  const { user, tenant } = await requireUserTenant()
  if (user.role !== 'admin' && user.role !== 'super_admin') notFound()
  return { user, tenant }
}

/** Same guard, for a tenant that needs no signed-in user (branded login). */
export const requireTenant = async (): Promise<Tenant> => {
  const tenant = await getTenant()
  if (!tenant) notFound()
  return tenant
}
