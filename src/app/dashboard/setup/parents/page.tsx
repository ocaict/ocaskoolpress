import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import { addParentAction, listParents } from './actions'

export const metadata: Metadata = {
  title: pageTitle('Parents'),
}

export default async function ParentsPage() {
  const { tenant } = await requireAdminTenant()
  const parents = await listParents(tenant)

  return (
    <Card>
      <CardHeader title="Parents" subtitle={tenant.name} />
      <div className="p-5">
        <p className="text-sm text-muted-foreground mb-4">
          Administer parents/guardians for {tenant.name}
        </p>

        <ActionForm
          action={addParentAction}
          submitLabel="Add Parent"
          pendingLabel="Adding parent"
          successText="Parent added."
        >
          <section>
            <Field label="Parent/Guardian name" htmlFor="parentName">
              <Input
                id="parentName"
                name="name"
                placeholder="e.g. Mr. Adebayo"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Email" htmlFor="parentEmail">
              <Input
                id="parentEmail"
                name="email"
                type="email"
                placeholder="e.g. parent@greenschool.edu.ng"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Phone" htmlFor="parentPhone">
              <Input
                id="parentPhone"
                name="phone"
                placeholder="+2348031234567 or 08031234567"
                type="tel"
                required
              />
            </Field>
          </section>
        </ActionForm>

        {/* Parent list */}
        <div className="mt-6 pt-6 border-t">
          {parents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No parents added yet. Add your first parent using the form above.
            </p>
          ) : (
            <div className="space-y-3">
              {parents.map((parent) => (
                <div key={parent.id} className="p-3 rounded-md bg-surface">
                  <div className="font-medium">{parent.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {parent.email}
                    {parent.phone ? ` · ${parent.phone}` : ''}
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