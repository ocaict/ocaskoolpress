import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { requireParentTenant } from '@/lib/tenant'

import { listFeeAccounts } from './actions'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: pageTitle('School fees'),
}

/** Integer kobo → "₦1,234.56". */
const formatAmount = (kobo: number): string =>
  `₦${(kobo / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const formatDate = (value: Date | null): string =>
  value
    ? new Date(value).toLocaleDateString('en-NG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—'

const methodLabel = (method: string): string =>
  ({
    cash: 'Cash',
    bank_transfer: 'Bank transfer',
    pos: 'POS',
    cheque: 'Cheque',
    paystack: 'Paystack',
  })[method] ?? method

export default async function ParentFeesPage() {
  const { tenant } = await requireParentTenant()
  const accounts = await listFeeAccounts()

  return (
    <Card>
      <CardHeader title="School fees" subtitle={tenant.name} />
      <div className="p-5 space-y-6">
        <p className="text-sm text-muted-foreground">
          What is owed, what has been paid, and every receipt issued for the students on your
          account.
        </p>

        {accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No students found for this school yet.
          </p>
        ) : (
          accounts.map((account) => (
            <section key={account.studentId} className="rounded-md bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-medium">{account.studentName}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{formatAmount(account.billed)} billed</Badge>
                  <Badge>{formatAmount(account.paid)} paid</Badge>
                  <Badge className={account.balance > 0 ? 'text-danger' : undefined}>
                    {formatAmount(account.balance)} owed
                  </Badge>
                </div>
              </div>

              {account.dvaAccountNumber && (
                <div className="mt-4 rounded-md bg-surface/50 p-3 border border-green-100">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge tone="live" className="text-[10px] px-2 py-1">
                      DVA Account
                    </Badge>
                    <span className="text-xs font-mono text-muted">
                      Transfer fees to:
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium">{account.dvaAccountNumber}</span>
                    <span className="text-xs text-muted">
                      {account.dvaBankName} ({account.dvaBankCode})
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Pay fees directly to this account. Transfers are matched
                    automatically.
                  </p>
                </div>
              )}

              <div className="mt-4">
                <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Invoices
                </h4>
                {account.invoices.length === 0 ? (
                  <p className="mt-1 text-sm text-muted-foreground">No invoice yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {account.invoices.map((invoice) => (
                      <div
                        key={invoice.id}
                        className="rounded-md border border-border bg-background px-3 py-2"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-medium">{invoice.structureName}</div>
                          <Badge>{invoice.status}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {invoice.installmentNumber > 1
                            ? `Installment ${invoice.installmentNumber} · `
                            : ''}
                          due {formatDate(invoice.dueDate)}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm tabular-nums">
                          <span>Total {formatAmount(invoice.totalAmount)}</span>
                          <span>Paid {formatAmount(invoice.paidAmount)}</span>
                          <span>Balance {formatAmount(invoice.balanceAmount)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4">
                <h4 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Receipts
                </h4>
                {account.receipts.length === 0 ? (
                  <p className="mt-1 text-sm text-muted-foreground">No payment yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {account.receipts.map((receipt) => (
                      <div
                        key={receipt.id}
                        className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2"
                      >
                        <div>
                          <div className="font-medium">#{receipt.receiptNumber}</div>
                          <div className="text-xs text-muted-foreground">
                            {formatDate(receipt.paymentDate)} ·{' '}
                            {methodLabel(receipt.paymentMethod)}
                            {receipt.description ? ` · ${receipt.description}` : ''}
                          </div>
                        </div>
                        <Badge>{formatAmount(receipt.amount)}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ))
        )}
      </div>
    </Card>
  )
}
