'use server'

import { db } from '@/db'
import { exams, examSubjects, results, markChangeLog, users, classArms, academicTerms, subjects, examComponents, classes, classSubjects } from '@/db/schema'
import { and, eq, sql, desc, asc } from 'drizzle-orm'
import { requireUserTenant } from '@/lib/tenant'
import { ownedBySchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'
import { getGradingScheme } from '@/lib/academics'
import type { SetupState } from '@/app/dashboard/setup/setup-state'

/* ------------------------ Create Exam ------------------------ */

/** An exam belongs to a term and a class arm. Teachers see only their own. */
export async function createExamAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireUserTenant()

  const name = formData.get('name') as string
  const termId = formData.get('termId') as string
  const armId = formData.get('armId') as string
  const description = formData.get('description') as string | null
  const startsOn = (formData.get('startsOn') as string | null) || null
  const endsOn = (formData.get('endsOn') as string | null) || null

  const errors: Record<string, string> = {}

  if (!name || name.trim().length === 0) errors.name = 'Exam name is required.'
  if (!termId) errors.termId = 'Select a term.'
  if (!armId) errors.armId = 'Select a class arm.'

  // Verify term belongs to this school
  const [term] = await db
    .select({ id: academicTerms.id })
    .from(academicTerms)
    .where(and(eq(academicTerms.id, termId), eq(academicTerms.schoolId, tenant.id)))
    .limit(1)
  if (!term) errors.termId = 'Invalid term for this school.'

  // Verify arm belongs to this school
  const [arm] = await db
    .select({ id: classArms.id })
    .from(classArms)
    .where(and(eq(classArms.id, armId), eq(classArms.schoolId, tenant.id)))
    .limit(1)
  if (!arm) errors.armId = 'Invalid class arm for this school.'

  // Check for duplicate exam name within this school+arm+term
  const [existing] = await db
    .select({ id: exams.id })
    .from(exams)
    .where(and(
      eq(exams.schoolId, tenant.id),
      eq(exams.termId, termId),
      eq(exams.armId, armId),
      eq(exams.name, name)
    ))
    .limit(1)

  if (existing) {
    return { errors: { ...errors }, ok: false, done: previous.done, message: 'An exam with this name already exists for this term and class.' }
  }

  const [row] = await db
    .insert(exams)
    .values(ownedBySchool(tenant, {
      termId,
      armId,
      name,
      description: description || null,
      startsOn,
      endsOn,
      isPublished: false,
    }))
    .returning({ id: exams.id })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Exam added successfully.', ...row }
}

/* ------------------------ List Exams For Teacher ------------------------ */

export async function listExamsForTeacherFn(tenant: Tenant, armId?: string) {
  const where = armId
    ? and(eq(exams.armId, armId), eq(exams.schoolId, tenant.id))
    : eq(exams.schoolId, tenant.id)

  return db
    .select({
      id: exams.id,
      name: exams.name,
      description: exams.description,
      startsOn: exams.startsOn,
      endsOn: exams.endsOn,
      isPublished: exams.isPublished,
      term: academicTerms.session,
      arm: classArms.name,
      classLevel: classes.level,
    })
    .from(exams)
    .leftJoin(academicTerms, eq(academicTerms.id, exams.termId))
    .leftJoin(classArms, eq(classArms.id, exams.armId))
    .leftJoin(classes, eq(classes.id, classArms.classId))
    .where(where)
    .orderBy(desc(exams.createdAt))
}

/* ------------------------ Create Exam Subject ------------------------ */

/** Add a subject+components to an exam.  classSubject ties the subject to the arm. */
export async function createExamSubjectAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireUserTenant()

  const examId = formData.get('examId') as string
  const subjectId = formData.get('subjectId') as string
  const classSubjectId = formData.get('classSubjectId') as string | null
  const componentIdsStr = formData.get('componentIds') as string | null

  const errors: Record<string, string> = {}

  if (!examId) errors.examId = 'Select an exam.'
  if (!subjectId) errors.subjectId = 'Select a subject.'

  // Verify exam belongs to this school
  const [exam] = await db
    .select({ id: exams.id })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))
    .limit(1)
  if (!exam) errors.examId = 'Invalid exam.'

  // Verify subject belongs to this school
  const [subject] = await db
    .select({ id: subjects.id })
    .from(subjects)
    .where(and(eq(subjects.id, subjectId), eq(subjects.schoolId, tenant.id)))
    .limit(1)
  if (!subject) errors.subjectId = 'Invalid subject.'

  if (classSubjectId) {
    // Verify classSubject belongs to this school's arm
    const [cs] = await db
      .select({ id: classSubjects.id })
      .from(classSubjects)
      .where(and(eq(classSubjects.id, classSubjectId), eq(classSubjects.schoolId, tenant.id)))
      .limit(1)
    if (!cs) errors.classSubjectId = 'Invalid class subject.'
  }

  // Parse component IDs
  let componentIds: string[] = []
  if (componentIdsStr) {
    try {
      componentIds = JSON.parse(componentIdsStr as string)
      if (!Array.isArray(componentIds)) {
        errors.componentIds = 'Component IDs must be a JSON array.'
        componentIds = []
      }
    } catch {
      errors.componentIds = 'Invalid JSON for component IDs.'
      componentIds = []
    }
  }

  if (Object.keys(errors).length > 0) {
    return { errors: { ...errors }, ok: false, done: previous.done }
  }

  // Check for duplicate exam subject
  const [existing] = await db
    .select({ id: examSubjects.id })
    .from(examSubjects)
    .where(and(
      eq(examSubjects.examId, examId),
      eq(examSubjects.subjectId, subjectId),
      eq(examSubjects.schoolId, tenant.id)
    ))
    .limit(1)

  if (existing) {
    return { errors: { ...errors }, ok: false, done: previous.done, message: 'This subject is already added to the exam.' }
  }

  const [row] = await db
    .insert(examSubjects)
    .values(ownedBySchool(tenant, {
      examId,
      subjectId,
      classSubjectId: classSubjectId || null,
      componentIds: componentIds.length > 0 ? componentIds : [],
      maxScore: 100,
    }))
    .returning({ id: examSubjects.id })

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Exam subject added successfully.', ...row }
}

/* ------------------------ List Exam Subjects ------------------------ */

export async function listExamSubjectsFn(examId: string, tenant: Tenant) {
  return db
    .select({
      id: examSubjects.id,
      subject: subjects.name,
      componentIds: examSubjects.componentIds,
      maxScore: examSubjects.maxScore,
    })
    .from(examSubjects)
    .innerJoin(subjects, eq(examSubjects.subjectId, subjects.id))
    .where(and(eq(examSubjects.examId, examId), eq(examSubjects.schoolId, tenant.id)))
    .orderBy(asc(subjects.name))
}

/* ------------------------ Enter Mark ------------------------ */

/** Enter a single mark for a student in an exam subject + component. */
export async function enterMarkAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireUserTenant()

const examSubjectId = formData.get('examSubjectId') as string
  const studentId = formData.get('studentId') as string
  const componentId = formData.get('componentId') as string
  const scoreStr = formData.get('score') as string

  const errors: Record<string, string> = {}

  if (!examSubjectId) errors.examSubjectId = 'Select an exam subject.'
  if (!studentId) errors.studentId = 'Select a student.'
  if (!componentId) errors.componentId = 'Select a component.'

  // Verify exam subject belongs to this school, and read its cap
  const [examSub] = await db
    .select({ id: examSubjects.id, maxScore: examSubjects.maxScore })
    .from(examSubjects)
    .where(and(eq(examSubjects.id, examSubjectId), eq(examSubjects.schoolId, tenant.id)))
    .limit(1)
  if (!examSub) errors.examSubjectId = 'Invalid exam subject.'

  // Verify student belongs to this school
  const [student] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.id, studentId), eq(users.schoolId, tenant.id), eq(users.role, 'student')))
    .limit(1)
  if (!student) errors.studentId = 'Invalid student.'

  // Verify component belongs to this school
  const [component] = await db
    .select({ id: examComponents.id, name: examComponents.name, weight: examComponents.weight })
    .from(examComponents)
    .where(and(eq(examComponents.id, componentId), eq(examComponents.schoolId, tenant.id)))
    .limit(1)
  if (!component) errors.componentId = 'Invalid component.'

  // Hard cap: a component is scored out of its own weight, never the exam total.
  const cap = component?.weight ?? examSub?.maxScore ?? 100

  // Whole numbers only: no decimals, no letters, no blanks.
  let score = 0
  if (!scoreStr || !/^\d+$/.test(scoreStr.trim())) {
    errors.score = 'Enter a whole number.'
  } else {
    score = Number.parseInt(scoreStr.trim(), 10)
    if (score < 0 || score > cap) {
      errors.score = `Score must be between 0 and ${cap}.`
      score = 0
    }
  }

  if (Object.keys(errors).length > 0) {
    return { errors: { ...errors }, ok: false, done: previous.done }
  }

  // Check if a result already exists for this (examSubject, student, component)
  const [existing] = await db
    .select({ id: results.id, score: results.score, isExempt: results.isExempt })
    .from(results)
    .where(and(
      eq(results.examSubjectId, examSubjectId),
      eq(results.studentId, studentId),
      eq(results.componentId, componentId)
    ))
    .limit(1)

  if (existing) {
    // Update existing mark
    const [updated] = await db
      .update(results)
      .set({
        score,
        enteredAt: new Date(),
        updatedAt: new Date(),
        enteredBy: tenant.id,
        isExempt: formData.get('isExempt') === 'on',
      })
      .where(eq(results.id, existing.id))
      .returning({ id: results.id, score: results.score, isExempt: results.isExempt })

    // Write to audit log
    await db.insert(markChangeLog).values(ownedBySchool(tenant, {
      resultId: updated.id,
      actorId: tenant.id,
      oldScore: existing.score,
      newScore: updated.score,
      reason: 'Mark entered via UI',
    }))

    return { errors: {}, ok: true, done: previous.done + 1, message: 'Mark updated successfully.', ...updated }
  } else {
    // Create new result
    const [created] = await db
      .insert(results)
      .values(ownedBySchool(tenant, {
        examSubjectId,
        studentId,
        componentId,
        score,
        isExempt: formData.get('isExempt') === 'on',
        enteredBy: tenant.id,
        enteredAt: new Date(),
      }))
      .returning({ id: results.id, score: results.score, isExempt: results.isExempt })

    // Write to audit log
    await db.insert(markChangeLog).values(ownedBySchool(tenant, {
      resultId: created.id,
      actorId: tenant.id,
      oldScore: null,
      newScore: created.score,
      reason: 'Mark entered via UI',
    }))

    return { errors: {}, ok: true, done: previous.done + 1, message: 'Mark entered successfully.', ...created }
  }
}

/* ------------------------ Mark entry grid ------------------------ */

export type MarkCell = { score: number | null; isExempt: boolean }

export type MarkGridData = {
  examSubjectId: string
  subjectName: string
  maxScore: number
  components: { id: string; name: string; weight: number }[]
  students: { id: string; name: string }[]
  /** `marks[studentId][componentId]` */
  marks: Record<string, Record<string, MarkCell>>
}

/** One exam, its arm, its term and the subjects already added to it. */
export async function getExamDetailFn(examId: string, tenant: Tenant) {
  const [exam] = await db
    .select({
      id: exams.id,
      name: exams.name,
      description: exams.description,
      startsOn: exams.startsOn,
      endsOn: exams.endsOn,
      isPublished: exams.isPublished,
      armId: exams.armId,
      armName: classArms.name,
      className: classes.name,
      classLevel: classes.level,
      session: academicTerms.session,
      termNumber: academicTerms.termNumber,
    })
    .from(exams)
    .innerJoin(classArms, eq(classArms.id, exams.armId))
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .innerJoin(academicTerms, eq(academicTerms.id, exams.termId))
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))
    .limit(1)

  return exam ?? null
}

/** Everything the grid needs for one subject: students, components, existing marks. */
export async function getMarkGridFn(
  examSubjectId: string,
  tenant: Tenant
): Promise<MarkGridData | null> {
  const [examSub] = await db
    .select({
      id: examSubjects.id,
      examId: examSubjects.examId,
      componentIds: examSubjects.componentIds,
      maxScore: examSubjects.maxScore,
      subjectName: subjects.name,
    })
    .from(examSubjects)
    .innerJoin(subjects, eq(subjects.id, examSubjects.subjectId))
    .where(and(eq(examSubjects.id, examSubjectId), eq(examSubjects.schoolId, tenant.id)))
    .limit(1)

  if (!examSub) return null

  // Components come from the subject's own list, falling back to the school's
  // whole scheme when a subject was added without picking any.
  const scheme = await getGradingScheme(tenant)
  const wanted = examSub.componentIds.length > 0 ? examSub.componentIds : scheme.components.map((c) => c.id)
  const components = scheme.components
    .filter((component) => wanted.includes(component.id))
    .map((component) => ({ id: component.id, name: component.name, weight: component.weight }))

  const [studentRows, markRows] = await Promise.all([
    db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(and(eq(users.schoolId, tenant.id), eq(users.role, 'student')))
      .orderBy(asc(users.name)),
    db
      .select({
        studentId: results.studentId,
        componentId: results.componentId,
        score: results.score,
        isExempt: results.isExempt,
      })
      .from(results)
      .where(and(eq(results.examSubjectId, examSubjectId), eq(results.schoolId, tenant.id))),
  ])

  const marks: Record<string, Record<string, MarkCell>> = {}
  for (const mark of markRows) {
    marks[mark.studentId] ??= {}
    marks[mark.studentId][mark.componentId] = { score: mark.score, isExempt: mark.isExempt }
  }

  return {
    examSubjectId: examSub.id,
    subjectName: examSub.subjectName,
    maxScore: examSub.maxScore,
    components,
    students: studentRows,
    marks,
  }
}

/**
 * Save one cell of the grid.
 *
 * `score === null` means "no exam" (exempt): the row keeps existing so the
 * teacher's intent survives a reload, but nothing counts towards totals.
 * Called straight from the client grid, so it returns a plain result rather
 * than a `SetupState`.
 */
export async function saveMarkCellAction(input: {
  examSubjectId: string
  studentId: string
  componentId: string
  score: number | null
  isExempt?: boolean
}): Promise<{ ok: boolean; message?: string }> {
  const { tenant } = await requireUserTenant()

  const [examSub] = await db
    .select({ id: examSubjects.id, maxScore: examSubjects.maxScore })
    .from(examSubjects)
    .where(and(eq(examSubjects.id, input.examSubjectId), eq(examSubjects.schoolId, tenant.id)))
    .limit(1)
  if (!examSub) return { ok: false, message: 'That subject is not part of this exam.' }

  const [student] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, input.studentId), eq(users.schoolId, tenant.id), eq(users.role, 'student')))
    .limit(1)
  if (!student) return { ok: false, message: 'That student is not in this school.' }

  const [component] = await db
    .select({ id: examComponents.id, weight: examComponents.weight })
    .from(examComponents)
    .where(and(eq(examComponents.id, input.componentId), eq(examComponents.schoolId, tenant.id)))
    .limit(1)
  if (!component) return { ok: false, message: 'That component is not in this school.' }

  const cap = component.weight
  // A null score and the exempt flag both mean "no exam"; either one is enough.
  const isExempt = input.isExempt === true || input.score === null
  const typed = input.score

  if (!isExempt) {
    if (typed === null || !Number.isInteger(typed) || typed < 0 || typed > cap) {
      return { ok: false, message: `Score must be between 0 and ${cap}.` }
    }
  }

  const score = isExempt ? null : typed

  const [existing] = await db
    .select({ id: results.id, score: results.score, isExempt: results.isExempt })
    .from(results)
    .where(and(
      eq(results.examSubjectId, input.examSubjectId),
      eq(results.studentId, input.studentId),
      eq(results.componentId, input.componentId)
    ))
    .limit(1)

  // Nothing to do when the cell already holds what was typed: keeps the audit
  // log free of no-op rows when a teacher tabs across a filled sheet.
  if (existing && existing.score === score && existing.isExempt === isExempt) {
    return { ok: true }
  }

  if (existing) {
    await db
      .update(results)
      .set({ score, isExempt, enteredAt: new Date(), updatedAt: new Date(), enteredBy: tenant.id })
      .where(eq(results.id, existing.id))

    await db.insert(markChangeLog).values(ownedBySchool(tenant, {
      resultId: existing.id,
      actorId: tenant.id,
      oldScore: existing.score,
      newScore: score,
      reason: isExempt ? 'Marked as no exam' : 'Mark edited',
    }))

    return { ok: true }
  }

  const [created] = await db
    .insert(results)
    .values(ownedBySchool(tenant, {
      examSubjectId: input.examSubjectId,
      studentId: input.studentId,
      componentId: input.componentId,
      score,
      isExempt,
      enteredBy: tenant.id,
      enteredAt: new Date(),
    }))
    .returning({ id: results.id })

  await db.insert(markChangeLog).values(ownedBySchool(tenant, {
    resultId: created.id,
    actorId: tenant.id,
    oldScore: null,
    newScore: score,
    reason: isExempt ? 'Marked as no exam' : 'Mark entered',
  }))

  return { ok: true }
}

/** Bulk fill: the same score for every student in a column. */
export async function bulkFillColumnAction(input: {
  examSubjectId: string
  componentId: string
  studentIds: string[]
  score: number | null
}): Promise<{ ok: boolean; message?: string; saved: number }> {
  const { tenant } = await requireUserTenant()

  const [component] = await db
    .select({ id: examComponents.id, weight: examComponents.weight })
    .from(examComponents)
    .where(and(eq(examComponents.id, input.componentId), eq(examComponents.schoolId, tenant.id)))
    .limit(1)
  if (!component) return { ok: false, message: 'That component is not in this school.', saved: 0 }

  if (
    input.score !== null &&
    (!Number.isInteger(input.score) || input.score < 0 || input.score > component.weight)
  ) {
    return { ok: false, message: `Score must be between 0 and ${component.weight}.`, saved: 0 }
  }

  let saved = 0
  for (const studentId of input.studentIds) {
    const result = await saveMarkCellAction({
      examSubjectId: input.examSubjectId,
      studentId,
      componentId: input.componentId,
      score: input.score,
    })
    if (result.ok) saved += 1
  }

  return { ok: saved === input.studentIds.length, saved }
}

/* ------------------------ Progress board ------------------------ */

export type ProgressRow = {
  examId: string
  examName: string
  className: string
  armName: string
  session: string
  termNumber: number
  expected: number
  entered: number
  subjects: number
}

/** How much of each exam has been entered, so an admin can chase teachers. */
export async function listMarkProgressFn(tenant: Tenant): Promise<ProgressRow[]> {
  const rows = await db
    .select({
      examId: exams.id,
      examName: exams.name,
      className: classes.name,
      armName: classArms.name,
      session: academicTerms.session,
      termNumber: academicTerms.termNumber,
    })
    .from(exams)
    .innerJoin(classArms, eq(classArms.id, exams.armId))
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .innerJoin(academicTerms, eq(academicTerms.id, exams.termId))
    .where(eq(exams.schoolId, tenant.id))
    .orderBy(desc(exams.createdAt))

  const [studentRows, subjectRows, componentRows, markRows] = await Promise.all([
    db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.schoolId, tenant.id), eq(users.role, 'student'))),
    db
      .select({ id: examSubjects.id, examId: examSubjects.examId, componentIds: examSubjects.componentIds })
      .from(examSubjects)
      .where(eq(examSubjects.schoolId, tenant.id)),
    db
      .select({ id: examComponents.id })
      .from(examComponents)
      .where(eq(examComponents.schoolId, tenant.id)),
    db
      .select({ examSubjectId: results.examSubjectId })
      .from(results)
      .where(and(eq(results.schoolId, tenant.id), sql`${results.score} is not null`)),
  ])

  const studentCount = studentRows.length
  const schoolComponentCount = componentRows.length

  return rows.map((row) => {
    const subjects = subjectRows.filter((subject) => subject.examId === row.examId)
    const subjectIds = new Set(subjects.map((subject) => subject.id))
    const entered = markRows.filter((mark) => subjectIds.has(mark.examSubjectId)).length

    // A subject with its own component list is expected to fill only those;
    // one added without a list falls back to the school's whole scheme.
    const cells = subjects.reduce(
      (sum, subject) =>
        sum + (subject.componentIds.length > 0 ? subject.componentIds.length : schoolComponentCount),
      0
    )

    return {
      ...row,
      subjects: subjects.length,
      entered,
      expected: cells * studentCount,
    }
  })
}

/* ------------------------ Publish / Unpublish Exam ------------------------ */

/** Toggle whether results are published to parents. */
export async function publishExamAction(
  examId: string,
  publish: boolean
): Promise<{ ok: boolean; message?: string }> {
  const { tenant } = await requireUserTenant()

  const [exam] = await db
    .select({ id: exams.id })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))
    .limit(1)

  if (!exam) return { ok: false, message: 'Exam not found.' }

  await db
    .update(exams)
    .set({ isPublished: publish, updatedAt: new Date() })
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))

  return { ok: true, message: publish ? 'Results published to parents.' : 'Results unpublished.' }
}

/* ------------------------ List Results For Exam Subject ------------------------ */

export async function listResultsForExamSubjectFn(examSubjectId: string, tenant: Tenant) {
  return db
    .select({
      id: results.id,
      studentName: users.name,
      studentEmail: users.email,
      componentName: examComponents.name,
      score: results.score,
      isExempt: results.isExempt,
      enteredAt: results.enteredAt,
    })
    .from(results)
    .innerJoin(users, eq(results.studentId, users.id))
    .innerJoin(examComponents, eq(results.componentId, examComponents.id))
    .where(and(
      eq(results.examSubjectId, examSubjectId),
      eq(results.schoolId, tenant.id)
    ))
    .orderBy(asc(users.name))
}