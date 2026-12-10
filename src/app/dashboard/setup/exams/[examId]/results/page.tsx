import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { db } from '@/db'
import { eq, and, asc, inArray } from 'drizzle-orm'
import { users, results, examComponents, studentTermSummaries, reportCards } from '@/db/schema'

import { pageTitle } from '@/brand'
import { Card, CardHeader } from '@/components/ui/card'
import { requireAcademicTenant } from '@/lib/tenant'
import { getGradingScheme } from '@/lib/academics'
import { getExamDetailFn, listExamSubjectsFn, listTeacherArmIdsFn } from '@/app/dashboard/setup/exams/actions'
import { computeClassResult, overallRemarkFn } from '@/lib/results'

export const metadata: Metadata = {
  title: pageTitle('Results'),
}

export default async function ExamResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ examId: string }>
  searchParams: Promise<{ subject?: string }>
}) {
  const { user, tenant } = await requireAcademicTenant()

  const { examId } = await params
  const exam = await getExamDetailFn(examId, tenant)
  if (!exam) notFound()

  // A teacher may only read results for an arm they teach.
  if (user.role === 'teacher') {
    const arms = await listTeacherArmIdsFn(tenant, user.id)
    if (!arms.includes(exam.armId)) notFound()
  }

  const examSubjects = await listExamSubjectsFn(examId, tenant)
  if (examSubjects.length === 0) {
    return (
      <Card>
        <CardHeader title="Results" subtitle={tenant.name} />
        <div className="p-5">
          <p className="text-sm text-muted-foreground">
            Add subjects to this exam first.
          </p>
        </div>
      </Card>
    )
  }

  // Only the students sitting this exam: the exam is tied to one class arm.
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

  // Get grading scheme (components + bands)
  const gradingScheme = await getGradingScheme(tenant)
  const components = gradingScheme.components
  const bands = gradingScheme.bands

  const { subject: selectedSubjectId } = await searchParams
  const actualSubjectId = selectedSubjectId ?? examSubjects[0]?.id

  // Load marks for every subject in the exam, not only the selected tab.
  // The tab is a navigational highlight; totals and positions always span the
  // whole exam.
  const allSubjectIds = examSubjects.map((subject) => subject.id)
  const markRows =
    allSubjectIds.length > 0
      ? await db
          .select({
            examSubjectId: results.examSubjectId,
            studentId: results.studentId,
            componentId: results.componentId,
            score: results.score,
            isExempt: results.isExempt,
          })
          .from(results)
          .where(
            and(
              eq(results.schoolId, tenant.id),
              inArray(results.examSubjectId, allSubjectIds)
            )
          )
      : []

  // examSubjectId → studentId → componentId → { score, isExempt }
  const marksBySubject = new Map<
    string,
    Map<string, Map<string, { score: number | null; isExempt: boolean }>>
  >()
  for (const mark of markRows) {
    let byStudent = marksBySubject.get(mark.examSubjectId)
    if (!byStudent) {
      byStudent = new Map()
      marksBySubject.set(mark.examSubjectId, byStudent)
    }
    let byComponent = byStudent.get(mark.studentId)
    if (!byComponent) {
      byComponent = new Map()
      byStudent.set(mark.studentId, byComponent)
    }
    byComponent.set(mark.componentId, { score: mark.score, isExempt: mark.isExempt })
  }

  const classResult = computeClassResult(
    examSubjects.map((es) => ({ id: es.id, subjectName: es.subject, componentIds: es.componentIds })),
    components,
    marksBySubject,
    allStudents,
    bands
  )

  return (
    <Card>
      <CardHeader title="Results" subtitle={tenant.name} />
      <div className="p-5">
        {/* Exam header */}
        <div className="flex items-center gap-4 mb-5">
          <div>
            <h2 className="font-2xl font-bold">{exam.name}</h2>
            <p className="text-sm text-muted-foreground">
              {exam.armName} • {exam.className} • {exam.session}
            </p>
            {exam.startsOn && (
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(exam.startsOn).toLocaleDateString('en-GB')} –{' '}
                {exam.endsOn && new Date(exam.endsOn).toLocaleDateString('en-GB')}
              </p>
            )}
          </div>
          <a
            href={`/dashboard/setup/exams/${examId}`}
            className="ml-auto rounded-xl px-3 py-2 text-[13px] font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
          >
            ← Back to marks
          </a>
        </div>

        {/* Subject selector */}
        <div className="flex gap-2 mb-5 flex-wrap">
          {examSubjects.map((subject) => (
            <a
              key={subject.id}
              href={`/dashboard/setup/exams/${examId}/results?subject=${subject.id}`}
              className={
                actualSubjectId === subject.id
                  ? 'inline-flex h-9 items-center rounded-xl bg-primary px-3 text-[13px] font-medium text-primary-ink shadow-sm'
                  : 'inline-flex h-9 items-center rounded-xl border border-line bg-surface px-3 text-[13px] font-medium text-ink transition hover:border-ink/30'
              }
            >
              {subject.subject}
            </a>
          ))}
        </div>

        {/* Results table */}
        {classResult.students.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm border-collapse">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 px-3">#</th>
                  <th className="text-left py-2 px-3">Student</th>
                  {examSubjects.map((subj) => (
                    <th key={subj.id} className="text-center py-2 px-3">
                      {subj.subject}
                    </th>
                  ))}
                  <th className="text-center py-2 px-3">Total</th>
                  <th className="text-center py-2 px-3">Avg %</th>
                  <th className="text-center py-2 px-3">Grade</th>
                  <th className="text-center py-2 px-3">Position</th>
                </tr>
              </thead>
              <tbody>
                {classResult.students.map((student, idx) => (
                  <tr key={student.studentId} className="border-b hover:bg-ink/5">
                    <td className="py-2 px-3">{idx + 1}</td>
                    <td className="py-2 px-3 font-medium">{student.studentName}</td>
                    {student.subjects.map((subj) => (
                      <td key={subj.subjectId} className="text-center py-2 px-3">
                        {subj.totalScore}/{subj.totalMax} ({subj.percentage}%)
                      </td>
                    ))}
                    <td className="text-center py-2 px-3 font-medium">
                      {student.overallTotalScore}/{student.overallTotalMax}
                    </td>
                    <td className="text-center py-2 px-3">{student.averagePct}%</td>
                    <td className="text-center py-2 px-3 font-bold">{student.overallGrade}</td>
                    <td className="text-center py-2 px-3">
                      {student.position !== null ? student.position : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No students found.</p>
        )}

        {/* Broadsheet CSV export link */}
        <div className="mt-6 pt-6 border-t">
          <a
            href={`/api/exams/${examId}/broadsheet`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline"
          >
            Export broadsheet to CSV
          </a>
        </div>

        {/* Grading key */}
        <div className="mt-4 text-xs text-muted-foreground">
          <strong>Grading key:</strong>{' '}
          {[...bands]
            .sort((a, b) => b.minScore - a.minScore)
            .map((b) => `${b.label}: ${b.minScore}–${b.maxScore}`)
            .join(', ')}
        </div>
      </div>
    </Card>
  )
}
