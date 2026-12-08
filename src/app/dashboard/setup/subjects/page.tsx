import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import {
  listAssignments,
  listClasses,
  listSubjects,
  listTeachingStaff,
} from '@/lib/academics'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import {
  addSubjectAction,
  assignSubjectAction,
  deleteAssignmentAction,
  deleteSubjectAction,
} from '../actions'

export const metadata: Metadata = {
  title: pageTitle('Subjects'),
}

export default async function SubjectsPage() {
  const { tenant } = await requireAdminTenant()
  const [subjectRows, classRows, staff, assignments] = await Promise.all([
    listSubjects(tenant),
    listClasses(tenant),
    listTeachingStaff(tenant),
    listAssignments(tenant),
  ])

  const arms = classRows.flatMap((classRow) =>
    classRow.arms.map((arm) => ({
      id: arm.id,
      label: `${classRow.name} ${arm.name}`,
      teacherName: arm.teacherName,
    }))
  )

  const byArm = new Map<string, typeof assignments>()
  for (const assignment of assignments) {
    const key = `${assignment.className} ${assignment.armName}`
    const list = byArm.get(key) ?? []
    list.push(assignment)
    byArm.set(key, list)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Subjects"
          subtitle="What your school teaches. Codes are printed on report cards."
        />

        {subjectRows.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-muted">No subjects yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {subjectRows.map((subject) => (
              <li
                key={subject.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-2.5"
              >
                <span className="flex-1 text-[13px] font-medium text-ink">{subject.name}</span>
                {subject.code ? (
                  <span className="font-mono text-[11px] uppercase text-muted">
                    {subject.code}
                  </span>
                ) : null}
                <form action={deleteSubjectAction}>
                  <input type="hidden" name="subjectId" value={subject.id} />
                  <Button
                    type="submit"
                    size="sm"
                    variant="ghost"
                    className="text-danger/80 hover:bg-danger/5 hover:text-danger"
                  >
                    Remove
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Add a subject" />
        <div className="p-5">
          <ActionForm
            action={addSubjectAction}
            submitLabel="Add subject"
            pendingLabel="Adding"
            labels={{ name: 'Name', code: 'Code' }}
            successText="Subject added."
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
              <Field label="Subject name" htmlFor="subjectName">
                <Input id="subjectName" name="name" placeholder="Mathematics" />
              </Field>
              <Field label="Code" htmlFor="subjectCode" hint="Optional, e.g. MTH.">
                <Input id="subjectCode" name="code" placeholder="MTH" />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Who teaches what"
          subtitle="Assign a subject to an arm, then to the teacher who takes it."
        />

        <div className="border-b border-line p-5">
          {arms.length === 0 || subjectRows.length === 0 ? (
            <p className="text-[13px] text-muted">
              Add a class with at least one arm, and a subject, before assigning teachers.
            </p>
          ) : (
            <ActionForm
              action={assignSubjectAction}
              submitLabel="Assign"
              pendingLabel="Assigning"
              labels={{ armId: 'Class arm', subjectId: 'Subject', teacherId: 'Teacher' }}
              successText="Assigned."
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Class arm" htmlFor="armId">
                  <Select id="armId" name="armId" defaultValue={arms[0].id}>
                    {classRows.map((classRow) =>
                      classRow.arms.length === 0 ? null : (
                        <optgroup key={classRow.id} label={classRow.name}>
                          {classRow.arms.map((arm) => (
                            <option key={arm.id} value={arm.id}>
                              {classRow.name} {arm.name}
                            </option>
                          ))}
                        </optgroup>
                      )
                    )}
                  </Select>
                </Field>

                <Field label="Subject" htmlFor="subjectId">
                  <Select id="subjectId" name="subjectId" defaultValue={subjectRows[0].id}>
                    {subjectRows.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Teacher" htmlFor="teacherId" className="sm:col-span-2">
                  <Select id="teacherId" name="teacherId" defaultValue="">
                    <option value="">Not assigned yet</option>
                    {staff.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                        {person.role === 'admin' ? ' (admin)' : ''}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </ActionForm>
          )}
        </div>

        {byArm.size === 0 ? (
          <p className="px-5 py-6 text-[13px] text-muted">
            Nothing assigned yet. Each assignment is one subject in one arm.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {[...byArm.entries()].map(([armLabel, rows]) => (
              <div key={armLabel} className="px-5 py-4">
                <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted">
                  {armLabel}
                  <Badge tone="soon">{rows.length}</Badge>
                </p>
                <ul className="mt-2 space-y-1.5">
                  {rows.map((assignment) => (
                    <li
                      key={assignment.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line px-3 py-2"
                    >
                      <span className="flex-1 text-[13px] text-ink">
                        {assignment.subjectName}
                        {assignment.subjectCode ? (
                          <span className="ml-2 font-mono text-[10px] uppercase text-muted">
                            {assignment.subjectCode}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-[12px] text-muted">
                        {assignment.teacherName ?? 'No teacher yet'}
                      </span>
                      <form action={deleteAssignmentAction}>
                        <input type="hidden" name="assignmentId" value={assignment.id} />
                        <Button
                          type="submit"
                          size="sm"
                          variant="ghost"
                          className="text-danger/80 hover:bg-danger/5 hover:text-danger"
                        >
                          Remove
                        </Button>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
