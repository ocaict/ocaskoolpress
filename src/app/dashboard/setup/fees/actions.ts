'use server'

import {
  feeCategories,
  payments,
  users,
} from '@/db/schema'
import { db } from '@/db'
import { and, eq, sql, asc, desc, inArray } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import { inSchool, ownedBySchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const readInt = (formData: FormData, key: string): number => {
  const parsed = Number.parseInt(read(formData, key), 10)
  return Number.isNaN(parsed) ? Number.NaN : parsed
}

const succeeded = (previous: SetupState): SetupState => ({
  errors: {},
  ok: true,
  done: previous.done + 1,
})

const failed = (previous: SetupState, errors: Record<string, string>): SetupState => ({
  errors,
  done: previous.done,
})

/* ---------------------------------------------------------------- fee categories */

export async function addFeeCategoryAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await createFeeCategory(tenant, {
    name: read(formData, 'name'),
    billingCycle: read(formData, 'billingCycle'),
    amount: readInt(formData, 'amount'),
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function listFeeCategories(tenant: Tenant): Promise<{
  id: string
  name: string
  billingCycle: string
  amount: number
  isActive: boolean
}[]> {
  return await db
    .select({
      id: feeCategories.id,
      name: feeCategories.name,
      billingCycle: feeCategories.billingCycle,
      amount: feeCategories.amount,
      isActive: feeCategories.isActive,
    })
    .from(feeCategories)
    .where(inSchool(feeCategories, tenant))
    .orderBy(asc(feeCategories.name))
}

/* ---------------------------------------------------------------- payments */

export async function recordPaymentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const studentId = read(formData, 'studentId')
  const feeCategoryId = read(formData, 'feeCategoryId')
  const amountPaid = readInt(formData, 'amountPaid')

  const result = await recordPayment(tenant, {
    studentId,
    feeCategoryId,
    amountPaid,
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function listPayments(tenant: Tenant): Promise<{
  id: string
  studentId: string
  studentName: string
  feeCategoryId: string
  feeCategoryName: string
  amount: number
  paidAmount: number
  status: string
  paymentDate: string | null
  transactionId: string | null
}[]> {
  const rows = await db
    .select({
      id: payments.id,
      studentId: payments.studentId,
      studentName: users.name,
      feeCategoryId: payments.feeCategoryId,
      feeCategoryName: feeCategories.name,
      amount: payments.amount,
      paidAmount: payments.paidAmount,
      status: payments.status,
      paymentDate: payments.paymentDate,
      transactionId: payments.transactionId,
    })
    .from(payments)
    .innerJoin(feeCategories, eq(feeCategories.id, payments.feeCategoryId))
    .innerJoin(users, eq(users.id, payments.studentId))
    .where(inSchool(feeCategories, tenant))
    .orderBy(desc(payments.createdAt))

  return rows.map((row) => ({
    id: row.id as string,
    studentId: row.studentId as string,
    studentName: row.studentName as string,
    feeCategoryId: row.feeCategoryId as string,
    feeCategoryName: row.feeCategoryName as string,
    amount: row.amount as number,
    paidAmount: row.paidAmount as number,
    status: row.status as string,
    paymentDate: row.paymentDate ? row.paymentDate.toString() : null,
    transactionId: row.transactionId as string | null,
  }))
}

export async function listStudents(tenant: Tenant): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(inSchool(users, tenant), eq(users.role, 'student')))
    .orderBy(asc(users.name))
}

async function createFeeCategory(
  tenant: Tenant,
  input: { name: string; billingCycle: string; amount: number }
): Promise<{ ok: boolean; errors: Record<string, string> }> {
  const errors: Record<string, string> = {}

  const name = input.name.trim()
  if (name.length < 2 || name.length > 60) errors.name = 'Enter a fee category name.'

  const billingCycle = input.billingCycle.trim()
  const validCycles = ['per_term', 'per_annum', 'one_off']
  if (!validCycles.includes(billingCycle)) errors.billingCycle = 'Choose per_term, per_annum, or one_off.'

  const amount = input.amount
  if (!Number.isInteger(amount) || amount < 1) errors.amount = 'Amount must be a positive number (in kobo).'

  const [existing] = await db
    .select({ id: feeCategories.id })
    .from(feeCategories)
    .where(and(eq(feeCategories.name, name), inSchool(feeCategories, tenant)))
    .limit(1)

  if (existing) return { ok: false, errors: { name: 'That fee category already exists.' } }

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  await db.insert(feeCategories).values(
    ownedBySchool(tenant, {
      name,
      billingCycle,
      amount,
    })
  )

  return { ok: true, errors: {} }
}

async function recordPayment(
  tenant: Tenant,
  input: { studentId: string; feeCategoryId: string; amountPaid: number }
): Promise<{ ok: boolean; errors: Record<string, string> }> {
  const errors: Record<string, string> = {}

  if (!input.studentId) errors.studentId = 'Select a student.'
  if (!input.feeCategoryId) errors.feeCategoryId = 'Select a fee category.'

  const amountPaid = input.amountPaid
  if (!Number.isInteger(amountPaid) || amountPaid < 0) errors.amountPaid = 'Amount paid must be a non-negative number (in kobo).'

  // Verify the fee category belongs to this school
  const [feeCategory] = await db
    .select({ id: feeCategories.id, amount: feeCategories.amount })
    .from(feeCategories)
    .where(and(eq(feeCategories.id, input.feeCategoryId), inSchool(feeCategories, tenant)))
    .limit(1)

  if (!feeCategory) errors.feeCategoryId = 'Invalid fee category for this school.'

  // Verify the student belongs to this school
  const [student] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, input.studentId), inSchool(users, tenant)))
    .limit(1)

  if (!student) errors.studentId = 'Invalid student for this school.'

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  // Check if a payment record already exists for this student + fee category
  const [existing] = await db
    .select({ id: payments.id })
    .from(payments)
    .innerJoin(feeCategories, eq(feeCategories.id, payments.feeCategoryId))
    .where(and(
      eq(payments.studentId, input.studentId),
      eq(payments.feeCategoryId, input.feeCategoryId),
      inSchool(feeCategories, tenant)
    ))
    .limit(1)

  if (existing) {
    // Update existing record
    await db
      .update(payments)
      .set({
        paidAmount: sql`${payments.paidAmount} + ${amountPaid}`,
        paymentDate: new Date(),
        status: amountPaid > 0 ? 'paid' : 'pending',
        updatedAt: new Date(),
      })
      .where(eq(payments.id, existing.id))
  } else {
    // Create new record
    await db.insert(payments).values(
      ownedBySchool(tenant, {
        studentId: input.studentId,
        feeCategoryId: input.feeCategoryId,
        amount: feeCategory!.amount,
        paidAmount: amountPaid,
        status: amountPaid > 0 ? 'paid' : 'pending',
        provider: 'cash',
      })
    )
  }

  return { ok: true, errors: {} }
}