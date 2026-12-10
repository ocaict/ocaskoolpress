import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'

import { pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { requireParentTenant } from '@/lib/tenant'
import { verifyPaymentAction } from '@/app/parent/checkout/actions'

export const metadata: Metadata = {
  title: pageTitle('Payment status'),
}

export const dynamic = 'force-dynamic'

export default async function PaymentCallbackPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>
}) {
  const { tenant } = await requireParentTenant()
  const { reference } = await searchParams

  if (!reference) {
    notFound()
  }

  const result = await verifyPaymentAction(reference)

  if (!result.ok || result.status !== 'success') {
    return (
      <Card>
        <CardHeader title="Payment failed" subtitle={tenant.name} />
        <div className="p-5 space-y-4">
          <p className="text-sm text-muted-foreground">
            We could not confirm your payment. This can happen if the payment
            was cancelled or failed on Paystack.
          </p>
          {result.error && (
            <p className="text-xs text-danger">{result.error}</p>
          )}
          <Link
            href="/parent/checkout"
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-[13px] font-medium text-white shadow-sm hover:bg-ink/90"
          >
            Try again
          </Link>
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader title="Payment successful" subtitle={tenant.name} />
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-medium text-ink">Payment confirmed</h3>
            <p className="text-xs text-muted-foreground">
              Your payment has been verified and a receipt has been issued.
            </p>
          </div>
          <Badge tone="live">Paid</Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="p-3 rounded-md bg-surface">
            <p className="text-xs text-muted-foreground">Amount</p>
            <p className="font-medium text-ink">
              ₦{((result.amount ?? 0) / 100).toLocaleString('en-NG', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>
          </div>
          <div className="p-3 rounded-md bg-surface">
            <p className="text-xs text-muted-foreground">Reference</p>
            <p className="text-xs font-mono text-muted">{result.reference}</p>
          </div>
        </div>

        <div className="flex gap-3">
          <Link
            href="/parent/fees"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-3 py-2 text-[13px] font-medium text-white shadow-sm hover:bg-ink/90"
          >
            View my fees
          </Link>
          <Link
            href="/parent/students"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[13px] font-medium text-ink hover:bg-ink/5"
          >
            My students
          </Link>
        </div>
      </div>
    </Card>
  )
}
