/**
 * Phase 3 — linking parents to the children they may see.
 *
 * The explicit `student_guardians` row is the source of truth. For existing
 * data (and for an admin who adds a student with a guardian phone before the
 * parent account exists) the phone number is used once to create the link.
 * After that, reads never match on phone; they join the table. That keeps a
 * typo from exposing another family's fees.
 */
import { and, eq, inArray } from 'drizzle-orm'

import { db } from '@/db'
import { studentGuardians, users } from '@/db/schema'
import type { Tenant } from '@/lib/tenant'
import { normalizePhone } from '@/lib/phone'

type LinkInput = {
  relationship?: string
  isPrimary?: boolean
}

/** Point every student whose guardian phone matches this parent at the parent. */
export async function linkGuardianByPhone(
  tenant: Tenant,
  guardianId: string,
  phone: string | null | undefined,
  input: LinkInput = {}
): Promise<number> {
  const wanted = normalizePhone(phone)
  if (!wanted) return 0

  const students = await db
    .select({ id: users.id, guardianPhone: users.guardianPhone })
    .from(users)
    .where(and(eq(users.schoolId, tenant.id), eq(users.role, 'student')))

  const matches = students.filter(
    (student) => normalizePhone(student.guardianPhone) === wanted
  )
  if (matches.length === 0) return 0

  await db
    .insert(studentGuardians)
    .values(
      matches.map((student) => ({
        schoolId: tenant.id,
        studentId: student.id,
        guardianId,
        relationship: input.relationship ?? 'guardian',
        isPrimary: input.isPrimary ?? false,
      }))
    )
    .onConflictDoNothing()

  return matches.length
}

/** Point a student at every existing parent whose phone matches. */
export async function linkStudentByGuardianPhone(
  tenant: Tenant,
  studentId: string,
  phone: string | null | undefined,
  input: LinkInput = {}
): Promise<number> {
  const wanted = normalizePhone(phone)
  if (!wanted) return 0

  const parents = await db
    .select({ id: users.id, phone: users.phone })
    .from(users)
    .where(and(eq(users.schoolId, tenant.id), eq(users.role, 'parent')))

  const matches = parents.filter((parent) => normalizePhone(parent.phone) === wanted)
  if (matches.length === 0) return 0

  await db
    .insert(studentGuardians)
    .values(
      matches.map((parent) => ({
        schoolId: tenant.id,
        studentId,
        guardianId: parent.id,
        relationship: input.relationship ?? 'guardian',
        isPrimary: input.isPrimary ?? false,
      }))
    )
    .onConflictDoNothing()

  return matches.length
}

/**
 * Backfill from the guardian's own phone. Used when a parent first opens the
 * portal, so schools that already have `guardianPhone` data work immediately.
 */
export async function ensureGuardianLinks(tenant: Tenant, guardianId: string): Promise<void> {
  const [guardian] = await db
    .select({ id: users.id, phone: users.phone, role: users.role })
    .from(users)
    .where(
      and(
        eq(users.id, guardianId),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'parent')
      )
    )
    .limit(1)

  if (!guardian) return
  await linkGuardianByPhone(tenant, guardian.id, guardian.phone)
}

/** Student ids this parent may see. */
export async function linkedStudentIds(tenant: Tenant, guardianId: string): Promise<string[]> {
  const rows = await db
    .select({ studentId: studentGuardians.studentId })
    .from(studentGuardians)
    .where(
      and(
        eq(studentGuardians.schoolId, tenant.id),
        eq(studentGuardians.guardianId, guardianId)
      )
    )
  return rows.map((row) => row.studentId)
}

export async function isGuardianOfStudent(
  tenant: Tenant,
  guardianId: string,
  studentId: string
): Promise<boolean> {
  const [link] = await db
    .select({ id: studentGuardians.id })
    .from(studentGuardians)
    .where(
      and(
        eq(studentGuardians.schoolId, tenant.id),
        eq(studentGuardians.guardianId, guardianId),
        eq(studentGuardians.studentId, studentId)
      )
    )
    .limit(1)
  return Boolean(link)
}

/** The linked students, in the order a parent expects to read them. */
export async function listGuardianStudents(tenant: Tenant, guardianId: string) {
  const ids = await linkedStudentIds(tenant, guardianId)
  if (ids.length === 0) return []

  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      classArmId: users.classArmId,
    })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student'),
        inArray(users.id, ids)
      )
    )
    .orderBy(users.name)
}
