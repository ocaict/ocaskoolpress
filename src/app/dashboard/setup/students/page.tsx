import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { listClasses, listStudents } from '@/lib/academics'

import { ActionForm } from '../action-form'
import { addStudentAction, importStudentsAction, setStudentClassAction } from './actions'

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
            <Field
              label="Admission number (optional)"
              htmlFor="studentAdmissionNumber"
              hint="The school's own student ID. Used to match rows during a CSV import."
            >
              <Input
                id="studentAdmissionNumber"
                name="admissionNumber"
                placeholder="e.g. GFC/2026/014"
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

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date of birth (optional)" htmlFor="studentDob">
              <Input id="studentDob" name="dateOfBirth" type="date" />
            </Field>

            <Field label="Gender (optional)" htmlFor="studentGender">
              <Select id="studentGender" name="gender">
                <option value="">Not specified</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </Select>
            </Field>

            <Field label="Admission date (optional)" htmlFor="studentAdmissionDate">
              <Input id="studentAdmissionDate" name="admissionDate" type="date" />
            </Field>
          </div>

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

        <div className="mt-6 border-t pt-6">
          <h3 className="mb-3 font-medium">Import students from CSV</h3>
          <ActionForm
            action={importStudentsAction}
            submitLabel="Import students"
            pendingLabel="Importing"
            successText="Students imported."
            labels={{ csv: 'CSV' }}
          >
            <p className="text-xs text-muted-foreground">
              Header row: <code>name,email,classArm,admissionNumber,guardianPhone,dateOfBirth,gender,admissionDate</code>.
              <code>classArm</code> must match an arm already created, e.g. <code>JSS1 A</code>.
            </p>
            <Field label="CSV file" htmlFor="studentCsvFile">
              <input
                id="studentCsvFile"
                name="csvFile"
                type="file"
                accept=".csv,text/csv"
                className="block w-full text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-ink file:px-3 file:py-2 file:text-sm file:font-medium file:text-white"
              />
            </Field>
            <Field label="…or paste CSV text" htmlFor="studentCsvText">
              <textarea
                id="studentCsvText"
                name="csvText"
                rows={5}
                placeholder={'name,email,classArm,admissionNumber,guardianPhone\nChinedu Okonkwo,chinedu@school.ng,JSS1 A,GFC/001,08031234567'}
                className="w-full rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[12px] text-ink"
              />
            </Field>
          </ActionForm>
        </div>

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
                      <div className="text-xs text-muted-foreground">
                        {student.admissionNumber ? `Adm ${student.admissionNumber}` : 'No admission number'}
                        {student.dateOfBirth ? ` · DOB ${student.dateOfBirth}` : ''}
                        {student.gender ? ` · ${student.gender}` : ''}
                      </div>
                      {student.guardianPhone ? (
                        <div className="text-xs text-muted-foreground">
                          Guardian {student.guardianPhone}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge>{student.studentStatus}</Badge>
                      <Badge>
                        {student.classArmName
                          ? `${student.className ?? ''} ${student.classArmName}`.trim()
                          : 'No class arm'}
                      </Badge>
                    </div>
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