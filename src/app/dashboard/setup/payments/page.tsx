import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { ActionForm } from '../action-form'
import { Button } from '@/components/ui/button'
import {
  assignVirtualAccountAction,
  createSubaccountAction,
  getSubaccountStatus,
  listStudentsWithDva,
  reconcileNowAction,
} from './actions'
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
  const studentsWithDva = await listStudentsWithDva(tenant)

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

      {/* Dedicated Virtual Accounts section */}
      <div className="mt-8 p-5">
        <Card>
          <CardHeader
            title="Dedicated Virtual Accounts (DVA)"
            subtitle="Assign a bank account number to each student so parents can transfer fees directly."
          />
          <div className="p-4 space-y-4">
            {/* Assign DVA form */}
            <ActionForm
              action={assignVirtualAccountAction}
              submitLabel="Assign DVA"
              pendingLabel="Assigning"
              successText="DVA assigned."
              resetOnSuccess={false}
              labels={{
                studentId: 'Student',
                bankName: 'Bank',
                bankCode: 'Bank code',
                accountNumber: 'Account number',
                accountName: 'Account name',
              }}
            >
              <div className="grid gap-4 sm:grid-cols-4">
                <Field label="Student" htmlFor="dvaStudentId">
                  <Select id="dvaStudentId" name="studentId" required>
                    <option value="">Select a student</option>
                    {studentsWithDva.map((s) => (
                      <option key={s.studentId} value={s.studentId}>
                        {s.studentName} {s.accountNumber ? `(${s.accountNumber})` : ''}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Bank" htmlFor="dvaBankName">
                  <Input
                    id="dvaBankName"
                    name="bankName"
                    placeholder="e.g. Wema Bank"
                    defaultValue="Wema Bank"
                    required
                  />
                </Field>
                <Field label="Bank code" htmlFor="dvaBankCode">
                  <Input
                    id="dvaBankCode"
                    name="bankCode"
                    placeholder="e.g. 035"
                    defaultValue="035"
                    required
                  />
                </Field>
                <Field label="Account number" htmlFor="dvaAccountNumber">
                  <Input
                    id="dvaAccountNumber"
                    name="accountNumber"
                    placeholder="10 digits"
                    required
                  />
                </Field>
                <Field label="Account name" htmlFor="dvaAccountName">
                  <Input
                    id="dvaAccountName"
                    name="accountName"
                    placeholder="Account name"
                    required
                  />
                </Field>
              </div>
            </ActionForm>

            {/* Reconcile button */}
            <div className="flex items-center gap-3">
              <ActionForm
                action={reconcileNowAction}
                submitLabel="Reconcile pending transfers"
                pendingLabel="Reconciling"
                successText="Reconciliation complete."
                resetOnSuccess={false}
                labels={{}}
              >
                <Button type="submit">Reconcile now</Button>
              </ActionForm>
            </div>

            {/* DVA table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b text-left text-[12px] font-medium text-muted">
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Bank</th>
                    <th className="px-3 py-2.5">Account number</th>
                    <th className="px-3 py-2.5">Account name</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {studentsWithDva.length === 0 ? (
                    <tr>
                      <td className="px-3 py-4 text-center text-muted">
                        No students with DVA assigned yet.
                      </td>
                    </tr>
                  ) : (
                    studentsWithDva.map((s) => (
                      <tr key={s.studentId} className="border-b">
                        <td className="px-3 py-2 font-medium">{s.studentName}</td>
                        <td className="px-3 py-2 text-[12px] text-muted">
                          {s.bankName ?? '—'} ({s.bankCode ?? '—'})
                        </td>
                        <td className="px-3 py-2 font-mono text-[12px]">
                          {s.accountNumber ?? '—'}
                        </td>
                        <td className="px-3 py-2 text-[12px] text-muted">
                          {s.accountName ?? '—'}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            tone={s.isActive ? 'live' : 'soon'}
                            className="text-[10px] px-2 py-1"
                          >
                            {s.isActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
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