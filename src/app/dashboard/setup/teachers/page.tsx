import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { listTeachingStaff } from '@/lib/academics'

import { ActionForm } from '../action-form'
import { addTeacherAction } from './actions'

export const metadata: Metadata = {
  title: pageTitle('Teaching staff'),
}

export default async function TeachersPage() {
  const { tenant } = await requireAdminTenant()
  const teachers = await listTeachingStaff(tenant)

  return (
    <Card>
      <CardHeader title="Teaching staff" subtitle={tenant.name} />
      <div className="p-5">
        <ActionForm
          action={addTeacherAction}
          submitLabel="Add Teacher"
          pendingLabel="Adding teacher"
          successText="Teacher added."
        >
          <section>
            <Field label="Teacher name" htmlFor="teacherName">
              <Input
                id="teacherName"
                name="name"
                placeholder="e.g. Mr. Adebayo"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Email" htmlFor="teacherEmail">
              <Input
                id="teacherEmail"
                name="email"
                type="email"
                placeholder="e.g. adebayo@greenschool.edu.ng"
                required
              />
            </Field>
          </section>
        </ActionForm>

        {/* Teacher list */}
        <div className="mt-6 pt-6 border-t">
          {teachers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No teachers added yet. Add your first teacher using the form above.
            </p>
          ) : (
            <div className="space-y-3">
              {teachers.map((teacher) => (
                <div key={teacher.id} className="p-3 rounded-md bg-surface">
                  <div className="font-medium">{teacher.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Role: {teacher.role}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}