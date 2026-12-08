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

/** Add a teacher user to this school. */
export async function addTeacherAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const name = read(formData, 'name')
  const email = read(formData, 'email')

  if (!name) {
    return { errors: { name: 'Teacher name is required.' }, done: previous.done }
  }
  if (!email || !email.includes('@')) {
    return { errors: { email: 'Valid email is required.' }, done: previous.done }
  }

  // Check if a user with this email already exists in this school
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), eq(users.schoolId, tenant.id)))
    .limit(1)

  if (existing) {
    return { errors: { email: 'A teacher with this email already exists in this school.' }, done: previous.done }
  }

  // Create the user with role='teacher'
  await db.insert(users).values({
    id: crypto.randomUUID(),
    name,
    email,
    schoolId: tenant.id,
    role: 'teacher' as const,
    isActive: true,
  })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Teacher added successfully.' }
}

/** Remove a teacher from this school. */
export async function removeTeacherAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const teacherId = read(formData, 'teacherId')
  if (!teacherId) {
    return { errors: { teacherId: 'Teacher ID is required.' }, done: previous.done }
  }

  // Verify the teacher belongs to this school
  const [teacher] = await db
    .select({ id: users.id, name: users.name, role: users.role })
    .from(users)
    .where(and(eq(users.id, teacherId), eq(users.schoolId, tenant.id)))
    .limit(1)

  if (!teacher) {
    return { errors: { teacherId: 'Teacher not found in this school.' }, done: previous.done }
  }

  // If they're the only admin, prevent removal
  if (teacher.role === 'admin') {
    return { errors: { teacherId: 'Cannot remove the only admin from this school.' }, done: previous.done }
  }

  await db
    .update(users)
    .set({ isActive: false })
    .where(eq(users.id, teacherId))

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Teacher removed successfully.' }
}