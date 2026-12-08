import { NextResponse } from 'next/server'

import { db } from '@/db'
import { payments } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { getPaymentProvider } from '@/lib/payments'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const reference = searchParams.get('reference')

  if (!reference) {
    return NextResponse.json({ error: 'Missing reference' }, { status: 400 })
  }

  try {
    const provider = getPaymentProvider()
    const result = await provider.verifyPayment(reference)

    if (result.ok && result.status === 'success') {
      // Update payment record
      const [payment] = await db
        .select()
        .from(payments)
        .where(eq(payments.providerRef, reference))
        .limit(1)

      if (payment) {
        await db
          .update(payments)
          .set({
            status: 'success',
            paidAmount: result.amount ?? payment.paidAmount,
            paymentDate: new Date(),
            transactionId: result.transactionId,
            providerPayload: result.raw,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id))
      }

      return NextResponse.json({
        ok: true,
        status: 'success',
        amount: result.amount,
        reference: result.reference,
      })
    }

    return NextResponse.json({
      ok: false,
      status: result.status,
      error: result.error,
    })
  } catch (error) {
    console.error('Payment verification error:', error)
    return NextResponse.json(
      { error: 'Failed to verify payment' },
      { status: 500 }
    )
  }
}