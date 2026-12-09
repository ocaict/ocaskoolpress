import type { Metadata } from 'next'
import Link from 'next/link'

import { pageTitle } from '@/brand'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { Field, Input, Select } from '@/components/ui/field'
import { listClasses, listTerms } from '@/lib/academics'
import { requireAdminTenant } from '@/lib/tenant'

import { ActionForm } from '../action-form'
import {
  addFeeHeadAction,
  addFeeStructureItemAction,
  applyAdjustmentAction,
  bulkGenerateInvoicesAction,
  createDiscountAction,
  createFeeStructureAction,
  generateInvoiceAction,
  getFeeSummary,
  listAdjustments,
  listClassBalances,
  listCredits,
  listDefaulters,
  listDiscounts,
  listFeeHeads,
  listFeeStructureItems,
  listFeeStructures,
  listInvoices,
  listOpenInvoiceItems,
  listReceipts,
  listStudents2,
  recordPaymentAction2,
  suggestStudentsForReference,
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

const adjustmentReasons = [
  ['scholarship', 'Scholarship'],
  ['staff_child', 'Staff child'],
  ['sibling', 'Sibling'],
  ['hardship', 'Hardship waiver'],
  ['correction', 'Correction'],
  ['other', 'Other'],
] as const

export default async function FeesPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>
}) {
  const { tenant } = await requireAdminTenant()
  const { ref: refParam } = await searchParams
  const transferReference = typeof refParam === 'string' ? refParam.trim() : ''

  const [
    feeHeads,
    structures,
    students,
    invoices,
    credits,
    classes,
    terms,
    summary,
    defaulters,
    receipts,
    discountRules,
    openItems,
    adjustments,
    transferMatches,
    classBalances,
  ] = await Promise.all([
    listFeeHeads(tenant),
    listFeeStructures(tenant),
    listStudents2(tenant),
    listInvoices(tenant),
    listCredits(tenant),
    listClasses(tenant),
    listTerms(tenant),
    getFeeSummary(tenant),
    listDefaulters(tenant),
    listReceipts(tenant),
    listDiscounts(tenant),
    listOpenInvoiceItems(tenant),
    listAdjustments(tenant),
    transferReference ? suggestStudentsForReference(tenant, transferReference) : [],
    listClassBalances(tenant),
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
        {/* ------------------------------------------------------------ totals */}
        <section>
          <h3 className="font-medium mb-3">Money at a glance</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Collected today', value: formatAmount(summary.collectedToday) },
              {
                label: summary.termLabel ? `Collected this term` : 'Collected',
                value: formatAmount(summary.collectedThisTerm),
                detail: summary.termLabel,
              },
              {
                label: 'Outstanding',
                value: formatAmount(summary.outstanding),
                detail: `${formatAmount(summary.billed)} billed`,
              },
              {
                label: 'Defaulters',
                value: String(summary.defaulters),
                detail: 'students with a balance',
              },
            ].map((stat) => (
              <div key={stat.label} className="rounded-md bg-surface p-3">
                <div className="text-xs text-muted-foreground">{stat.label}</div>
                <div className="mt-1 text-lg font-semibold tabular-nums">{stat.value}</div>
                {stat.detail ? (
                  <div className="text-xs text-muted-foreground">{stat.detail}</div>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------------ class balances */}
        {classBalances.length > 0 ? (
          <section>
            <h3 className="font-medium mb-3">Balances by class &amp; term</h3>
            <div className="space-y-2">
              {classBalances.map((row) => (
                <div
                  key={`${row.classArmName ?? 'none'}-${row.termLabel ?? 'none'}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface px-3 py-2"
                >
                  <div>
                    <div className="font-medium">{row.classArmName ?? 'No class arm'}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.termLabel ?? 'No term'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-4 text-sm tabular-nums">
                    <span>Billed {formatAmount(row.billed)}</span>
                    <span>Paid {formatAmount(row.paid)}</span>
                    <span>Owing {formatAmount(row.outstanding)}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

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

                <Field
                  label="Installments"
                  htmlFor="installmentCount"
                  hint="1 means pay in full. 3 means three invoices with spaced due dates."
                >
                  <Input
                    id="installmentCount"
                    name="installmentCount"
                    type="number"
                    min="1"
                    max="12"
                    step="1"
                    defaultValue="1"
                  />
                </Field>

                <Field label="Days between installments" htmlFor="installmentIntervalDays">
                  <Input
                    id="installmentIntervalDays"
                    name="installmentIntervalDays"
                    type="number"
                    min="1"
                    max="365"
                    step="1"
                    defaultValue="30"
                  />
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
                          {structure.installmentCount > 1
                            ? ` · ${structure.installmentCount} installments every ${structure.installmentIntervalDays} days`
                            : ' · paid in full'}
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

        {/* ----------------------------------------------------------- discounts */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Discounts &amp; scholarships</h3>
          <p className="text-sm text-muted-foreground mb-4">
            A discount is applied automatically when an invoice is generated. Percentage and
            sibling rules take a percent; a fixed rule takes a kobo amount. Sibling rules go to
            every child after the first sharing a guardian phone.
          </p>

          <ActionForm
            action={createDiscountAction}
            submitLabel="Add Discount"
            pendingLabel="Adding discount"
            successText="Discount added."
          >
            <section>
              <Field label="Name" htmlFor="discountName">
                <Input id="discountName" name="name" placeholder="e.g. Staff child" required />
              </Field>

              <Field label="Type" htmlFor="discountType">
                <Select id="discountType" name="type" defaultValue="percentage">
                  <option value="percentage">Percentage</option>
                  <option value="fixed">Fixed amount (kobo)</option>
                  <option value="sibling">Sibling (percent)</option>
                </Select>
              </Field>

              <Field label="Value (percent or kobo)" htmlFor="discountValue">
                <Input
                  id="discountValue"
                  name="value"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 10 = 10% or 50000 = ₦500"
                  required
                />
              </Field>

              <Field label="Applies to" htmlFor="discountScope">
                <Select id="discountScope" name="appliesTo" defaultValue="class">
                  <option value="class">One class arm</option>
                  <option value="term">One academic term</option>
                  <option value="invoice">Every invoice</option>
                </Select>
              </Field>

              <Field label="Class arm (optional)" htmlFor="discountClassArmId">
                <Select id="discountClassArmId" name="classArmId">
                  <option value="">Any class arm</option>
                  {arms.map((arm) => (
                    <option key={arm.id} value={arm.id}>
                      {arm.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Academic term (optional)" htmlFor="discountTermId">
                <Select id="discountTermId" name="academicTermId">
                  <option value="">Any term</option>
                  {terms.map((term) => (
                    <option key={term.id} value={term.id}>
                      {term.session} — Term {term.termNumber}
                    </option>
                  ))}
                </Select>
              </Field>
            </section>
          </ActionForm>

          <div className="mt-5 space-y-2">
            {discountRules.length === 0 ? (
              <p className="text-sm text-muted-foreground">No discounts yet.</p>
            ) : (
              discountRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2"
                >
                  <div>
                    <div className="font-medium">{rule.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {rule.type === 'fixed' ? formatAmount(rule.value) : `${rule.value}%`}
                      {rule.classArmName ? ` · ${rule.classArmName}` : ''}
                      {rule.termLabel ? ` · ${rule.termLabel}` : ''}
                    </div>
                  </div>
                  <Badge>{rule.type}</Badge>
                </div>
              ))
            )}
          </div>
        </section>

        {/* ------------------------------------------------------------ invoices */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Generate invoice</h3>
          <p className="text-sm text-muted-foreground mb-4">
            An invoice copies every fee head in a structure onto one student. The student must
            be in the structure&apos;s class arm.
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
                        {student.classArmName ? ` — ${student.classArmName}` : ' — no class arm'}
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

          {/* -------------------------------------------------- bulk invoices */}
          <div className="mt-6 rounded-md bg-surface p-4">
            <h4 className="font-medium mb-1">Generate for a whole class &amp; term</h4>
            <p className="text-xs text-muted-foreground mb-3">
              A fee structure already names one class arm and one academic term, so only active
              students assigned to that class arm are billed. Students already invoiced are
              skipped, and any credit they are carrying is applied automatically. Set class arms
              on the Students page.
            </p>

            {structures.length === 0 || students.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Add fee structures and students first.
              </p>
            ) : (
              <ActionForm
                action={bulkGenerateInvoicesAction}
                submitLabel="Generate All Invoices"
                pendingLabel="Generating invoices"
                successText="Invoices generated."
                resetOnSuccess={false}
              >
                <section>
                  <Field label="Class arm & term" htmlFor="bulkFeeStructureId">
                    <Select id="bulkFeeStructureId" name="feeStructureId" required>
                      <option value="">Select a fee structure</option>
                      {structures.map((structure) => (
                        <option key={structure.id} value={structure.id}>
                          {structure.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Due in (days)" htmlFor="bulkDueInDays">
                    <Input
                      id="bulkDueInDays"
                      name="dueInDays"
                      type="number"
                      min="1"
                      max="365"
                      step="1"
                      defaultValue="30"
                    />
                  </Field>
                </section>
              </ActionForm>
            )}
          </div>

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
                    {invoice.installmentNumber > 1
                      ? ` · installment ${invoice.installmentNumber}`
                      : ''}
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

        {/* ------------------------------------------------------------- credits */}
        {credits.length > 0 ? (
          <section className="pt-6 border-t">
            <h3 className="font-medium mb-3">Credit balances</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Overpayments held for a student. Each one is spent automatically on their next
              invoice.
            </p>
            <div className="space-y-2">
              {credits.map((credit) => (
                <div
                  key={credit.studentId}
                  className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2"
                >
                  <span className="font-medium">{credit.studentName}</span>
                  <Badge>{formatAmount(credit.credit)}</Badge>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* ---------------------------------------------------------- defaulters */}
        {defaulters.length > 0 ? (
          <section className="pt-6 border-t">
            <h3 className="font-medium mb-3">Defaulters</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Invoices with money still owing, largest balance first.
            </p>
            <div className="space-y-2">
              {defaulters.map((row) => (
                <div
                  key={row.invoiceId}
                  className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2"
                >
                  <div>
                    <div className="font-medium">{row.studentName}</div>
                    <div className="text-xs text-muted-foreground">
                      {row.classArmName ?? 'No class arm'} · {row.structureName}
                      {row.dueDate
                        ? ` · due ${new Date(row.dueDate).toLocaleDateString('en-NG', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}`
                        : ''}
                    </div>
                  </div>
                  <Badge>{formatAmount(row.balanceAmount)}</Badge>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* ------------------------------------------------------------ receipts */}
        {receipts.length > 0 ? (
          <section className="pt-6 border-t">
            <h3 className="font-medium mb-3">Receipts</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Every payment gets a numbered receipt. Open one to print it or save it as a PDF.
            </p>
            <div className="space-y-2">
              {receipts.map((receipt) => (
                <Link
                  key={receipt.id}
                  href={`/receipts/${receipt.id}`}
                  className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2 hover:bg-surface/70"
                >
                  <div>
                    <div className="font-medium">
                      #{receipt.receiptNumber} · {receipt.studentName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(receipt.paymentDate).toLocaleDateString('en-NG', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {receipt.payerName ? ` · ${receipt.payerName}` : ''}
                      {receipt.reference ? ` · ${receipt.reference}` : ''}
                    </div>
                  </div>
                  <Badge>{formatAmount(receipt.amount)}</Badge>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {/* --------------------------------------------------------- adjustments */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Adjustments</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Take money off one fee head with a reason code. Every adjustment is written to the
            audit trail with who made it and why.
          </p>

          {openItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing owing to adjust.</p>
          ) : (
            <ActionForm
              action={applyAdjustmentAction}
              submitLabel="Apply Adjustment"
              pendingLabel="Applying adjustment"
              successText="Adjustment applied."
            >
              <section>
                <Field label="Fee head" htmlFor="adjustmentItem">
                  <Select id="adjustmentItem" name="invoiceItemId" required>
                    <option value="">Select a fee head</option>
                    {openItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.studentName} — {item.feeHeadName} — {formatAmount(item.due)} due
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Amount to take off (kobo)" htmlFor="adjustmentAmount">
                  <Input
                    id="adjustmentAmount"
                    name="amount"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="e.g. 50000 = ₦500"
                    required
                  />
                </Field>

                <Field label="Reason" htmlFor="adjustmentReason">
                  <Select id="adjustmentReason" name="reasonCode" required>
                    <option value="">Select a reason</option>
                    {adjustmentReasons.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Note (optional)" htmlFor="adjustmentNote">
                  <Input id="adjustmentNote" name="note" placeholder="e.g. Approved by the principal" />
                </Field>
              </section>
            </ActionForm>
          )}

          {adjustments.length > 0 ? (
            <div className="mt-5 space-y-2">
              {adjustments.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-2"
                >
                  <div>
                    <div className="font-medium">
                      {row.studentName} · {row.feeHeadName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {adjustmentReasons.find(([value]) => value === row.reasonCode)?.[1] ??
                        row.reasonCode}
                      {row.actorName ? ` · by ${row.actorName}` : ''}
                      {row.note ? ` · ${row.note}` : ''}
                    </div>
                  </div>
                  <Badge>−{formatAmount(row.amount)}</Badge>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* --------------------------------------------------- transfer matching */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Match a bank transfer</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Type the transfer reference or the name in the narration. We suggest the students it
            could belong to and their open invoices.
          </p>

          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="min-w-[240px] flex-1">
              <Field label="Reference or payer name" htmlFor="ref">
                <Input
                  id="ref"
                  name="ref"
                  defaultValue={transferReference}
                  placeholder="e.g. TRF/OKONKWO CHINEDU/004521"
                />
              </Field>
            </div>
            <Button type="submit" size="sm">
              Find student
            </Button>
          </form>

          {transferReference ? (
            transferMatches.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                No student or earlier payment matches “{transferReference}”. Record the payment
                against the invoice manually below.
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {transferMatches.map((match) => (
                  <div key={match.invoiceId} className="rounded-md bg-surface p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium">{match.studentName}</div>
                        <div className="text-xs text-muted-foreground">
                          {match.classArmName ?? 'No class arm'} · {match.structureName}
                        </div>
                      </div>
                      <Badge>{formatAmount(match.balanceAmount)} due</Badge>
                    </div>

                    <ActionForm
                      action={recordPaymentAction2}
                      submitLabel={`Record ${formatAmount(match.balanceAmount)} transfer`}
                      pendingLabel="Recording"
                      successText="Transfer recorded and receipt issued."
                      size="sm"
                      className="mt-3"
                    >
                      <input type="hidden" name="invoiceId" value={match.invoiceId} />
                      <input type="hidden" name="paymentMethod" value="bank_transfer" />
                      <input type="hidden" name="reference" value={transferReference} />
                      <input type="hidden" name="amountPaid" value={match.balanceAmount} />
                    </ActionForm>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </section>

        {/* ------------------------------------------------------------ payments */}
        <section className="pt-6 border-t">
          <h3 className="font-medium mb-3">Record payment</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Enter how much was received. It is allocated across the invoice&apos;s unpaid fee
            heads first-come-first-served, and a receipt is issued. Anything above the balance
            stays as credit for the student&apos;s next invoice.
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
                        {invoice.studentName} — {invoice.structureName}
                        {invoice.installmentNumber > 1
                          ? ` (installment ${invoice.installmentNumber})`
                          : ''}{' '}
                        — {formatAmount(invoice.balanceAmount)} due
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

                <Field label="Paid by (optional)" htmlFor="payerName">
                  <Input
                    id="payerName"
                    name="payerName"
                    placeholder="e.g. Mrs. Ngozi Eze"
                  />
                </Field>

                <Field
                  label="Reference (optional)"
                  htmlFor="reference"
                  hint="Teller number, cheque number or transfer reference."
                >
                  <Input id="reference" name="reference" placeholder="e.g. TRF/004521" />
                </Field>
              </section>
            </ActionForm>
          )}
        </section>
      </div>
    </Card>
  )
}
