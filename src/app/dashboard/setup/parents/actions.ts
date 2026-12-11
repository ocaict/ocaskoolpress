'use server'

import { db } from '@/db'
import { guardianPreferences, studentGuardians, users } from '@/db/schema'
import { eq, and, asc } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import { inSchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'
import { isValidNigerianPhone, normalizePhone } from '@/lib/phone'
import { linkGuardianByPhone } from '@/lib/guardians'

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
  const phone = normalizePhone(read(formData, 'phone'))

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

  if (phone && !isValidNigerianPhone(phone)) {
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

  const parentId = crypto.randomUUID()
  await db.insert(users).values({
    id: parentId,
    name,
    email,
    phone,
    schoolId: tenant.id,
    role: 'parent' as const,
    isActive: true,
  })

  // Match existing students whose guardian phone is the same number.
  await linkGuardianByPhone(tenant, parentId, phone)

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

/** Students available to link, for the admin's parent form. */
export async function listStudentsForParents(tenant: Tenant) {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(inSchool(users, tenant), eq(users.role, 'student')))
    .orderBy(asc(users.name))
}

/** The parent → child links an admin can review. */
export async function listParentLinks(tenant: Tenant) {
  return db
    .select({
      parentId: studentGuardians.guardianId,
      studentId: studentGuardians.studentId,
      studentName: users.name,
      relationship: studentGuardians.relationship,
      isPrimary: studentGuardians.isPrimary,
    })
    .from(studentGuardians)
    .innerJoin(users, eq(users.id, studentGuardians.studentId))
    .where(
      and(
        eq(studentGuardians.schoolId, tenant.id),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student')
      )
    )
    .orderBy(asc(users.name))
}

/** Explicitly link one parent to one student. */
export async function linkParentToStudentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const parentId = read(formData, 'parentId')
  const studentId = read(formData, 'studentId')
  const relationship = read(formData, 'relationship').trim() || 'guardian'

  const errors: Record<string, string> = {}
  if (!parentId) errors.parentId = 'Select a parent.'
  if (!studentId) errors.studentId = 'Select a student.'
  if (Object.keys(errors).length > 0) return { errors, done: previous.done }

  const [parent] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, parentId),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'parent')
      )
    )
    .limit(1)

  const [student] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, studentId),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student')
      )
    )
    .limit(1)

  if (!parent) return { errors: { parentId: 'That parent is not in this school.' }, done: previous.done }
  if (!student) return { errors: { studentId: 'That student is not in this school.' }, done: previous.done }

  await db
    .insert(studentGuardians)
    .values({
      schoolId: tenant.id,
      studentId,
      guardianId: parentId,
      relationship,
    })
    .onConflictDoUpdate({
      target: [
        studentGuardians.schoolId,
        studentGuardians.studentId,
        studentGuardians.guardianId,
      ],
      set: { relationship },
    })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Parent linked to student.' }
}

/** Save a guardian's notification channel preference + WhatsApp opt-in. */
export async function saveGuardianPreferenceAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const guardianId = read(formData, 'guardianId')
  const channel = read(formData, 'channel')
  const whatsappOptIn = read(formData, 'whatsappOptIn') === 'true'
  const phone = normalizePhone(read(formData, 'phone'))

  const errors: Record<string, string> = {}
  if (!guardianId) errors.guardianId = 'Guardian is required.'
  if (!channel) errors.channel = 'Channel is required.'
  if (!['email', 'whatsapp', 'both', 'off'].includes(channel)) {
    errors.channel = 'Choose email, WhatsApp, both or off.'
  }
  if (whatsappOptIn && phone && !isValidNigerianPhone(phone)) {
    errors.phone = 'Enter a valid Nigerian phone number.'
  }
  if (Object.keys(errors).length > 0) return { errors, done: previous.done }

  const [guardian] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, guardianId),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'parent')
      )
    )
    .limit(1)

  if (!guardian) {
    return { errors: { guardianId: 'That guardian is not in this school.' }, done: previous.done }
  }

  await db
    .insert(guardianPreferences)
    .values({
      schoolId: tenant.id,
      guardianId,
      channel,
      whatsappOptIn,
      whatsappOptInAt: whatsappOptIn ? new Date() : null,
      phone: phone ?? null,
    })
    .onConflictDoUpdate({
      target: [guardianPreferences.schoolId, guardianPreferences.guardianId],
      set: { channel, whatsappOptIn, whatsappOptInAt: whatsappOptIn ? new Date() : null, phone: phone ?? null },
    })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Preference saved.' }
}