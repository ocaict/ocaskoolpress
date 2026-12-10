import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { ActionForm } from '@/app/dashboard/setup/action-form'
import { requireAcademicTenant } from '@/lib/tenant'
import { listTerms, listClasses, listSubjects, getGradingScheme } from '@/lib/academics'
import {
  createExamAction,
  createExamSubjectAction,
  listExamsForTeacherFn,
  listMarkProgressFn,
} from '@/app/dashboard/setup/exams/actions'

export const metadata: Metadata = {
  title: pageTitle('Exams'),
}

export default async function ExamsPage() {
  const { user, tenant } = await requireAcademicTenant()
  const isAdmin = user.role === 'admin' || user.role === 'super_admin'

  const terms = await listTerms(tenant)
  const classes = await listClasses(tenant)
  const subjects = await listSubjects(tenant)

  if (terms.length === 0 || classes.length === 0) {
    return (
      <Card>
        <CardHeader title="Exams" subtitle={tenant.name} />
        <div className="p-8 text-center">
          <p className="text-sm text-muted-foreground mb-4">
            Set up your school structure first.
            <br />
            <a href="/dashboard/setup/terms" className="text-primary underline">
              Add a term
            </a>
            {' or '}
            <a href="/dashboard/setup/classes" className="text-primary underline">
              Add classes
            </a>
          </p>
        </div>
      </Card>
    )
  }

  const [exams, progress, grading] = await Promise.all([
    listExamsForTeacherFn(tenant),
    listMarkProgressFn(tenant),
    getGradingScheme(tenant),
  ])

  const progressByExam = new Map(progress.map((row) => [row.examId, row]))

  return (
    <Card>
      <CardHeader title="Exams" subtitle={tenant.name} />
      <div className="space-y-8 p-5">
        {isAdmin ? (
          <>
        {/* ------------------------------ Create exam ------------------------------ */}
        <section>
          <h3 className="mb-3 font-medium text-ink">New exam</h3>
          <ActionForm
            action={createExamAction}
            submitLabel="Create exam"
            pendingLabel="Creating exam"
            successText="Exam created."
            labels={{ name: 'Name', termId: 'Term', armId: 'Arm', startsOn: 'Start', endsOn: 'End' }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Exam name" htmlFor="examName">
                <Input
                  id="examName"
                  name="name"
                  placeholder="e.g. First Term Examination"
                  required
                />
              </Field>

              <Field label="Term" htmlFor="termSelect">
                <Select id="termSelect" name="termId" required>
                  <option value="">Select a term</option>
                  {terms.map((term) => (
                    <option key={term.id} value={term.id}>
                      {term.session} · Term {term.termNumber}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Class arm" htmlFor="armSelect">
                <Select id="armSelect" name="armId" required>
                  <option value="">Select a class arm</option>
                  {classes.map((cls) =>
                    cls.arms.map((arm) => (
                      <option key={arm.id} value={arm.id}>
                        {cls.name} {arm.name}
                      </option>
                    ))
                  )}
                </Select>
              </Field>

              <Field label="Description (optional)" htmlFor="examDesc">
                <Input id="examDesc" name="description" placeholder="Shown above the mark sheet" />
              </Field>

              <Field label="Starts on" htmlFor="examStartsOn">
                <Input id="examStartsOn" name="startsOn" type="date" />
              </Field>

              <Field label="Ends on" htmlFor="examEndsOn">
                <Input id="examEndsOn" name="endsOn" type="date" />
              </Field>
            </div>
          </ActionForm>
        </section>

        {/* ---------------------------- Add subject to exam ---------------------------- */}
        {exams.length > 0 && subjects.length > 0 ? (
          <section className="border-t border-line pt-6">
            <h3 className="mb-3 font-medium text-ink">Add a subject to an exam</h3>
            <ActionForm
              action={createExamSubjectAction}
              submitLabel="Add subject"
              pendingLabel="Adding subject"
              successText="Subject added."
              labels={{ examId: 'Exam', subjectId: 'Subject', componentIds: 'Components' }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Exam" htmlFor="examSubjectExam">
                  <Select id="examSubjectExam" name="examId" required>
                    <option value="">Select an exam</option>
                    {exams.map((exam) => (
                      <option key={exam.id} value={exam.id}>
                        {exam.name} — {exam.arm}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Subject" htmlFor="examSubjectSubject">
                  <Select id="examSubjectSubject" name="subjectId" required>
                    <option value="">Select a subject</option>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-[13px] font-medium text-ink">
                  Components (leave all unticked to use the school scheme)
                </legend>
                <div className="flex flex-wrap gap-4">
                  {grading.components.map((component) => (
                    <label
                      key={component.id}
                      className="inline-flex items-center gap-2 text-[13px] text-ink"
                    >
                      <input
                        type="checkbox"
                        name="componentIds"
                        value={component.id}
                        className="h-4 w-4 rounded border-line text-primary focus:ring-primary/20"
                      />
                      {component.name}
                      <span className="text-xs text-muted">/{component.weight}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </section>
        ) : null}
          </>
        ) : null}

        {/* -------------------------------- Exams list -------------------------------- */}
        <section className="border-t border-line pt-6">
          <h3 className="mb-3 font-medium text-ink">Exams</h3>
          {exams.length === 0 ? (
            <p className="text-sm text-muted">
              No exams yet. Create one above, then add its subjects.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface text-left text-[12px] font-medium text-muted">
                    <th className="px-4 py-2.5">Exam</th>
                    <th className="px-4 py-2.5">Class</th>
                    <th className="px-4 py-2.5">Term</th>
                    <th className="px-4 py-2.5">Dates</th>
                    <th className="px-4 py-2.5">Marks entered</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {exams.map((exam) => {
                    const row = progressByExam.get(exam.id)
                    const percent = row && row.expected > 0 ? (row.entered / row.expected) * 100 : 0

                    return (
                      <tr key={exam.id} className="border-t border-line">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-ink">{exam.name}</div>
                          {exam.isPublished ? (
                            <span className="text-[11px] font-medium text-success">Published</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5 text-muted">{exam.arm}</td>
                        <td className="px-4 py-2.5 text-muted">{exam.term}</td>
                        <td className="px-4 py-2.5 text-muted">
                          {exam.startsOn
                            ? new Date(exam.startsOn).toLocaleDateString('en-GB')
                            : '—'}
                          {exam.endsOn
                            ? ` – ${new Date(exam.endsOn).toLocaleDateString('en-GB')}`
                            : ''}
                        </td>
                        <td className="px-4 py-2.5">
                          {row ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-ink/10">
                                <span
                                  className="block h-full rounded-full bg-primary"
                                  style={{ width: `${Math.min(percent, 100)}%` }}
                                />
                              </span>
                              <span className="text-[12px] tabular-nums text-muted">
                                {percent.toFixed(0)}%
                              </span>
                            </span>
                          ) : (
                            <span className="text-[12px] text-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <a
                            href={`/dashboard/setup/exams/${exam.id}`}
                            className="text-[13px] font-medium text-primary hover:underline"
                          >
                            Enter marks
                          </a>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Card>
  )
}
