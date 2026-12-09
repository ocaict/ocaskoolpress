'use server'

import { db } from '@/db'
import { classArms, users } from '@/db/schema'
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
  const classArmId = read(formData, 'classArmId')
  const guardianPhone = read(formData, 'guardianPhone').trim()

  const errors: Record<string, string> = {}

  if (!name) {
    errors.name = 'Student name is required.'
  }
  if (!email) {
    errors.email = 'Student email is required.'
  }
  if (!classArmId) {
    errors.classArmId = 'Select a class arm.'
  }
  if (guardianPhone && guardianPhone.length < 7) {
    errors.guardianPhone = 'Enter a full phone number, or leave it blank.'
  }

  if (Object.keys(errors).length > 0) {
    return { errors, done: previous.done }
  }

  const arm = await findArm(tenant.id, classArmId)
  if (!arm) {
    return { errors: { classArmId: 'That class arm does not exist for this school.' }, done: previous.done }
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
    classArmId,
    guardianPhone: guardianPhone || null,
  })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Student added successfully.' }
}

/** Move a student into a class arm, so fee structures can bill them. */
export async function setStudentClassAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const studentId = read(formData, 'studentId')
  const classArmId = read(formData, 'classArmId')
  const guardianPhone = read(formData, 'guardianPhone').trim()

  const errors: Record<string, string> = {}
  if (!studentId) errors.studentId = 'Select a student.'
  if (!classArmId) errors.classArmId = 'Select a class arm.'
  if (guardianPhone && guardianPhone.length < 7) {
    errors.guardianPhone = 'Enter a full phone number, or leave it blank.'
  }
  if (Object.keys(errors).length > 0) return { errors, done: previous.done }

  const [student] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.id, studentId), eq(users.schoolId, tenant.id), eq(users.role, 'student')))
    .limit(1)

  if (!student) {
    return { errors: { studentId: 'That student does not exist for this school.' }, done: previous.done }
  }

  const arm = await findArm(tenant.id, classArmId)
  if (!arm) {
    return { errors: { classArmId: 'That class arm does not exist for this school.' }, done: previous.done }
  }

  await db
    .update(users)
    .set({ classArmId, guardianPhone: guardianPhone || null, updatedAt: new Date() })
    .where(and(eq(users.id, studentId), eq(users.schoolId, tenant.id)))

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    successMessage: `${student.name} moved to ${arm}.`,
  }
}

/** A class arm belonging to this school, as a display label, or null. */
async function findArm(schoolId: string, classArmId: string): Promise<string | null> {
  const [arm] = await db
    .select({ name: classArms.name })
    .from(classArms)
    .where(and(eq(classArms.id, classArmId), eq(classArms.schoolId, schoolId)))
    .limit(1)
  return arm?.name ?? null
}