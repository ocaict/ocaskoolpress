import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { ActionForm } from '@/app/dashboard/setup/action-form'
import { Button } from '@/components/ui/button'
import { requireUserTenant } from '@/lib/tenant'
import { initializePaymentAction, listParentStudents, listUnpaidFeeCategories, listStudentPayments } from '@/app/parent/checkout/actions'

// Reads the session cookie and the tenant, so never prerendered.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: pageTitle('Parent checkout'),
}

export default async function CheckoutPage() {
  const { tenant } = await requireUserTenant()
  const students = await listParentStudents()
  const schoolId = tenant.id

  // If no students, show message
  if (students.length === 0) {
    return (
      <Card>
        <CardHeader title="Checkout" subtitle={tenant.name} />
        <div className="p-5">
          <p className="text-sm text-muted-foreground">
            No students found for this school. Please ensure students are enrolled
            and associated with this school.
          </p>
        </div>
      </Card>
    )
  }

  // For each student, show their unpaid fee categories
  const studentsWithFees = await Promise.all(
    students.map(async (student) => {
      const fees = await listStudentPayments(student.id, schoolId)
      const categories = await listUnpaidFeeCategories(schoolId)

      const unpaidFees = categories.map((cat) => {
        const payment = fees.find((f) => f.feeCategoryId === cat.id)
        return {
          ...cat,
          paidAmount: payment ? payment.paidAmount : 0,
          status: payment ? payment.status : 'unpaid',
        }
      })

      return {
        studentId: student.id,
        studentName: student.name,
        studentEmail: student.email,
        unpaidFees,
      }
    })
  )

  return (
    <Card>
      <CardHeader title="Parent checkout" subtitle={tenant.name} />
      <div className="p-5">
        <p className="text-sm text-muted-foreground mb-4">
          Select a student and the fee category you'd like to pay.
        </p>

        {studentsWithFees.map((student) => (
          <div key={student.studentId} className="mb-6 p-4 rounded-md bg-surface">
            <h3 className="font-medium mb-3">
              {student.studentName} ({student.studentEmail})
            </h3>

            <ActionForm
              action={initializePaymentAction}
              submitLabel="Initialize Payment"
              pendingLabel="Initializing"
              successText="Payment initialized."
              resetOnSuccess={false}
            >
              <section>
                <Field label="Student" htmlFor="studentSelect">
                  <Select id="studentSelect" name="studentId" required>
                    <option value="">Select a student</option>
                    <option value={student.studentId}>
                      {student.studentName}
                    </option>
                  </Select>
                </Field>
              </section>

              {student.unpaidFees.map((fee) => (
                <section key={fee.id} className="mt-4">
                  <Field label="Fee Category" htmlFor="feeSelect">
                    <Select id="feeSelect" name="feeCategoryId" required>
                      <option value="">Select a fee category</option>
                      {fee.isActive ? (
                        <option value={fee.id}>
                          {fee.name} ({fee.billingCycle}){' '}
                          {fee.amount >= 1000000
                            ? `₦{(fee.amount / 100).toLocaleString('en-NG', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : fee.amount > 0
                              ? `₦{(fee.amount / 100).toLocaleString('en-NG', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}`
                              : 'N/A'}
                        </option>
                      ) : (
                        <option value={fee.id} disabled>
                          {fee.name} (Inactive)
                        </option>
                      )}
                    </Select>
                  </Field>

                  <Field label="Amount Paid (kobo)" htmlFor="amountPaid">
                    <Input
                      id="amountPaid"
                      name="amountPaid"
                      type="number"
                      min={0}
                      required
                    />{' '}
                    (smallest unit of NGN — 100 kobo = ₦1)
                  </Field>

                  {fee.paidAmount > 0 && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Already paid: {fee.paidAmount} kobo ({(
                        (fee.paidAmount / 100).toLocaleString('en-NG', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                      )})
                    </p>
                  )}
                </section>
              ))}

              <div className="mt-6">
                <Button type="submit" disabled={undefined}>
                  Pay Now
                </Button>
              </div>
            </ActionForm>
          </div>
        ))}
      </div>
    </Card>
  )
}