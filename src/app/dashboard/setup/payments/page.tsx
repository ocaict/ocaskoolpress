import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { ActionForm } from '../action-form'
import { createSubaccountAction, getSubaccountStatus } from './actions'
import { fetchNigerianBanks } from '@/lib/payments/banks'

export const metadata: Metadata = {
  title: pageTitle('Payments setup'),
}

type Bank = { name: string; code: string }

async function fetchBanks(): Promise<Bank[]> {
  return fetchNigerianBanks()
}

export default async function PaymentsPage() {
  const { tenant, user } = await requireAdminTenant()
  const status = await getSubaccountStatus(tenant)
  const banks = await fetchBanks()

  return (
    <Card>
      <CardHeader
        title="Payments setup"
        subtitle={tenant.name}
        action={
          status.configured ? (
            <Badge tone="live">Configured</Badge>
          ) : (
            <Badge tone="soon">Not configured</Badge>
          )
        }
      />
      <div className="p-5">
        {status.configured ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface p-4">
              <p className="text-sm text-ink">
                Your Paystack settlement account is configured. Parents can now
                pay fees online, and funds will settle to your account.
              </p>
              <p className="mt-2 text-xs text-muted">
                Subaccount code: <code className="font-mono text-ink">{status.subaccountCode}</code>
              </p>
            </div>

            <div className="pt-4 border-t">
              <h3 className="font-medium mb-3">Reconfigure settlement account</h3>
              <ActionForm
                action={createSubaccountAction}
                submitLabel="Update settlement account"
                pendingLabel="Updating"
                successText="Settlement account updated."
                resetOnSuccess={false}
              >
                <SubaccountFormFields banks={banks} tenant={tenant} />
              </ActionForm>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Set up your settlement bank account to receive online fee payments
              from parents via Paystack. You&apos;ll need your business name, bank
              account details, and contact information.
            </p>
            <ActionForm
              action={createSubaccountAction}
              submitLabel="Create settlement account"
              pendingLabel="Creating"
              successText="Settlement account created. Parents can now pay fees online."
            >
              <SubaccountFormFields banks={banks} tenant={tenant} />
            </ActionForm>
          </div>
        )}
      </div>
    </Card>
  )
}

function SubaccountFormFields({
  banks,
  tenant,
}: {
  banks: Bank[]
  tenant: { name: string; settings: { principalName?: string } | null }
}) {
  const settings = tenant.settings || {}
  return (
    <>
      <section>
        <Field label="Business name" htmlFor="businessName">
          <Input
            id="businessName"
            name="businessName"
            placeholder="Your school's registered business name"
            defaultValue={tenant.name}
            required
          />
        </Field>
      </section>

      <section>
        <Field label="Settlement bank" htmlFor="bankCode">
          <Select id="bankCode" name="bankCode" required>
            <option value="">Select your bank</option>
            {banks.map((bank) => (
              <option key={bank.code} value={bank.code}>
                {bank.name}
              </option>
            ))}
          </Select>
        </Field>
      </section>

      <section>
        <Field label="Account number" htmlFor="accountNumber">
          <Input
            id="accountNumber"
            name="accountNumber"
            placeholder="10-digit account number"
            type="text"
            maxLength={10}
            required
          />
        </Field>
      </section>

      <section>
        <Field label="Primary contact name" htmlFor="primaryContactName">
          <Input
            id="primaryContactName"
            name="primaryContactName"
            placeholder="Contact person name"
            defaultValue={settings.principalName ?? ''}
            required
          />
        </Field>
      </section>

      <section>
        <Field label="Primary contact email" htmlFor="primaryContactEmail">
          <Input
            id="primaryContactEmail"
            name="primaryContactEmail"
            placeholder="contact@school.edu.ng"
            type="email"
            required
          />
        </Field>
      </section>

      <section>
        <Field label="Primary contact phone" htmlFor="primaryContactPhone">
          <Input
            id="primaryContactPhone"
            name="primaryContactPhone"
            placeholder="+2348031234567 or 08031234567"
            type="tel"
            required
          />
        </Field>
      </section>
    </>
  )
}