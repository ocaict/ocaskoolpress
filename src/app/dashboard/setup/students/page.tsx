import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { listClasses, listStudents } from '@/lib/academics'

import { ActionForm } from '../action-form'
import { addStudentAction, setStudentClassAction } from './actions'

export const metadata: Metadata = {
  title: pageTitle('Students'),
}

export default async function StudentsPage() {
  const { tenant } = await requireAdminTenant()
  const [students, classes] = await Promise.all([listStudents(tenant), listClasses(tenant)])

  const arms = classes.flatMap((classRow) =>
    classRow.arms.map((arm) => ({ id: arm.id, label: `${classRow.name} ${arm.name}` }))
  )

  return (
    <Card>
      <CardHeader title="Students" subtitle={tenant.name} />
      <div className="p-5">
        <p className="text-sm text-muted-foreground mb-4">
          Administer students for {tenant.name}
        </p>

        <ActionForm
          action={addStudentAction}
          submitLabel="Add Student"
          pendingLabel="Adding student"
          successText="Student added."
        >
          <section>
            <Field label="Student name" htmlFor="studentName">
              <Input
                id="studentName"
                name="name"
                placeholder="e.g. Chinedu Okonkwo"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Student email" htmlFor="studentEmail">
              <Input
                id="studentEmail"
                name="email"
                type="email"
                placeholder="e.g. chinedu@greenschool.edu.ng"
                required
              />
            </Field>
          </section>

          <section>
            <Field
              label="Class arm"
              htmlFor="studentClassArm"
              hint="Fee structures are billed per class arm, so this decides who gets an invoice."
            >
              <Select id="studentClassArm" name="classArmId" required disabled={arms.length === 0}>
                <option value="">
                  {arms.length === 0 ? 'Add a class arm first' : 'Select a class arm'}
                </option>
                {arms.map((arm) => (
                  <option key={arm.id} value={arm.id}>
                    {arm.label}
                  </option>
                ))}
              </Select>
            </Field>
          </section>

          <section>
            <Field
              label="Guardian phone (optional)"
              htmlFor="studentGuardianPhone"
              hint="Siblings share a guardian phone — sibling discounts use it."
            >
              <Input
                id="studentGuardianPhone"
                name="guardianPhone"
                placeholder="e.g. 08031234567"
              />
            </Field>
          </section>
        </ActionForm>

        {/* Student list */}
        <div className="mt-6 pt-6 border-t">
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No students added yet. Add your first student using the form above.
            </p>
          ) : (
            <div className="space-y-3">
              {students.map((student) => (
                <div key={student.id} className="p-3 rounded-md bg-surface">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium">{student.name}</div>
                      <div className="text-xs text-muted-foreground">{student.email}</div>
                      {student.guardianPhone ? (
                        <div className="text-xs text-muted-foreground">
                          Guardian {student.guardianPhone}
                        </div>
                      ) : null}
                    </div>
                    <Badge>
                      {student.classArmName
                        ? `${student.className ?? ''} ${student.classArmName}`.trim()
                        : 'No class arm'}
                    </Badge>
                  </div>

                  {arms.length > 0 ? (
                    <ActionForm
                      action={setStudentClassAction}
                      submitLabel="Update student"
                      pendingLabel="Updating"
                      successText="Class updated."
                      resetOnSuccess={false}
                      size="sm"
                      className="mt-3 flex flex-wrap items-end gap-2 space-y-0"
                    >
                      <input type="hidden" name="studentId" value={student.id} />
                      <Select
                        name="classArmId"
                        aria-label={`Class arm for ${student.name}`}
                        defaultValue={student.classArmId ?? ''}
                        className="h-9 w-auto min-w-[12rem]"
                      >
                        <option value="">Select a class arm</option>
                        {arms.map((arm) => (
                          <option key={arm.id} value={arm.id}>
                            {arm.label}
                          </option>
                        ))}
                      </Select>
                      <Input
                        name="guardianPhone"
                        aria-label={`Guardian phone for ${student.name}`}
                        defaultValue={student.guardianPhone ?? ''}
                        placeholder="Guardian phone"
                        className="h-9 w-auto min-w-[10rem]"
                      />
                    </ActionForm>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>      </div>
    </Card>
  )
}