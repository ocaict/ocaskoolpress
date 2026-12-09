'use server'

import { db } from '@/db'
import { users } from '@/db/schema'
import { eq, and, asc } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import { inSchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'

import type { SetupState } from '@/app/dashboard/setup/setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

/** Add a parent/guardian user to this school. */
export async function addParentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const name = read(formData, 'name').trim()
  const email = read(formData, 'email').trim()
  const phone = read(formData, 'phone').trim().replace(/[\s\-()]/g, '')

  const errors: Record<string, string> = {}

  if (!name) {
    errors.name = 'Parent name is required.'
  }
  if (!email) {
    errors.email = 'Parent email is required.'
  }
  if (!phone) {
    errors.phone = 'Phone number is required.'
  }

  // Nigerian phone validation
  const phonePattern = /^(\+?234|0)?[789]\d{9}$/i
  if (phone && !phonePattern.test(phone)) {
    errors.phone = 'Enter a valid Nigerian phone number (e.g. 08031234567 or +2348031234567).'
  }

  if (Object.keys(errors).length > 0) {
    return { errors, done: previous.done }
  }

  // Check if parent with this email already exists in this school
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), eq(users.schoolId, tenant.id)))
    .limit(1)

  if (existing) {
    return { errors: { email: 'A parent with this email already exists in this school.' }, done: previous.done }
  }

  await db.insert(users).values({
    id: crypto.randomUUID(),
    name,
    email,
    phone,
    schoolId: tenant.id,
    role: 'parent' as const,
    isActive: true,
  })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Parent added successfully.' }
}

/** Parents/guardians belonging to this school. */
export async function listParents(tenant: Tenant) {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
    })
    .from(users)
    .where(and(inSchool(users, tenant), eq(users.role, 'parent')))
    .orderBy(asc(users.name))
}