import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { listClasses, listTerms } from '@/lib/academics'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import {
  addFeeHeadAction,
  addFeeStructureItemAction,
  createFeeStructureAction,
  generateInvoiceAction,
  listFeeHeads,
  listFeeStructureItems,
  listFeeStructures,
  listInvoices,
  listStudents2,
  recordPaymentAction2,
} from './actions'

export const metadata: Metadata = {
  title: pageTitle('Fees'),
}

/** Integer kobo → "₦1,234.56". No floats in the money path. */
const formatAmount = (kobo: number): string =>
  `₦${(kobo / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

export default async function FeesPage() {
  const { tenant } = await requireAdminTenant()

  const [feeHeads, structures, students, invoices, classes, terms] = await Promise.all([
    listFeeHeads(tenant),
    listFeeStructures(tenant),
    listStudents2(tenant),
    listInvoices(tenant),
    listClasses(tenant),
    listTerms(tenant),
  ])

  const structureItems = new Map(
    await Promise.all(
      structures.map(async (structure) => {
        const items = await listFeeStructureItems(tenant, structure.id)
        return [structure.id, items] as const
      })
    )
  )

  const arms = classes.flatMap((classRow) =>
    classRow.arms.map((arm) => ({ id: arm.id, label: `${classRow.name} ${arm.name}` }))
  )

  const openInvoices = invoices.filter((invoice) => invoice.status !== 'paid')

  return (
    <Card>
      <CardHeader title="Fees" subtitle={tenant.name} />
      <div className="p-5 space-y-8">
        {/* ---------------------------------------------------------- fee heads */}
        <section>
          <h3 className="font-medium mb-3">Fee heads</h3>
          <p className="text-sm text-muted-foreground mb-4">
            A fee head is a named charge — Tuition, Bus, Books, Uniform.
          </p>

          <ActionForm
            action={addFeeHeadAction}
            submitLabel="Add Fee Head"
            pendingLabel="Adding fee head"
            successText="Fee head added."
          >
            <section>
              <Field label="Name" htmlFor="feeHeadName">
                <Input
                  id="feeHeadName"
                  name="name"
                  placeholder="e.g. Tuition"
                  required
                />
              </Field>
              <Field label="Description (optional)" htmlFor="feeHeadDescription">
                <Input
                  id="feeHeadDescription"
                  name="description"
                  placeholder="Shown on invoices and receipts"
                />
              </Field>
            </section>
          </ActionForm>

          <div className="mt-5">
            {feeHeads.length === 0 ? (
              <p className="text-sm text-muted-foreground">No fee heads yet.</p>
            ) : (
              <div className="space-y-2">
                {feeHeads.map((head) => (
                  <div
                    key={head.id}
                    className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2"
                  >
                    <div>
                      <div className="font-medium">{head.name}</div>
                      {head.description ? (
                        <div className="text-xs text-muted-foreground">{head.description}</div>
                      ) : null}
                    </div>
                    <Badge>{head.isActive ? 'Active' : 'Inactive'}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ----------------------------------------------------- fee structures */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Fee structures</h3>
          <p className="text-sm text-muted-foreground mb-4">
            A fee structure sets the amount each fee head costs for one class arm in one term.
          </p>

          {arms.length === 0 || terms.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add class arms and academic terms first — a structure needs both.
            </p>
          ) : (
            <ActionForm
              action={createFeeStructureAction}
              submitLabel="Create Fee Structure"
              pendingLabel="Creating fee structure"
              successText="Fee structure created."
            >
              <section>
                <Field label="Class arm" htmlFor="classArmId">
                  <Select id="classArmId" name="classArmId" required>
                    <option value="">Select a class arm</option>
                    {arms.map((arm) => (
                      <option key={arm.id} value={arm.id}>
                        {arm.label}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Academic term" htmlFor="academicTermId">
                  <Select id="academicTermId" name="academicTermId" required>
                    <option value="">Select a term</option>
                    {terms.map((term) => (
                      <option key={term.id} value={term.id}>
                        {term.session} — Term {term.termNumber}
                        {term.isCurrent ? ' (current)' : ''}
                      </option>
                    ))}
                  </Select>
                </Field>
              </section>
            </ActionForm>
          )}

          <div className="mt-5 space-y-4">
            {structures.length === 0 ? (
              <p className="text-sm text-muted-foreground">No fee structures yet.</p>
            ) : (
              structures.map((structure) => {
                const items = structureItems.get(structure.id) ?? []
                const total = items.reduce((sum, item) => sum + item.amount, 0)

                return (
                  <div key={structure.id} className="rounded-md bg-surface p-4">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div>
                        <div className="font-medium">{structure.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {structure.classArmName ?? 'Unknown arm'}
                          {structure.termLabel ? ` · ${structure.termLabel}` : ''}
                        </div>
                      </div>
                      <Badge>{formatAmount(total)}</Badge>
                    </div>

                    {items.length === 0 ? (
                      <p className="text-xs text-muted-foreground mb-3">
                        No fee heads in this structure yet.
                      </p>
                    ) : (
                      <ul className="mb-3 space-y-1">
                        {items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between text-sm"
                          >
                            <span>{item.feeHeadName}</span>
                            <span className="tabular-nums">{formatAmount(item.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <ActionForm
                      action={addFeeStructureItemAction}
                      submitLabel="Add fee head"
                      pendingLabel="Adding"
                      successText="Added to structure."
                      size="sm"
                    >
                      <input type="hidden" name="feeStructureId" value={structure.id} />
                      <section>
                        <Field label="Fee head" htmlFor={`feeHead-${structure.id}`}>
                          <Select
                            id={`feeHead-${structure.id}`}
                            name="feeHeadId"
                            required
                          >
                            <option value="">Select a fee head</option>
                            {feeHeads.map((head) => (
                              <option key={head.id} value={head.id}>
                                {head.name}
                              </option>
                            ))}
                          </Select>
                        </Field>

                        <Field label="Amount (kobo)" htmlFor={`amount-${structure.id}`}>
                          <Input
                            id={`amount-${structure.id}`}
                            name="amount"
                            type="number"
                            min="1"
                            step="1"
                            placeholder="e.g. 5000000 = ₦50,000"
                            required
                          />
                        </Field>
                      </section>
                    </ActionForm>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {/* ------------------------------------------------------------ invoices */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Generate invoice</h3>
          <p className="text-sm text-muted-foreground mb-4">
            An invoice copies every fee head in a structure onto one student.
          </p>

          {structures.length === 0 || students.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add fee structures and students first.
            </p>
          ) : (
            <ActionForm
              action={generateInvoiceAction}
              submitLabel="Generate Invoice"
              pendingLabel="Generating invoice"
              successText="Invoice generated."
            >
              <section>
                <Field label="Student" htmlFor="studentId">
                  <Select id="studentId" name="studentId" required>
                    <option value="">Select a student</option>
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Fee structure" htmlFor="feeStructureId">
                  <Select id="feeStructureId" name="feeStructureId" required>
                    <option value="">Select a fee structure</option>
                    {structures.map((structure) => (
                      <option key={structure.id} value={structure.id}>
                        {structure.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </section>
            </ActionForm>
          )}

          <div className="mt-5 space-y-2">
            {invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">No invoices yet.</p>
            ) : (
              invoices.map((invoice) => (
                <div key={invoice.id} className="rounded-md bg-surface px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-medium">{invoice.studentName}</div>
                    <Badge>{invoice.status}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {invoice.structureName}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-sm tabular-nums">
                    <span>Total {formatAmount(invoice.totalAmount)}</span>
                    <span>Paid {formatAmount(invoice.paidAmount)}</span>
                    <span>Balance {formatAmount(invoice.balanceAmount)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* ------------------------------------------------------------ payments */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Record payment</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Enter how much was received. It is allocated across the invoice&apos;s unpaid fee
            heads first-come-first-served, and a receipt is issued.
          </p>

          {openInvoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No unpaid invoices to record a payment against.
            </p>
          ) : (
            <ActionForm
              action={recordPaymentAction2}
              submitLabel="Record Payment"
              pendingLabel="Recording payment"
              successText="Payment recorded and receipt issued."
            >
              <section>
                <Field label="Invoice" htmlFor="invoiceId">
                  <Select id="invoiceId" name="invoiceId" required>
                    <option value="">Select an invoice</option>
                    {openInvoices.map((invoice) => (
                      <option key={invoice.id} value={invoice.id}>
                        {invoice.studentName} — {invoice.structureName} —{' '}
                        {formatAmount(invoice.balanceAmount)} due
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Amount received (kobo)" htmlFor="amountPaid">
                  <Input
                    id="amountPaid"
                    name="amountPaid"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 5000000 = ₦50,000"
                    required
                  />
                </Field>

                <Field label="Payment method" htmlFor="paymentMethod">
                  <Select id="paymentMethod" name="paymentMethod">
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="pos">POS</option>
                    <option value="cheque">Cheque</option>
                  </Select>
                </Field>
              </section>
            </ActionForm>
          )}
        </section>
      </div>
    </Card>
  )
}
