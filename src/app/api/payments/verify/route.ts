import { NextResponse } from 'next/server'

import { db } from '@/db'
import { payments, receipts, feeCategories, users } from '@/db/schema'
import { and, desc, eq } from 'drizzle-orm'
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
        .select({
          id: payments.id,
          studentId: payments.studentId,
          amount: payments.amount,
          feeCategoryId: payments.feeCategoryId,
        })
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

      // Mark payment as successful
      await db
        .update(payments)
        .set({
          status: 'success',
          paidAmount: result.amount ?? payment.amount,
          paymentDate: new Date(),
          transactionId: result.transactionId,
          providerPayload: result.raw,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id))

      // Auto-generate a receipt for the successful payment
      const [lastReceipt] = await db
        .select({ receiptNumber: receipts.receiptNumber })
        .from(receipts)
        .where(eq(receipts.schoolId, tenant.id))
        .orderBy(desc(receipts.receiptNumber))
        .limit(1)

      const nextReceiptNumber = lastReceipt?.receiptNumber
        ? String(Number(lastReceipt.receiptNumber) + 1).padStart(6, '0')
        : '000001'

      // Get fee category name for the receipt description
      let description = 'School fees'
      if (payment.feeCategoryId) {
        const [feeCategory] = await db
          .select({ name: feeCategories.name })
          .from(feeCategories)
          .where(eq(feeCategories.id, payment.feeCategoryId))
          .limit(1)
        if (feeCategory) description = feeCategory.name
      }

      await db.insert(receipts).values(
        {
          schoolId: tenant.id,
          paymentId: payment.id,
          receiptNumber: nextReceiptNumber,
          studentId: payment.studentId,
          amount: result.amount ?? payment.amount,
          currency: 'NGN',
          paymentMethod: 'paystack',
          receivedBy: user.id,
          description,
          paymentDate: new Date(),
        }
      )

      return NextResponse.json({
        ok: true,
        status: 'success',
        amount: result.amount,
        reference: result.reference,
        receiptNumber: nextReceiptNumber,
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