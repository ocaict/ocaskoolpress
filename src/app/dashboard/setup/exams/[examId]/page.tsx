import { notFound } from 'next/navigation'
import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Card, CardHeader } from '@/components/ui/card'
import { requireAcademicTenant } from '@/lib/tenant'
import { listTerms, listClasses } from '@/lib/academics'
import { getExamDetailFn, listExamSubjectsFn, getMarkGridFn, listMarkProgressFn, listTeacherArmIdsFn } from '@/app/dashboard/setup/exams/actions'
import { MarkGrid } from '@/app/dashboard/setup/exams/[examId]/mark-grid'

export const metadata: Metadata = {
  title: pageTitle('Exams'),
}

export default async function ExamsDetailPage({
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

  // A teacher may only open an arm they actually teach.
  if (user.role === 'teacher') {
    const arms = await listTeacherArmIdsFn(tenant, user.id)
    if (!arms.includes(exam.armId)) notFound()
  }

  const terms = await listTerms(tenant)
  const classes = await listClasses(tenant)

  if (terms.length === 0 || classes.length === 0) {
    return (
      <Card>
        <CardHeader title="Exams" subtitle={tenant.name} />
        <div className="p-8 text-center">
          <p className="text-sm text-muted-foreground mb-4">
            Set up your school structure first.
            <br />
            <a href="/dashboard/setup/terms" className="text-primary hover underline">
              Add a term
            </a>
            {' or '}
            <a href="/dashboard/setup/classes" className="text-primary hover underline">
              Add classes
            </a>
          </p>
        </div>
      </Card>
    )
  }

  const examSubjects = await listExamSubjectsFn(examId, tenant)
  const progress = await listMarkProgressFn(tenant)

  if (examSubjects.length === 0) {
    return (
      <Card>
        <CardHeader title="Exams" subtitle={tenant.name} />
        <div className="p-5">
          <p className="text-sm text-muted-foreground mb-4">
            Add subjects to this exam first. Create exam subjects using the create-subject form.
          </p>
        </div>
      </Card>
    )
  }

  const { subject: selectedSubjectId } = await searchParams
  const actualSubjectId = selectedSubjectId ?? examSubjects[0]?.id
  const markGridData = actualSubjectId ? await getMarkGridFn(actualSubjectId, tenant) : null

  const currentExamProgress = progress.find((row) => row.examId === exam.id)

  return (
    <Card>
      <CardHeader title="Exams" subtitle={tenant.name} />
      <div className="p-5">
        {/* Exam header */}
        <div className="flex items-center gap-4 mb-5">
          <div>
            <h2 className="font-2xl font-bold">{exam.name}</h2>
            <p className="text-sm text-muted-foreground">
              {exam.armName} • {exam.className} (JSS{exam.classLevel}) • {exam.session}
            </p>
            {exam.startsOn && (
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(exam.startsOn).toLocaleDateString('en-GB')} –{' '}
                {exam.endsOn && new Date(exam.endsOn).toLocaleDateString('en-GB')}
              </p>
            )}
            {exam.description && (
              <p className="mt-2 text-sm text-muted-foreground">{exam.description}</p>
            )}
          </div>

          <a
            href="/dashboard/setup/exams"
            className="ml-auto rounded-xl px-3 py-2 text-[13px] font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
          >
            ← Back
          </a>
        </div>

        {/* Subject selector tabs */}
        <div className="flex gap-2 mb-5">
          {examSubjects.map((subject) => (
            <a
              key={subject.id}
              href={`/dashboard/setup/exams/${exam.id}?subject=${subject.id}`}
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

        {/* Mark Grid */}
        {markGridData ? (
          <MarkGrid data={markGridData} />
        ) : (
          <p className="text-sm text-muted-foreground mb-4">
            No students or components found for this exam subject.
          </p>
        )}

        {/* Progress board */}
        <div className="mt-6 pt-6 border-t">
          <h3 className="font-medium mb-3">Mark progress</h3>
          {currentExamProgress ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {currentExamProgress.entered} of {currentExamProgress.expected} scores entered
                ({(100 * currentExamProgress.entered / currentExamProgress.expected).toFixed(1)}%)
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                {currentExamProgress.subjects} subjects × {currentExamProgress.entered} entered
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No marks entered yet for this exam.</p>
          )}

          <p className="mt-4 text-xs text-muted-foreground">
            Expected: {currentExamProgress?.expected ?? 0} ({currentExamProgress?.subjects} subjects × {examSubjects.length} students)
          </p>
        </div>

        {/* CSV Export */}
        {actualSubjectId && (
          <div className="mt-4 flex gap-4">
            <a
              href={`/api/exams/${exam.id}/marks?subject=${actualSubjectId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary hover underline"
            >
              Export marks to CSV
            </a>
            <a
              href={`/dashboard/setup/exams/${exam.id}/results`}
              className="text-sm text-primary hover underline"
            >
              View results & report cards
            </a>
          </div>
        )}
      </div>
    </Card>
  )
}
