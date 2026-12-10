import { NextResponse } from 'next/server'
import { db } from '@/db'
import { exams, examSubjects, results, subjects, users, examComponents, gradingBands } from '@/db/schema'
import { and, eq, asc, inArray } from 'drizzle-orm'
import { requireAcademicTenant } from '@/lib/tenant'
import { computeClassResult } from '@/lib/results'

/**
 * Broadsheet CSV export for one exam.
 * 
 * Rows: one per student per subject, with component scores and overall totals.
 * 
 * Scoped through the exam's `schoolId`, so an id from another school finds
 * nothing and yields a 404 rather than another tenant's data.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ examId: string }> }
) {
  const { examId } = await params
  const { tenant } = await requireAcademicTenant()

  const [exam] = await db
    .select({ id: exams.id, name: exams.name, armId: exams.armId, termId: exams.termId })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))
    .limit(1)

  if (!exam) return new NextResponse('Exam not found', { status: 404 })

  // Get exam subjects (all subjects added to this exam)
  const examSubjectRows = await db
    .select({
      id: examSubjects.id,
      subjectName: subjects.name,
      componentIds: examSubjects.componentIds,
    })
    .from(examSubjects)
    .innerJoin(subjects, eq(examSubjects.subjectId, subjects.id))
    .where(and(eq(examSubjects.examId, examId), eq(examSubjects.schoolId, tenant.id)))
    .orderBy(asc(subjects.name))

  // Only students in the exam's arm.
  const allStudents = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student'),
        eq(users.classArmId, exam.armId)
      )
    )
    .orderBy(asc(users.name))

  // Get components and bands for the school
  const [componentRows, bandRows] = await Promise.all([
    db
      .select({ id: examComponents.id, name: examComponents.name, weight: examComponents.weight })
      .from(examComponents)
      .where(eq(examComponents.schoolId, tenant.id)),
    db
      .select({
        label: gradingBands.label,
        minScore: gradingBands.minScore,
        maxScore: gradingBands.maxScore,
        remark: gradingBands.remark,
      })
      .from(gradingBands)
      .where(eq(gradingBands.schoolId, tenant.id)),
  ])

  const subjectIds = examSubjectRows.map((subject) => subject.id)

  // Get marks for every subject in this exam.
  const markRows =
    subjectIds.length > 0
      ? await db
          .select({
            studentId: results.studentId,
            examSubjectId: results.examSubjectId,
            componentId: results.componentId,
            score: results.score,
            isExempt: results.isExempt,
          })
          .from(results)
          .where(
            and(
              eq(results.schoolId, tenant.id),
              inArray(results.examSubjectId, subjectIds)
            )
          )
      : []

  // Group marks by examSubjectId → studentId → componentId → {score, isExempt}
  const marksByExamSubject = new Map<
    string,
    Map<string, Map<string, { score: number | null; isExempt: boolean }>>
  >()

  for (const mark of markRows) {
    if (!marksByExamSubject.has(mark.examSubjectId)) {
      marksByExamSubject.set(mark.examSubjectId, new Map())
    }
    if (!marksByExamSubject.get(mark.examSubjectId)!.has(mark.studentId)) {
      marksByExamSubject.get(mark.examSubjectId)!.set(mark.studentId, new Map())
    }
    marksByExamSubject.get(mark.examSubjectId)!.get(mark.studentId)!.set(mark.componentId, {
      score: mark.score,
      isExempt: mark.isExempt,
    })
  }

  // Compute class result
  const classResult = computeClassResult(
    examSubjectRows,
    componentRows,
    marksByExamSubject,
    allStudents,
    bandRows
  )

  // Build CSV. One row per student: every subject's total and percentage are
  // columns, so the header and each row always have the same shape.
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`

  const header = [
    'Student Name',
    ...examSubjectRows.flatMap((subj) => [
      `${subj.subjectName} Total`,
      `${subj.subjectName} %`,
      `${subj.subjectName} Grade`,
    ]),
    'Overall Total',
    'Overall Max',
    'Overall Avg %',
    'Overall Grade',
    'Overall Position',
  ].join(',')
  const lines: string[] = [header]

  for (const student of classResult.students) {
    const subjectCells = examSubjectRows.flatMap((examSubject) => {
      const subj = student.subjects.find((row) => row.subjectId === examSubject.id)
      return [
        subj ? String(subj.totalScore) : '',
        subj ? String(subj.percentage) : '',
        subj ? subj.grade : '',
      ]
    })

    const row = [
      escape(student.studentName),
      ...subjectCells,
      String(student.overallTotalScore),
      String(student.overallTotalMax),
      String(student.averagePct),
      student.overallGrade,
      student.position !== null ? String(student.position) : '',
    ].join(',')
    lines.push(row)
  }

  const filename = `broadsheet-${exam.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`

  return new NextResponse(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}