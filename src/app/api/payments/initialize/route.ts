import { NextResponse } from 'next/server'
import { headers } from 'next/headers'

import { db } from '@/db'
import { payments, feeCategories, schools } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { requireUserTenant } from '@/lib/tenant'
import { getPaymentProvider } from '@/lib/payments'
import { ownedBySchool } from '@/lib/repository'

export async function POST(request: Request) {
  try {
    const { user, tenant } = await requireUserTenant()

    const body = await request.json()
    const { studentId, feeCategoryId, amount } = body

    if (!studentId || !feeCategoryId || !amount) {
      return NextResponse.json(
        { error: 'Missing required fields: studentId, feeCategoryId, amount' },
        { status: 400 }
      )
    }

    // Verify fee category belongs to this school
    const [feeCategory] = await db
      .select()
      .from(feeCategories)
      .where(and(eq(feeCategories.id, feeCategoryId), eq(feeCategories.schoolId, tenant.id)))
      .limit(1)

    if (!feeCategory) {
      return NextResponse.json({ error: 'Invalid fee category' }, { status: 404 })
    }

    // Verify student belongs to this school
    const [student] = await db
      .select({ id: schools.id })
      .from(schools)
      .where(eq(schools.id, tenant.id))
      .limit(1)

    if (!student) {
      return NextResponse.json({ error: 'Invalid tenant' }, { status: 404 })
    }

    const reference = `pay_${tenant.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

    // Create pending payment record
    const [payment] = await db
      .insert(payments)
      .values(
        ownedBySchool(tenant, {
          studentId,
          feeCategoryId,
          amount: feeCategory.amount,
          paidAmount: 0,
          status: 'pending',
          provider: 'paystack',
          providerRef: reference,
        })
      )
      .returning({ id: payments.id })

    const provider = getPaymentProvider()
    const result = await provider.initializePayment({
      amount,
      reference,
      email: user.email,
      callbackUrl: `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/api/payments/verify?reference=${reference}`,
      subaccountCode: tenant.paystackSubaccountCode ?? undefined,
      metadata: {
        paymentId: payment.id,
        schoolId: tenant.id,
        studentId,
        feeCategoryId,
      },
    })

    if (!result.ok) {
      // Mark payment as failed
      await db
        .update(payments)
        .set({ status: 'failed', updatedAt: new Date() })
        .where(eq(payments.id, payment.id))

      return NextResponse.json({ error: result.error }, { status: 500 })
    }

    return NextResponse.json({
      authorizationUrl: result.authorizationUrl,
      accessCode: result.accessCode,
      reference,
    })
  } catch (error) {
    console.error('Payment initialization error:', error)
    return NextResponse.json(
      { error: 'Failed to initialize payment' },
      { status: 500 }
    )
  }
}