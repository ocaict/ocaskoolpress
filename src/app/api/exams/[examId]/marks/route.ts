import { NextResponse } from 'next/server'
import { db } from '@/db'
import { exams, examSubjects, results, subjects, users, examComponents } from '@/db/schema'
import { and, asc, eq } from 'drizzle-orm'
import { requireAcademicTenant } from '@/lib/tenant'

/**
 * Raw marks for one exam as CSV, for a bursar's or exam officer's spreadsheet.
 *
 * Scoped through the exam's `schoolId`, so an id from another school finds
 * nothing and yields a 404 rather than another tenant's data.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ examId: string }> }
) {
  const { examId } = await params
  const subjectId = new URL(request.url).searchParams.get('subject')

  const tenant = await requireAcademicTenant().then(({ tenant }) => tenant)

  const [exam] = await db
    .select({ id: exams.id, name: exams.name })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.schoolId, tenant.id)))
    .limit(1)

  if (!exam) return new NextResponse('Exam not found', { status: 404 })

  const scopedToSubject = subjectId
    ? and(
        eq(results.schoolId, tenant.id),
        eq(examSubjects.examId, examId),
        eq(results.examSubjectId, subjectId)
      )
    : and(eq(results.schoolId, tenant.id), eq(examSubjects.examId, examId))

  const rows = await db
    .select({
      studentName: users.name,
      subjectName: subjects.name,
      componentName: examComponents.name,
      componentWeight: examComponents.weight,
      score: results.score,
      isExempt: results.isExempt,
      enteredAt: results.enteredAt,
    })
    .from(results)
    .innerJoin(examSubjects, eq(examSubjects.id, results.examSubjectId))
    .innerJoin(subjects, eq(subjects.id, examSubjects.subjectId))
    .innerJoin(users, eq(users.id, results.studentId))
    .innerJoin(examComponents, eq(examComponents.id, results.componentId))
    .where(scopedToSubject)
    .orderBy(asc(users.name), asc(subjects.name), asc(examComponents.position))

  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`

  const header = ['Student', 'Subject', 'Component', 'Out of', 'Score', 'No exam', 'Entered at']
  const lines = rows.map((row) =>
    [
      escape(row.studentName),
      escape(row.subjectName),
      escape(row.componentName),
      String(row.componentWeight),
      row.score === null ? '' : String(row.score),
      row.isExempt ? 'yes' : '',
      row.enteredAt ? new Date(row.enteredAt).toISOString() : '',
    ].join(',')
  )

  const filename = `marks-${exam.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`

  return new NextResponse([header.join(','), ...lines].join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
