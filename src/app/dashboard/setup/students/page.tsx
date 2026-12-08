import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import { addStudentAction } from './actions'

export const metadata: Metadata = {
  title: pageTitle('Students'),
}

export default async function StudentsPage() {
  const { tenant } = await requireAdminTenant()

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
            <Field label="Class" htmlFor="studentClass">
              <Input
                id="studentClass"
                name="class"
                placeholder="e.g. JSS1"
                required
              />
            </Field>
          </section>
        </ActionForm>

        {/* Student list placeholder */}
        <div className="mt-6 pt-6 border-t">
          <p className="text-sm text-muted-foreground">
            Student listing — pattern follows teachers page (listTeachingStaff adaptation).
          </p>
        </div>
      </div>
    </Card>
  )
}