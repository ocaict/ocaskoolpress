import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { pageTitle } from '@/brand'
import { requireUserTenant } from '@/lib/tenant'
import { isGuardianOfStudent } from '@/lib/guardians'

import { getReceipt } from '@/app/dashboard/setup/fees/actions'
import { PrintButton } from './print-button'

export const metadata: Metadata = {
  title: pageTitle('Receipt'),
}

export const dynamic = 'force-dynamic'

/** Integer kobo → "₦1,234.56". No floats in the money path. */
const formatAmount = (kobo: number): string =>
  `₦${(kobo / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const formatDate = (date: Date): string =>
  new Date(date).toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

/**
 * A printable receipt. Deliberately outside the dashboard shell so what prints
 * is the receipt alone; "Save as PDF" in the browser dialog produces the file.
 */
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ receiptId: string }>
}) {
  const { receiptId } = await params
  const { user, tenant } = await requireUserTenant()
  const receipt = await getReceipt(tenant, receiptId)

  if (!receipt) notFound()

  const isAdmin = user.role === 'admin' || user.role === 'super_admin'
  const isParent = user.role === 'parent'
  if (!isAdmin && !(isParent && (await isGuardianOfStudent(tenant, user.id, receipt.studentId)))) {
    notFound()
  }

  const schoolAddress =
    typeof tenant.settings?.address === 'string' ? tenant.settings.address : null

  const rows: { label: string; value: string }[] = [
    { label: 'Student', value: receipt.studentName },
    { label: 'Fee', value: receipt.description ?? 'School fees' },
    { label: 'Payment method', value: receipt.paymentMethodLabel },
    { label: 'Paid by', value: receipt.payerName ?? '—' },
    { label: 'Reference', value: receipt.reference ?? '—' },
    { label: 'Received by', value: receipt.receivedByName ?? '—' },
  ]

  return (
    <div className="min-h-dvh bg-canvas px-4 py-8 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3 print:hidden">
          <Link
            href={isAdmin ? '/dashboard/setup/fees' : '/parent/fees'}
            className="text-[13px] font-medium text-muted hover:text-ink"
          >
            ← Back to {isAdmin ? 'fees' : 'school fees'}
          </Link>
          <PrintButton />
        </div>

        <article className="rounded-xl border border-line bg-white p-8 text-ink shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <header className="flex items-start justify-between gap-6 border-b border-line pb-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">{tenant.name}</h1>
              {schoolAddress ? (
                <p className="mt-1 text-[13px] text-muted">{schoolAddress}</p>
              ) : null}
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                Receipt
              </p>
              <p className="text-lg font-semibold tabular-nums">#{receipt.receiptNumber}</p>
              <p className="text-[13px] text-muted">{formatDate(receipt.paymentDate)}</p>
            </div>
          </header>

          <div className="mt-6 rounded-lg bg-canvas px-4 py-5 print:bg-white print:px-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
              Amount received
            </p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">
              {formatAmount(receipt.amount)}
            </p>
          </div>

          <dl className="mt-6 divide-y divide-line">
            {rows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-6 py-2.5">
                <dt className="text-[13px] text-muted">{row.label}</dt>
                <dd className="text-right text-sm font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>

          <footer className="mt-8 border-t border-line pt-4 text-[11px] leading-relaxed text-muted">
            <p>
              Receipt {receipt.receiptNumber} for {receipt.studentEmail}. Keep this copy; it is
              proof of payment.
            </p>
          </footer>
        </article>
      </div>
    </div>
  )
}
