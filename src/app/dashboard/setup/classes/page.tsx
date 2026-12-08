import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { listClasses, listTeachingStaff } from '@/lib/academics'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import {
  addArmAction,
  addClassAction,
  deleteArmAction,
  deleteClassAction,
  updateArmAction,
} from '../actions'

export const metadata: Metadata = {
  title: pageTitle('Classes & arms'),
}

export default async function ClassesPage() {
  const { tenant } = await requireAdminTenant()
  const [classRows, staff] = await Promise.all([listClasses(tenant), listTeachingStaff(tenant)])

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Classes" subtitle="JSS1 to SS3, in the order they are taught." />

        {classRows.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-muted">
            No classes yet. Add JSS1 first — the arms come next.
          </p>
        ) : (
          <div className="divide-y divide-line">
            {classRows.map((classRow) => (
              <div key={classRow.id} className="px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <p className="text-[14px] font-semibold text-ink">{classRow.name}</p>
                    <Badge tone="soon">Level {classRow.level}</Badge>
                  </div>
                  <form action={deleteClassAction}>
                    <input type="hidden" name="classId" value={classRow.id} />
                    <Button
                      type="submit"
                      size="sm"
                      variant="ghost"
                      className="text-danger/80 hover:bg-danger/5 hover:text-danger"
                    >
                      Remove class
                    </Button>
                  </form>
                </div>

                {classRow.arms.length === 0 ? (
                  <p className="mt-2 text-[12px] text-muted">
                    No arms yet. A class needs at least one arm (A) before subjects can be
                    assigned to it.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {classRow.arms.map((arm) => (
                      <li
                        key={arm.id}
                        className="rounded-xl border border-line px-3 py-2.5"
                      >
                        <div className="flex flex-wrap items-end gap-2">
                          <span className="min-w-16 text-[13px] font-medium text-ink">
                            {arm.name}
                          </span>

                          <ActionForm
                            action={updateArmAction}
                            submitLabel="Save"
                            pendingLabel="Saving"
                            size="sm"
                            resetOnSuccess={false}
                            successText="Saved"
                            className="flex flex-1 flex-wrap items-end gap-2 space-y-0"
                            labels={{ capacity: 'Capacity', classTeacherId: 'Teacher' }}
                          >
                            <input type="hidden" name="armId" value={arm.id} />

                            <Field label="Capacity" htmlFor={`capacity-${arm.id}`}>
                              <Input
                                id={`capacity-${arm.id}`}
                                name="capacity"
                                type="number"
                                min={1}
                                max={500}
                                defaultValue={arm.capacity}
                                className="h-9 w-24"
                              />
                            </Field>

                            <Field label="Class teacher" htmlFor={`teacher-${arm.id}`}>
                              <Select
                                id={`teacher-${arm.id}`}
                                name="classTeacherId"
                                defaultValue={arm.classTeacherId ?? ''}
                                className="h-9 w-52"
                              >
                                <option value="">Not assigned</option>
                                {staff.map((person) => (
                                  <option key={person.id} value={person.id}>
                                    {person.name}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                          </ActionForm>

                          <form action={deleteArmAction} className="pb-0.5">
                            <input type="hidden" name="armId" value={arm.id} />
                            <Button
                              type="submit"
                              size="sm"
                              variant="ghost"
                              className="text-danger/80 hover:bg-danger/5 hover:text-danger"
                            >
                              Remove arm
                            </Button>
                          </form>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 rounded-xl bg-ink/[0.02] p-3">
                  <ActionForm
                    action={addArmAction}
                    submitLabel="Add arm"
                    pendingLabel="Adding"
                    size="sm"
                    successText="Arm added."
                    labels={{ name: 'Arm', capacity: 'Capacity', classTeacherId: 'Teacher' }}
                    className="flex flex-wrap items-end gap-2 space-y-0"
                  >
                    <input type="hidden" name="classId" value={classRow.id} />

                    <Field label="Arm" htmlFor={`arm-${classRow.id}`}>
                      <Input
                        id={`arm-${classRow.id}`}
                        name="name"
                        placeholder="A"
                        className="h-9 w-24"
                      />
                    </Field>

                    <Field label="Capacity" htmlFor={`cap-${classRow.id}`}>
                      <Input
                        id={`cap-${classRow.id}`}
                        name="capacity"
                        type="number"
                        min={1}
                        max={500}
                        defaultValue={40}
                        className="h-9 w-24"
                      />
                    </Field>

                    <Field label="Class teacher" htmlFor={`ct-${classRow.id}`}>
                      <Select
                        id={`ct-${classRow.id}`}
                        name="classTeacherId"
                        defaultValue=""
                        className="h-9 w-52"
                      >
                        <option value="">Not assigned</option>
                        {staff.map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </ActionForm>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Add a class" subtitle="For example JSS1, or Nursery 2." />
        <div className="p-5">
          <ActionForm
            action={addClassAction}
            submitLabel="Add class"
            pendingLabel="Adding"
            labels={{ name: 'Name', level: 'Order' }}
            successText="Class added."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Class name" htmlFor="className">
                <Input id="className" name="name" placeholder="JSS1" />
              </Field>
              <Field
                label="Order"
                htmlFor="level"
                hint="Lower comes first in lists: JSS1 is 1, SS3 is 6."
              >
                <Input id="level" name="level" type="number" min={1} max={30} defaultValue={1} />
              </Field>
            </div>
          </ActionForm>
        </div>
      </Card>
    </div>
  )
}
