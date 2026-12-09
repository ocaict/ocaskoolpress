import { NextResponse } from 'next/server'
import { db } from '@/db'
import { exams, examSubjects, results, subjects, users, examComponents, classArms, academicTerms } from '@/db/schema'
import { and, eq, asc, sql } from 'drizzle-orm'
import { getTenant } from '@/lib/tenant'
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
  const tenant = await getTenant()
  if (!tenant) return new NextResponse('Not authenticated', { status: 401 })

  const [exam] = await db
    .select({ id: exams.id, name: exams.name, armId: exams.armId, termId: exams.termId })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))
    .limit(1)

  if (!exam) return new NextResponse('Exam not found', { status: 404 })

  const selectedSubjectId = new URL(request.url).searchParams.get('subject')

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

  // Get all students in the school
  const allStudents = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.schoolId, tenant.id), eq(users.role, 'student')))
    .orderBy(asc(users.name))

  // Get components for the school
  const componentRows = await db
    .select({ id: examComponents.id, name: examComponents.name, weight: examComponents.weight })
    .from(examComponents)
    .where(eq(examComponents.schoolId, tenant.id))

  // Get marks for all exam subjects across all students
  const markRows = await db
    .select({
      studentId: results.studentId,
      examSubjectId: results.examSubjectId,
      componentId: results.componentId,
      score: results.score,
      isExempt: results.isExempt,
    })
    .from(results)
    .where(and(
      eq(results.schoolId, tenant.id),
      selectedSubjectId ? eq(results.examSubjectId, selectedSubjectId) : sql`1=1`
    ))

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
    allStudents
  )

  // Build CSV
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`

  // Header: Student, Subject, component scores, Total, Avg%, Grade, Position
  const componentHeaders: string[] = []
  for (const subj of examSubjectRows) {
    const subjComponents = componentRows.filter((c) =>
      (subj.componentIds as string[]).includes(c.id)
    )
    for (const comp of subjComponents) {
      componentHeaders.push(`${subj.subjectName} ${comp.name}`)
    }
  }

  const header = [
    'Student Name',
    'Subject',
    ...componentHeaders,
    'Subject Total',
    'Subject Max',
    'Subject %',
    'Subject Grade',
    'Subject Position',
    'Overall Total',
    'Overall Avg %',
    'Overall Grade',
    'Overall Position',
  ].join(',')
  const lines: string[] = [header]

  for (const student of classResult.students) {
    for (const subj of student.subjects) {
      const componentScores = subj.components.map((comp) => {
        return comp.score === null ? '' : String(comp.score)
      })

      const row = [
        escape(student.studentName),
        escape(subj.subjectName),
        ...componentScores,
        String(subj.totalScore),
        String(subj.totalMax),
        String(subj.percentage),
        subj.grade,
        subj.position !== null ? String(subj.position) : '',
        String(student.overallTotalScore),
        String(student.averagePct),
        student.overallGrade,
        student.position !== null ? String(student.position) : '',
      ].join(',')
      lines.push(row)
    }
  }

  const filename = `broadsheet-${exam.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`

  return new NextResponse(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}