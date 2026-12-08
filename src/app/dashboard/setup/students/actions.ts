'use server'

import { db } from '@/db'
import { users } from '@/db/schema'
import { eq, and } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'

import type { SetupState } from '@/app/dashboard/setup/setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

export async function addStudentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const name = read(formData, 'name')
  const email = read(formData, 'email')
  const className = read(formData, 'class')

  const errors: Record<string, string> = {}

  if (!name) {
    errors.name = 'Student name is required.'
  }
  if (!email) {
    errors.email = 'Student email is required.'
  }
  if (!className) {
    errors.className = 'Class is required.'
  }

  if (Object.keys(errors).length > 0) {
    return { errors, done: previous.done }
  }

  // Check if student with this name already exists in this school
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.name, name), eq(users.schoolId, tenant.id)))
    .limit(1)

  if (existing) {
    return { errors: { name: 'A student with this name already exists in this school.' }, done: previous.done }
  }

  await db.insert(users).values({
    id: crypto.randomUUID(),
    name,
    email,
    schoolId: tenant.id,
    role: 'student' as const,
    isActive: true,
  })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Student added successfully.' }
}