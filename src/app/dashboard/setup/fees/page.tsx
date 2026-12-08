import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { requireAdminTenant } from '@/lib/tenant'
import { listFeeCategories, listPayments, listStudents, addFeeCategoryAction, recordPaymentAction } from './actions'
import { ActionForm } from '../action-form'
import { setupCounts } from '@/lib/academics'

export const metadata: Metadata = {
  title: pageTitle('Fees'),
}

export default async function FeesPage() {
  const { tenant } = await requireAdminTenant()
  const categories = await listFeeCategories(tenant)
  const payments = await listPayments(tenant)
  const students = await listStudents(tenant)
  const counts = await setupCounts(tenant)

  return (
    <Card>
      <CardHeader title="Fees" subtitle={tenant.name} />
      <div className="p-5">
        {/* Add Fee Category Form */}
        <ActionForm
          action={addFeeCategoryAction}
          submitLabel="Add Fee Category"
          pendingLabel="Adding fee category"
          successText="Fee category added."
        >
          <section>
            <Field label="Fee category name" htmlFor="feeCategoryName">
              <Input
                id="feeCategoryName"
                name="name"
                placeholder="e.g. Tuition, PTA, Exam, Library"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Billing cycle" htmlFor="billingCycle">
              <Input
                id="billingCycle"
                name="billingCycle"
                placeholder="per_term / per_annum / one_off"
                required
              />
            </Field>
          </section>

          <section>
            <Field label="Amount (kobo)" htmlFor="amount">
              <Input
                id="amount"
                name="amount"
                type="number"
                min="1"
                required
              />{' '}
              (smallest unit of NGN — 100 kobo = ₦1)
            </Field>
          </section>
        </ActionForm>

        {/* Fee categories list */}
        {categories.length > 0 ? (
          <div className="mt-6 pt-6 border-t">
            <h3 className="font-medium mb-3">Fee Categories</h3>
            <div className="space-y-3">
              {categories.map((category) => (
                <div key={category.id} className="p-3 rounded-md bg-surface">
                  <div className="font-medium">{category.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {category.billingCycle} • {formatAmount(category.amount)} •{' '}
                    {category.isActive ? 'Active' : 'Inactive'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No fee categories added yet. Add your first fee category using the form above.
          </p>
        )}

        {/* Record Payment Form */}
        {students.length > 0 && categories.length > 0 && (
          <div className="mt-6 pt-6 border-t">
            <h3 className="font-medium mb-3">Record Payment</h3>
            <ActionForm
              action={recordPaymentAction}
              submitLabel="Record Payment"
              pendingLabel="Recording payment"
              successText="Payment recorded."
            >
              <section>
                <Field label="Student" htmlFor="studentId">
                  <Select id="studentId" name="studentId" required>
                    <option value="">Select a student</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </section>

              <section>
                <Field label="Fee Category" htmlFor="feeCategoryId">
                  <Select id="feeCategoryId" name="feeCategoryId" required>
                    <option value="">Select a fee category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({formatAmount(c.amount)})
                      </option>
                    ))}
                  </Select>
                </Field>
              </section>

              <section>
                <Field label="Amount Paid (kobo)" htmlFor="amountPaid">
                  <Input
                    id="amountPaid"
                    name="amountPaid"
                    type="number"
                    min="0"
                    required
                  />{' '}
                  (smallest unit of NGN — 100 kobo = ₦1)
                </Field>
              </section>
            </ActionForm>
          </div>
        )}

        {/* Payment History */}
        <div className="mt-6 pt-6 border-t">
          <h3 className="font-medium mb-3">Payment History</h3>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No payments recorded yet. Record your first payment using the form above.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-full rounded-md bg-surface">
                <thead>
                  <tr className="border-b border-line">
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Student
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Fee Category
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Fee Amount
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Paid
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Status
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Transaction ID
                    </th>
                    <th className="text-left text-xs font-medium text-muted-foreground px-4 py-3">
                      Date
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id} className="border-b border-line">
                      <td className="px-4 py-3 font-medium">
                        {payment.studentName}
                      </td>
                      <td className="px-4 py-3">
                        {payment.feeCategoryName}
                      </td>
                      <td className="px-4 py-3">
                        {formatAmount(payment.amount)}
                      </td>
                      <td className="px-4 py-3">
                        {formatAmount(payment.paidAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            payment.status === 'paid'
                              ? 'text-green-600'
                              : 'text-yellow-600'
                          }
                        >
                          {payment.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {payment.transactionId || '-'}
                      </td>
                      <td className="px-4 py-3">
                        {payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString() : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}

function formatAmount(amount: number): string {
  const naira = (amount / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `₦${naira}`
}