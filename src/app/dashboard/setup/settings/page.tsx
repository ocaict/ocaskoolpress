import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { requireUserTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import { saveSchoolSettingsAction } from '../actions'

export const metadata: Metadata = {
  title: pageTitle('School settings'),
}

export default async function SettingsPage() {
  const { tenant } = await requireUserTenant()

  const currentSettings = tenant.settings || {}

  return (
    <Card>
      <CardHeader title="School settings" subtitle="Your school's public information" />
      <div className="p-5">
        <ActionForm
          action={saveSchoolSettingsAction}
          submitLabel="Save settings"
          pendingLabel="Saving"
          successText="Settings saved."
          labels={{
            address: 'Address',
            phone: 'Phone',
            principalName: 'Principal name',
            motto: 'Motto',
          }}
        >
          <section>
            <Field label="Address" htmlFor="address">
              <Input
                id="address"
                name="address"
                placeholder="Plot 123, ABC Estate, Lagos"
                defaultValue={currentSettings.address ?? ''}
                className="h-20"
              />
            </Field>
          </section>

          <section>
            <Field label="Phone" htmlFor="phone">
              <Input
                id="phone"
                name="phone"
                placeholder="+2348031234567 or 08031234567"
                defaultValue={currentSettings.phone ?? ''}
                type="tel"
                className="h-20"
              />
            </Field>
          </section>

          <section>
            <Field label="Principal name" htmlFor="principalName">
              <Input
                id="principalName"
                name="principalName"
                placeholder="Dr. Adeola Smith"
                defaultValue={currentSettings.principalName ?? ''}
                className="h-20"
              />
            </Field>
          </section>

          <section>
            <Field label="Motto" htmlFor="motto">
              <Input
                id="motto"
                name="motto"
                placeholder="Excellence is our Tradition"
                defaultValue={currentSettings.motto ?? ''}
                className="h-20"
              />
            </Field>
          </section>
        </ActionForm>
      </div>
    </Card>
  )
}