import { NextResponse } from 'next/server'

import { db } from '@/db'
import { payments } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { getPaymentProvider } from '@/lib/payments'
import { requireParentTenant } from '@/lib/tenant'
import { isGuardianOfStudent } from '@/lib/guardians'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const reference = searchParams.get('reference')

  if (!reference) {
    return NextResponse.json({ error: 'Missing reference' }, { status: 400 })
  }

  // A payment reference is not a secret: it must not let one parent confirm or
  // read another family's transaction.
  const { user, tenant } = await requireParentTenant()

  try {
    const provider = getPaymentProvider()
    const result = await provider.verifyPayment(reference)

    if (result.ok && result.status === 'success') {
      const [payment] = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.providerRef, reference),
            eq(payments.schoolId, tenant.id)
          )
        )
        .limit(1)

      if (!payment || !(await isGuardianOfStudent(tenant, user.id, payment.studentId))) {
        return NextResponse.json({ error: 'Payment not found' }, { status: 404 })
      }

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