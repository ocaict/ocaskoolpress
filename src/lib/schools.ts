import { eq } from 'drizzle-orm'

import { db } from '@/db'
import { schools, users } from '@/db/schema'
import { auth } from '@/lib/auth'
import { isValidHex } from '@/lib/colors'
import { validateSlug } from '@/lib/slug'

export type CreateSchoolInput = {
  schoolName?: unknown
  slug?: unknown
  primary?: unknown
  accent?: unknown
  adminName?: unknown
  adminEmail?: unknown
  adminPassword?: unknown
}

export type CreateSchoolResult =
  | { ok: true; slug: string }
  | { ok: false; errors: Record<string, string> }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/**
 * Creates a school and its first administrator.
 *
 * Ordering matters: the school row is written first so the admin has something
 * to belong to, and is deleted again if the account cannot be created (usually
 * a duplicate email). Better Auth manages its own transaction, so the two
 * writes cannot share one — the compensation is explicit instead.
 *
 * `headers` must be the real request headers: Better Auth uses them to create
 * the new admin's session, which is what signs them in straight after signup.
 */
export async function createSchoolWithAdmin(
  input: CreateSchoolInput,
  headers: Headers
): Promise<CreateSchoolResult> {
  const errors: Record<string, string> = {}

  const schoolName = text(input.schoolName)
  const adminName = text(input.adminName)
  const adminEmail = text(input.adminEmail).toLowerCase()
  const adminPassword = typeof input.adminPassword === 'string' ? input.adminPassword : ''

  if (schoolName.length < 2) errors.schoolName = 'Enter your school\u2019s name.'
  if (schoolName.length > 120) errors.schoolName = 'That name is too long.'

  const slugCheck = validateSlug(text(input.slug))
  let slug = ''
  if (!slugCheck.ok) {
    errors.slug = slugCheck.message
  } else {
    slug = slugCheck.slug
    const [taken] = await db
      .select({ id: schools.id })
      .from(schools)
      .where(eq(schools.slug, slug))
      .limit(1)
    if (taken) errors.slug = 'That address is already taken.'
  }

  const primary = text(input.primary)
  const accent = text(input.accent)
  if (primary && !isValidHex(primary)) errors.primary = 'Pick a colour.'
  if (accent && !isValidHex(accent)) errors.accent = 'Pick a colour.'

  if (adminName.length < 2) errors.adminName = 'Enter your full name.'
  if (!EMAIL.test(adminEmail)) errors.adminEmail = 'Enter a valid email address.'

  if (adminPassword.length < 8) {
    errors.adminPassword = 'Use at least 8 characters.'
  }

  if (Object.keys(errors).length === 0) {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1)
    if (existing) errors.adminEmail = 'That email already has an account. Sign in instead.'
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const [school] = await db
    .insert(schools)
    .values({
      slug,
      name: schoolName,
      colors: {
        ...(primary ? { primary } : {}),
        ...(accent ? { accent } : {}),
      },
    })
    .returning()

  try {
    await auth.api.signUpEmail({
      body: { email: adminEmail, password: adminPassword, name: adminName },
      headers,
    })
  } catch {
    await db.delete(schools).where(eq(schools.id, school.id))
    return {
      ok: false,
      errors: { adminEmail: 'That email already has an account. Sign in instead.' },
    }
  }

  // schoolId is input:false in the auth config; assigning it is the server's
  // job, and it is the step that makes this account the school's admin.
  await db
    .update(users)
    .set({ schoolId: school.id, role: 'admin' })
    .where(eq(users.email, adminEmail))

  return { ok: true, slug }
}
