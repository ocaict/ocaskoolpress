import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

import { db } from '@/db'
import { eq, and, inArray } from 'drizzle-orm'
import { users, reportCards, exams, results } from '@/db/schema'

import { pageTitle } from '@/brand'
import { Card, CardHeader } from '@/components/ui/card'
import { requireParentTenant } from '@/lib/tenant'
import { getGradingScheme } from '@/lib/academics'
import { getExamDetailFn, listExamSubjectsFn } from '@/app/dashboard/setup/exams/actions'
import { computeClassResult, renderReportCardHTML } from '@/lib/results'
import { isGuardianOfStudent } from '@/lib/guardians'

export const metadata: Metadata = {
  title: pageTitle('Report Card'),
}

export default async function ParentReportCardPage({
  params,
}: {
  params: Promise<{ examId: string; studentId: string }>
}) {
  const { user, tenant } = await requireParentTenant()

  const { examId, studentId } = await params

  // A parent may only view their own child's report card.
  if (!(await isGuardianOfStudent(tenant, user.id, studentId))) {
    notFound()
  }

  const exam = await getExamDetailFn(examId, tenant)
  if (!exam) notFound()

  // The report card must be published by the school.
  const [reportCard] = await db
    .select({ id: reportCards.id, isPublished: reportCards.isPublished })
    .from(reportCards)
    .where(
      and(
        eq(reportCards.examId, examId),
        eq(reportCards.studentId, studentId)
      )
    )
    .limit(1)

  if (!reportCard || !reportCard.isPublished) notFound()

  const [student] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.id, studentId))
    .limit(1)
  if (!student) notFound()

  const examSubjects = await listExamSubjectsFn(examId, tenant)
  if (examSubjects.length === 0) notFound()

  // Get grading scheme (components + bands)
  const gradingScheme = await getGradingScheme(tenant)
  const components = gradingScheme.components
  const bands = gradingScheme.bands

  // Load marks for every subject in the exam.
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
    [{ id: student.id, name: student.name }],
    bands
  )

  const studentResult = classResult.students[0]
  if (!studentResult) notFound()

  const html = renderReportCardHTML({
    student: {
      id: student.id,
      name: student.name,
    },
    examName: exam.name,
    className: `${exam.className ?? ''} ${exam.armName ?? ''}`.trim(),
    session: exam.session,
    termNumber: exam.termNumber ?? 1,
    subjects: studentResult.subjects,
    overallTotalScore: studentResult.overallTotalScore,
    overallTotalMax: studentResult.overallTotalMax,
    averagePct: studentResult.averagePct,
    overallGrade: studentResult.overallGrade,
    overallRemark: studentResult.overallRemark,
    position: studentResult.position,
    gradingBands: bands.map((b) => ({
      label: b.label,
      minScore: b.minScore,
      maxScore: b.maxScore,
      remark: b.remark ?? '',
    })),
  })

  return (
    <Card>
      <CardHeader title="Report Card" subtitle={tenant.name} />
      <div className="p-5">
        <div
          className="border border-line bg-white p-4 sm:p-6"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <div className="mt-4 flex gap-3">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-[13px] font-medium text-white shadow-sm hover:bg-ink/90"
          >
            Print
          </button>
          <a
            href="/parent/students"
            className="inline-flex items-center gap-2 rounded-xl bg-surface px-3 py-2 text-[13px] font-medium text-ink border border-line hover:bg-ink/5"
          >
            ← Back to my children
          </a>
        </div>
      </div>
    </Card>
  )
}
