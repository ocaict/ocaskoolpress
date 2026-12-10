'use server'

import { db } from '@/db'
import { payments, receipts, feeCategories, users } from '@/db/schema'
import { asc, desc, eq, and } from 'drizzle-orm'
import { requireParentTenant } from '@/lib/tenant'
import { ownedBySchool } from '@/lib/repository'
import { getPaymentProvider } from '@/lib/payments'
import {
  ensureGuardianLinks,
  isGuardianOfStudent,
  listGuardianStudents,
} from '@/lib/guardians'
import type { SetupState } from '@/app/dashboard/setup/setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const readInt = (formData: FormData, key: string): number => {
  const parsed = Number.parseInt(read(formData, key), 10)
  return Number.isNaN(parsed) ? Number.NaN : parsed
}

export async function listParentStudents(): Promise<{
  id: string
  name: string
  email: string
  role: string
}[]> {
  const { user, tenant } = await requireParentTenant()
  await ensureGuardianLinks(tenant, user.id)
  const students = await listGuardianStudents(tenant, user.id)
  return students.map((student) => ({ ...student, role: 'student' }))
}

export async function listUnpaidFeeCategories(): Promise<{
  id: string
  name: string
  billingCycle: string
  amount: number
  isActive: boolean
}[]> {
  const { tenant } = await requireParentTenant()
  return db
    .select({
      id: feeCategories.id,
      name: feeCategories.name,
      billingCycle: feeCategories.billingCycle,
      amount: feeCategories.amount,
      isActive: feeCategories.isActive,
    })
    .from(feeCategories)
    .where(and(eq(feeCategories.schoolId, tenant.id), eq(feeCategories.isActive, true)))
    .orderBy(asc(feeCategories.name))
}

export async function listStudentPayments(
  studentId: string
): Promise<{
  feeCategoryId: string | null
  feeCategoryName: string
  amount: number
  paidAmount: number
  status: string
}[]> {
  const { user, tenant } = await requireParentTenant()
  if (!(await isGuardianOfStudent(tenant, user.id, studentId))) return []

  return db
    .select({
      feeCategoryId: payments.feeCategoryId,
      feeCategoryName: feeCategories.name,
      amount: feeCategories.amount,
      paidAmount: payments.paidAmount,
      status: payments.status,
    })
    .from(payments)
    .innerJoin(feeCategories, eq(feeCategories.id, payments.feeCategoryId))
    .where(and(
      eq(payments.studentId, studentId),
      eq(payments.schoolId, tenant.id),
      eq(payments.status, 'pending')
    ))
    .orderBy(asc(feeCategories.name))
}

export async function initializePaymentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { user, tenant } = await requireParentTenant()

  const studentId = read(formData, 'studentId')
  const feeCategoryId = read(formData, 'feeCategoryId')
  const amount = readInt(formData, 'amountPaid')

  const errors: Record<string, string> = {}

  if (!studentId) errors.studentId = 'Select a student.'
  if (!feeCategoryId) errors.feeCategoryId = 'Select a fee category.'
  if (!amount || amount < 1) errors.amount = 'Enter a valid amount (in kobo).'

  if (Object.keys(errors).length > 0) {
    return { errors, done: previous.done }
  }

  // A parent may only pay for a child linked to their account.
  if (!(await isGuardianOfStudent(tenant, user.id, studentId))) {
    return { errors: { _form: 'That student is not linked to your account.' }, done: previous.done }
  }

  // Verify fee category belongs to this school
  const [feeCategory] = await db
    .select({ id: feeCategories.id, amount: feeCategories.amount })
    .from(feeCategories)
    .where(and(eq(feeCategories.id, feeCategoryId), eq(feeCategories.schoolId, tenant.id)))
    .limit(1)

  if (!feeCategory) {
    return { errors: { _form: 'Invalid fee category for this school.' }, done: previous.done }
  }

  // Verify student belongs to this school
  const [student] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, studentId), eq(users.schoolId, tenant.id)))
    .limit(1)

  if (!student) {
    return { errors: { _form: 'Invalid student for this school.' }, done: previous.done }
  }

  // Check if there's already a pending payment for this student + fee category
  const [existing] = await db
    .select({ id: payments.id, paidAmount: payments.paidAmount })
    .from(payments)
    .where(and(
      eq(payments.studentId, studentId),
      eq(payments.feeCategoryId, feeCategoryId),
      eq(payments.schoolId, tenant.id),
      eq(payments.status, 'pending')
    ))
    .limit(1)

  const reference = `parent_pay_${tenant.id}_${studentId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

  if (existing) {
    // Use existing pending payment
    const provider = getPaymentProvider()
    const result = await provider.initializePayment({
      amount: existing.paidAmount === 0 ? amount : existing.paidAmount,
      reference,
      email: user.email,
      callbackUrl: `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/parent/payment/callback?reference=${reference}`,
      subaccountCode: undefined,
      metadata: {
        paymentId: existing.id,
        schoolId: tenant.id,
        studentId,
        feeCategoryId,
        parentEmail: user.email,
      },
    })

    if (!result.ok) {
      return {
        errors: { _form: result.error ?? 'Failed to initialize payment.' },
        done: previous.done,
      }
    }

    return {
      ok: true,
      done: previous.done + 1,
      message: 'Payment initialized. You will be redirected to Paystack.',
      authorizationUrl: result.authorizationUrl,
      accessCode: result.accessCode,
      reference,
      errors: {},
    }
  } else {
    // Create new pending payment record
    const [payment] = await db
      .insert(payments).values(
        ownedBySchool(tenant, {
          studentId,
          feeCategoryId,
          amount: feeCategory.amount,
          paidAmount: 0,
          status: 'pending',
          provider: 'paystack',
        })
      )
      .returning({ id: payments.id })

    const provider = getPaymentProvider()
    const result = await provider.initializePayment({
      amount,
      reference,
      email: user.email,
      callbackUrl: `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/parent/payment/callback?reference=${reference}`,
      subaccountCode: undefined,
      metadata: {
        paymentId: payment.id,
        schoolId: tenant.id,
        studentId,
        feeCategoryId,
        parentEmail: user.email,
      },
    })

    if (!result.ok) {
      // Mark payment as failed
      await db
        .update(payments)
        .set({ status: 'failed', updatedAt: new Date() })
        .where(eq(payments.id, payment.id))

      return {
        errors: { _form: result.error ?? 'Failed to initialize payment.' },
        done: previous.done,
      }
    }

    return {
      ok: true,
      done: previous.done + 1,
      message: 'Payment initialized. You will be redirected to Paystack.',
      authorizationUrl: result.authorizationUrl,
      accessCode: result.accessCode,
      reference,
      errors: {},
    }
  }
}

export async function verifyPaymentAction(
  reference: string
): Promise<{
  ok: boolean
  status: 'success' | 'failed' | 'abandoned' | 'pending'
  amount?: number
  reference?: string
  error?: string
  receiptNumber?: string
}> {
  try {
    const provider = getPaymentProvider()
    const result = await provider.verifyPayment(reference)

    if (result.ok && result.status === 'success') {
      // Update payment record
      const [payment] = await db
        .select({
          id: payments.id,
          studentId: payments.studentId,
          amount: payments.amount,
          feeCategoryId: payments.feeCategoryId,
          schoolId: payments.schoolId,
        })
        .from(payments)
        .where(eq(payments.providerRef, reference))
        .limit(1)

      if (payment) {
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
          .where(eq(receipts.schoolId, payment.schoolId))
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

        await db.insert(receipts).values({
          schoolId: payment.schoolId,
          paymentId: payment.id,
          receiptNumber: nextReceiptNumber,
          studentId: payment.studentId,
          amount: result.amount ?? payment.amount,
          currency: 'NGN',
          paymentMethod: 'paystack',
          receivedBy: payment.studentId, // paid by the student/parent
          description,
          paymentDate: new Date(),
        })
      }
    }

    return {
      ok: result.ok,
      status: result.status,
      amount: result.amount,
      reference: result.reference,
      error: result.error,
    }
  } catch (error) {
    return {
      ok: false,
      status: 'failed',
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}