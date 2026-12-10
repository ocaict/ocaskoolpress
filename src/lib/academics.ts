/**
 * Phase 1 — the school's structure.
 *
 * Everything here is scoped to a `Tenant`, never to an id read from a request.
 * Mutations that take a row id also filter by `schoolId`, so a crafted id from
 * another school matches no row instead of acting on it.
 *
 * Validation lives here rather than in the server actions: the same rules must
 * hold however the function is called, and keeping them out of the actions
 * keeps those readable.
 */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'

import { db } from '@/db'
import {
  academicTerms,
  classArms,
  classSubjects,
  classes,
  examComponents,
  gradingBands,
  schools,
  subjects,
  users,
} from '@/db/schema'
import { inSchool, ownedBySchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'

export type Result<T = void> = { ok: true; data: T } | { ok: false; errors: Record<string, string> }

const ok = <T>(data: T): Result<T> => ({ ok: true, data })
const bad = <T = void>(errors: Record<string, string>): Result<T> => ({ ok: false, errors })

/* ------------------------------------------------------------------ terms */

export type Term = typeof academicTerms.$inferSelect

export const TERM_NUMBERS = [1, 2, 3] as const

export function listTerms(tenant: Tenant): Promise<Term[]> {
  return db
    .select()
    .from(academicTerms)
    .where(inSchool(academicTerms, tenant))
    .orderBy(desc(academicTerms.session), asc(academicTerms.termNumber))
}

export function currentTerm(tenant: Tenant): Promise<Term | undefined> {
  return db
    .select()
    .from(academicTerms)
    .where(and(inSchool(academicTerms, tenant), eq(academicTerms.isCurrent, true)))
    .limit(1)
    .then((rows) => rows[0])
}

/** "2025/2026" — four digits, slash, four digits. */
const SESSION_PATTERN = /^\d{4}\s*\/\s*\d{4}$/

export async function createTerm(
  tenant: Tenant,
  input: { session: string; termNumber: number; startsOn: string; endsOn: string; makeCurrent: boolean }
): Promise<Result<{ id: string }>> {
  const errors: Record<string, string> = {}
  const session = input.session.replace(/\s+/g, '')

  if (!SESSION_PATTERN.test(session)) errors.session = 'Use the form 2025/2026.'
  if (!TERM_NUMBERS.includes(input.termNumber as 1 | 2 | 3))
    errors.termNumber = 'Choose term 1, 2 or 3.'

  if (!input.startsOn) errors.startsOn = 'Pick a start date.'
  if (!input.endsOn) errors.endsOn = 'Pick an end date.'
  if (input.startsOn && input.endsOn && input.endsOn <= input.startsOn)
    errors.endsOn = 'The term must end after it starts.'

  if (Object.keys(errors).length > 0) return bad(errors)

  const [existing] = await db
    .select({ id: academicTerms.id })
    .from(academicTerms)
    .where(
      and(
        inSchool(academicTerms, tenant),
        eq(academicTerms.session, session),
        eq(academicTerms.termNumber, input.termNumber)
      )
    )
    .limit(1)

  if (existing) return bad({ session: 'That term already exists for this session.' })

  const [row] = await db
    .insert(academicTerms)
    .values(
      ownedBySchool(tenant, {
        session,
        termNumber: input.termNumber,
        startsOn: input.startsOn,
        endsOn: input.endsOn,
        isCurrent: false,
      })
    )
    .returning({ id: academicTerms.id })

  // First term of a school's life is current by default: a school with no
  // current term cannot record anything later.
  if (input.makeCurrent) await setCurrentTerm(tenant, row.id)

  return ok({ id: row.id })
}

/** Exactly one current term per school, enforced by a partial unique index. */
export async function setCurrentTerm(tenant: Tenant, termId: string): Promise<Result> {
  const [term] = await db
    .select({ id: academicTerms.id })
    .from(academicTerms)
    .where(and(eq(academicTerms.id, termId), inSchool(academicTerms, tenant)))
    .limit(1)

  if (!term) return bad({ term: 'That term no longer exists.' })

  await db.transaction(async (tx) => {
    // Clear first: the index allows one current row, so setting before
    // clearing would collide on the very update that moves it.
    await tx
      .update(academicTerms)
      .set({ isCurrent: false })
      .where(and(inSchool(academicTerms, tenant), eq(academicTerms.isCurrent, true)))

    await tx
      .update(academicTerms)
      .set({ isCurrent: true })
      .where(and(eq(academicTerms.id, termId), inSchool(academicTerms, tenant)))
  })

  return ok(undefined)
}

export async function deleteTerm(tenant: Tenant, termId: string): Promise<Result> {
  await db
    .delete(academicTerms)
    .where(and(eq(academicTerms.id, termId), inSchool(academicTerms, tenant)))
  return ok(undefined)
}

/* ---------------------------------------------------------------- classes */

export type ClassRow = typeof classes.$inferSelect & {
  arms: (typeof classArms.$inferSelect & { teacherName: string | null })[]
}

export async function listClasses(tenant: Tenant): Promise<ClassRow[]> {
  const [classRows, armRows] = await Promise.all([
    db
      .select()
      .from(classes)
      .where(inSchool(classes, tenant))
      .orderBy(asc(classes.level), asc(classes.name)),
    db
      .select({
        id: classArms.id,
        schoolId: classArms.schoolId,
        classId: classArms.classId,
        name: classArms.name,
        capacity: classArms.capacity,
        classTeacherId: classArms.classTeacherId,
        createdAt: classArms.createdAt,
        teacherName: users.name,
      })
      .from(classArms)
      .leftJoin(users, eq(users.id, classArms.classTeacherId))
      .where(inSchool(classArms, tenant))
      .orderBy(asc(classArms.name)),
  ])

  return classRows.map((row) => ({
    ...row,
    arms: armRows.filter((arm) => arm.classId === row.id),
  }))
}

export async function createClass(
  tenant: Tenant,
  input: { name: string; level: number }
): Promise<Result<{ id: string }>> {
  const errors: Record<string, string> = {}
  const name = input.name.trim()

  if (name.length < 1 || name.length > 20) errors.name = 'Enter a class name, e.g. JSS1.'
  if (!Number.isInteger(input.level) || input.level < 1 || input.level > 30)
    errors.level = 'Order is a whole number from 1 upwards.'

  if (Object.keys(errors).length > 0) return bad(errors)

  const [existing] = await db
    .select({ id: classes.id })
    .from(classes)
    .where(and(inSchool(classes, tenant), eq(classes.name, name)))
    .limit(1)

  if (existing) return bad({ name: 'That class already exists.' })

  const [row] = await db
    .insert(classes)
    .values(ownedBySchool(tenant, { name, level: input.level }))
    .returning({ id: classes.id })

  return ok({ id: row.id })
}

export async function deleteClass(tenant: Tenant, classId: string): Promise<Result> {
  await db
    .delete(classes)
    .where(and(eq(classes.id, classId), inSchool(classes, tenant)))
  return ok(undefined)
}

/** Staff who can be given a class or a subject. */
export function listTeachingStaff(tenant: Tenant) {
  return db
    .select({ id: users.id, name: users.name, role: users.role })
    .from(users)
    .where(and(inSchool(users, tenant), inArray(users.role, ['admin', 'teacher'])))
    .orderBy(asc(users.name))
}

export async function createArm(
  tenant: Tenant,
  input: { classId: string; name: string; capacity: number; classTeacherId: string | null }
): Promise<Result> {
  const errors: Record<string, string> = {}
  const name = input.name.trim()

  const [parent] = await db
    .select({ id: classes.id })
    .from(classes)
    .where(and(eq(classes.id, input.classId), inSchool(classes, tenant)))
    .limit(1)

  if (!parent) return bad({ classId: 'That class no longer exists.' })
  if (name.length < 1 || name.length > 30) errors.name = 'Give the arm a name, e.g. A or Science.'
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 500)
    errors.capacity = 'Capacity is between 1 and 500.'

  const teacher = await verifiedTeacher(tenant, input.classTeacherId)
  if (teacher === 'invalid') errors.classTeacherId = 'Choose a teacher from this school.'

  if (Object.keys(errors).length > 0) return bad(errors)

  const [existing] = await db
    .select({ id: classArms.id })
    .from(classArms)
    .where(
      and(
        inSchool(classArms, tenant),
        eq(classArms.classId, input.classId),
        eq(classArms.name, name)
      )
    )
    .limit(1)

  if (existing) return bad({ name: 'That arm already exists in this class.' })

  await db.insert(classArms).values(
    ownedBySchool(tenant, {
      classId: input.classId,
      name,
      capacity: input.capacity,
      classTeacherId: input.classTeacherId || null,
    })
  )

  return ok(undefined)
}

export async function updateArm(
  tenant: Tenant,
  input: { armId: string; capacity: number; classTeacherId: string | null }
): Promise<Result> {
  const errors: Record<string, string> = {}

  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 500)
    errors.capacity = 'Capacity is between 1 and 500.'

  const teacher = await verifiedTeacher(tenant, input.classTeacherId)
  if (teacher === 'invalid') errors.classTeacherId = 'Choose a teacher from this school.'

  if (Object.keys(errors).length > 0) return bad(errors)

  await db
    .update(classArms)
    .set({ capacity: input.capacity, classTeacherId: input.classTeacherId || null })
    .where(and(eq(classArms.id, input.armId), inSchool(classArms, tenant)))

  return ok(undefined)
}

export async function deleteArm(tenant: Tenant, armId: string): Promise<Result> {
  await db
    .delete(classArms)
    .where(and(eq(classArms.id, armId), inSchool(classArms, tenant)))
  return ok(undefined)
}

/**
 * A teacher id from a form is a claim, not a fact: it must name a teacher in
 * *this* school. Returns the id, null for "nobody", or `'invalid'`.
 */
async function verifiedTeacher(
  tenant: Tenant,
  teacherId: string | null
): Promise<string | null | 'invalid'> {
  if (!teacherId) return null

  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, teacherId), inSchool(users, tenant)))
    .limit(1)

  return row ? row.id : 'invalid'
}

/* --------------------------------------------------------------- subjects */

export type Subject = typeof subjects.$inferSelect

export function listSubjects(tenant: Tenant): Promise<Subject[]> {
  return db
    .select()
    .from(subjects)
    .where(inSchool(subjects, tenant))
    .orderBy(asc(subjects.name))
}

export async function createSubject(
  tenant: Tenant,
  input: { name: string; code: string }
): Promise<Result> {
  const errors: Record<string, string> = {}
  const name = input.name.trim()
  const code = input.code.trim().toUpperCase()

  if (name.length < 2 || name.length > 60) errors.name = 'Enter a subject name.'
  if (code.length > 12) errors.code = 'Codes are short: MTH, ENG, BIO.'

  if (Object.keys(errors).length > 0) return bad(errors)

  const [existing] = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(and(inSchool(subjects, tenant), eq(subjects.name, name)))
    .limit(1)

  if (existing) return bad({ name: 'That subject already exists.' })

  await db.insert(subjects).values(ownedBySchool(tenant, { name, code: code || null }))
  return ok(undefined)
}

export async function deleteSubject(tenant: Tenant, subjectId: string): Promise<Result> {
  await db
    .delete(subjects)
    .where(and(eq(subjects.id, subjectId), inSchool(subjects, tenant)))
  return ok(undefined)
}

/* ---------------------------------------------------- subject assignments */

export type Assignment = {
  id: string
  armId: string
  className: string
  armName: string
  subjectName: string
  subjectCode: string | null
  teacherId: string | null
  teacherName: string | null
}

export function listAssignments(tenant: Tenant): Promise<Assignment[]> {
  return db
    .select({
      id: classSubjects.id,
      armId: classSubjects.armId,
      className: classes.name,
      armName: classArms.name,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      teacherId: classSubjects.teacherId,
      teacherName: users.name,
    })
    .from(classSubjects)
    .innerJoin(classArms, eq(classArms.id, classSubjects.armId))
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .leftJoin(users, eq(users.id, classSubjects.teacherId))
    .where(inSchool(classSubjects, tenant))
    .orderBy(asc(classes.level), asc(classArms.name), asc(subjects.name))
}

/**
 * Assign a teacher to a subject in one arm. Re-assigning the same pair updates
 * the teacher rather than failing on the unique index.
 */
export async function assignSubject(
  tenant: Tenant,
  input: { armId: string; subjectId: string; teacherId: string | null }
): Promise<Result> {
  const errors: Record<string, string> = {}

  const [arm] = await db
    .select({ id: classArms.id })
    .from(classArms)
    .where(and(eq(classArms.id, input.armId), inSchool(classArms, tenant)))
    .limit(1)
  if (!arm) errors.armId = 'Choose a class arm.'

  const [subject] = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(and(eq(subjects.id, input.subjectId), inSchool(subjects, tenant)))
    .limit(1)
  if (!subject) errors.subjectId = 'Choose a subject.'

  const teacher = await verifiedTeacher(tenant, input.teacherId)
  if (teacher === 'invalid') errors.teacherId = 'Choose a teacher from this school.'

  if (Object.keys(errors).length > 0) return bad(errors)

  await db
    .insert(classSubjects)
    .values(
      ownedBySchool(tenant, {
        armId: input.armId,
        subjectId: input.subjectId,
        teacherId: input.teacherId || null,
      })
    )
    .onConflictDoUpdate({
      target: [classSubjects.schoolId, classSubjects.armId, classSubjects.subjectId],
      set: { teacherId: input.teacherId || null },
    })

  return ok(undefined)
}

export async function deleteAssignment(tenant: Tenant, assignmentId: string): Promise<Result> {
  await db
    .delete(classSubjects)
    .where(and(eq(classSubjects.id, assignmentId), inSchool(classSubjects, tenant)))
  return ok(undefined)
}

/* ---------------------------------------------------------------- grading */

export type GradingScheme = {
  components: (typeof examComponents.$inferSelect)[]
  bands: (typeof gradingBands.$inferSelect)[]
  passMark: number
}

/** Nigerian default: A1 at 75 down to F9 below 40. */
export const DEFAULT_BANDS = [
  { label: 'A1', minScore: 75, maxScore: 100, remark: 'Excellent', points: 9 },
  { label: 'B2', minScore: 70, maxScore: 74, remark: 'Very good', points: 8 },
  { label: 'B3', minScore: 65, maxScore: 69, remark: 'Good', points: 7 },
  { label: 'C4', minScore: 60, maxScore: 64, remark: 'Credit', points: 6 },
  { label: 'C5', minScore: 55, maxScore: 59, remark: 'Credit', points: 5 },
  { label: 'C6', minScore: 50, maxScore: 54, remark: 'Credit', points: 4 },
  { label: 'D7', minScore: 45, maxScore: 49, remark: 'Pass', points: 3 },
  { label: 'E8', minScore: 40, maxScore: 44, remark: 'Pass', points: 2 },
  { label: 'F9', minScore: 0, maxScore: 39, remark: 'Fail', points: 1 },
]

export const DEFAULT_COMPONENTS = [
  { name: 'CA1', weight: 20 },
  { name: 'CA2', weight: 20 },
  { name: 'Exam', weight: 60 },
]

export const DEFAULT_PASS_MARK = 40

/**
 * Give a brand-new school the Nigerian defaults the first time it opens grading.
 *
 * Deliberately lazy rather than part of signup: schools created before this
 * phase would otherwise have empty grading, and signup should not grow a
 * database write per table as phases are added.
 */
export async function ensureGradingDefaults(tenant: Tenant): Promise<void> {
  const [components, bands] = await Promise.all([
    db
      .select({ id: examComponents.id })
      .from(examComponents)
      .where(inSchool(examComponents, tenant))
      .limit(1),
    db.select({ id: gradingBands.id }).from(gradingBands).where(inSchool(gradingBands, tenant)).limit(1),
  ])

  // A drizzle `select` returns an array, and an empty array is truthy — the
  // check is on length, not on the result being undefined.
  if (components.length === 0) {
    await db
      .insert(examComponents)
      .values(
        DEFAULT_COMPONENTS.map((component, index) =>
          ownedBySchool(tenant, { ...component, position: index })
        )
      )
      .onConflictDoNothing()
  }

  if (bands.length === 0) {
    await db
      .insert(gradingBands)
      .values(DEFAULT_BANDS.map((band) => ownedBySchool(tenant, band)))
      .onConflictDoNothing()
  }
}

export async function getGradingScheme(tenant: Tenant): Promise<GradingScheme> {
  const [components, bands] = await Promise.all([
    db
      .select()
      .from(examComponents)
      .where(inSchool(examComponents, tenant))
      .orderBy(asc(examComponents.position), asc(examComponents.name)),
    db
      .select()
      .from(gradingBands)
      .where(inSchool(gradingBands, tenant))
      .orderBy(desc(gradingBands.minScore)),
  ])

  const passMark = (tenant.settings as { passMark?: unknown }).passMark

  return {
    components,
    bands,
    passMark: typeof passMark === 'number' ? passMark : DEFAULT_PASS_MARK,
  }
}

export async function saveGrading(
  tenant: Tenant,
  input: {
    components: { name: string; weight: number }[]
    bands: { label: string; minScore: number; maxScore: number; remark: string }[]
    passMark: number
  }
): Promise<Result> {
  const errors: Record<string, string> = {}
  const components = input.components
    .map((component) => ({ name: component.name.trim(), weight: component.weight }))
    .filter((component) => component.name.length > 0)

  if (components.length === 0) errors.components = 'Keep at least one component.'
  if (components.length > 6) errors.components = 'Six components is the limit.'

  const names = new Set<string>()
  for (const component of components) {
    if (!Number.isInteger(component.weight) || component.weight < 1 || component.weight > 100)
      errors.components = 'Every component needs a whole weight between 1 and 100.'
    if (names.has(component.name.toLowerCase()))
      errors.components = 'Each component needs its own name.'
    names.add(component.name.toLowerCase())
  }

  const total = components.reduce((sum, component) => sum + component.weight, 0)
  if (components.length > 0 && total !== 100)
    errors.components = `Weights must add up to 100. Yours add up to ${total}.`

  const bands = input.bands.filter((band) => band.label.trim().length > 0)
  if (bands.length === 0) errors.bands = 'Keep at least one grade band.'

  const labels = new Set<string>()
  const sorted = [...bands].sort((a, b) => b.minScore - a.minScore)
  for (const band of bands) {
    if (!Number.isInteger(band.minScore) || !Number.isInteger(band.maxScore))
      errors.bands = 'Grade ranges use whole numbers.'
    if (band.minScore < 0 || band.maxScore > 100 || band.minScore > band.maxScore)
      errors.bands = `The range for ${band.label} is not valid.`
    if (labels.has(band.label.trim().toUpperCase()))
      errors.bands = 'Each grade needs its own label.'
    labels.add(band.label.trim().toUpperCase())
  }

  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].maxScore >= sorted[index - 1].minScore) {
      errors.bands = `Grades overlap near ${sorted[index].label} and ${sorted[index - 1].label}.`
      break
    }
  }

  if (!Number.isInteger(input.passMark) || input.passMark < 0 || input.passMark > 100)
    errors.passMark = 'Pass mark is a whole number from 0 to 100.'

  if (Object.keys(errors).length > 0) return bad(errors)

  await db.transaction(async (tx) => {
    await tx.delete(examComponents).where(inSchool(examComponents, tenant))
    await tx
      .insert(examComponents)
      .values(
        components.map((component, index) =>
          ownedBySchool(tenant, {
            name: component.name,
            weight: component.weight,
            position: index,
          })
        )
      )

    await tx.delete(gradingBands).where(inSchool(gradingBands, tenant))
    await tx
      .insert(gradingBands)
      .values(
        bands.map((band) =>
          ownedBySchool(tenant, {
            label: band.label.trim().toUpperCase(),
            minScore: band.minScore,
            maxScore: band.maxScore,
            remark: band.remark.trim() || null,
            points: null,
          })
        )
      )

    await tx
      .update(schools)
      .set({
        settings: sql`${schools.settings} || ${JSON.stringify({ passMark: input.passMark })}::jsonb`,
        updatedAt: new Date(),
      })
      .where(eq(schools.id, tenant.id))
  })

  return ok(undefined)
}

/** Used by the setup overview, to show what is still missing. */
export async function setupCounts(
  tenant: Tenant
): Promise<{ terms: number; classes: number; arms: number; subjects: number; assignments: number }> {
  const [termRows, classRows, armRows, subjectRows, assignmentRows] = await Promise.all([
    db.select({ id: academicTerms.id }).from(academicTerms).where(inSchool(academicTerms, tenant)),
    db.select({ id: classes.id }).from(classes).where(inSchool(classes, tenant)),
    db.select({ id: classArms.id }).from(classArms).where(inSchool(classArms, tenant)),
    db.select({ id: subjects.id }).from(subjects).where(inSchool(subjects, tenant)),
    db
      .select({ id: classSubjects.id })
      .from(classSubjects)
      .where(inSchool(classSubjects, tenant)),
  ])

  return {
    terms: termRows.length,
    classes: classRows.length,
    arms: armRows.length,
    subjects: subjectRows.length,
    assignments: assignmentRows.length,
  }
}


/* ---------------------------------------------------------------- students */

export type StudentRow = typeof users.$inferSelect

export function listStudents(tenant: Tenant) {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      classArmId: users.classArmId,
      classArmName: classArms.name,
      className: classes.name,
      guardianPhone: users.guardianPhone,
      admissionNumber: users.admissionNumber,
      dateOfBirth: users.dateOfBirth,
      gender: users.gender,
      studentStatus: users.studentStatus,
      admissionDate: users.admissionDate,
    })
    .from(users)
    .leftJoin(classArms, eq(classArms.id, users.classArmId))
    .leftJoin(classes, eq(classes.id, classArms.classId))
    .where(and(inSchool(users, tenant), eq(users.role, 'student')))
    .orderBy(asc(users.name))
}
