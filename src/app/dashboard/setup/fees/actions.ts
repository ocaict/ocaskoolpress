'use server'

import {
  academicTerms,
  classArms,
  feeCategories,
  feeHeads,
  feeStructures,
  feeStructureItems,
  invoices,
  invoiceItems,
  paymentAllocations,
  feeAdjustments,
  discounts,
  receipts,
  users,
  payments,
} from '@/db/schema'
import { db } from '@/db'
import type { Database } from '@/db'
import { and, eq, sql, asc, desc, gte, ilike, inArray, isNotNull, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { requireAdminTenant } from '@/lib/tenant'
import { writeAuditLog } from '@/lib/audit'
import { inSchool, ownedBySchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'

/** The transaction handle drizzle hands to `db.transaction`. */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const DEFAULT_DUE_DAYS = 30

/** Integer kobo → "₦1,234.56"." */
const naira = (kobo: number): string =>
  `₦${(kobo / 100).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const sumKobo = (values: number[]): number => values.reduce((sum, value) => sum + value, 0)

/**
 * Split `amount` into `count` parts with integer maths only. The parts always
 * add back up to the original: no kobo is invented and none is lost.
 */
const splitAmount = (amount: number, count: number): number[] =>
  Array.from(
    { length: count },
    (_, index) => Math.floor((amount * (index + 1)) / count) - Math.floor((amount * index) / count)
  )

/** Spread `total` across `weights` in the same integer-exact way. */
const distributeAmount = (total: number, weights: number[]): number[] => {
  const weightSum = sumKobo(weights)
  if (total <= 0 || weightSum <= 0) return weights.map(() => 0)

  let running = 0
  let assigned = 0

  return weights.map((weight, index) => {
    running += weight
    const target = index === weights.length - 1 ? total : Math.floor((total * running) / weightSum)
    const share = target - assigned
    assigned = target
    return share
  })
}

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

/* ---------------------------------------------------------------- fee heads */

/** Create a new fee head (e.g. "Tuition", "Bus", "Books", "Uniform"). */
export async function createFeeHead(
  tenant: Tenant,
  data: { name: string; description?: string }
): Promise<{ ok: boolean; errors: Record<string, string> }> {
  const errors: Record<string, string> = {}
  const name = data.name.trim()
  if (name.length < 2 || name.length > 60) errors.name = 'Enter a fee head name.'

  const [existing] = await db
    .select({ id: feeHeads.id })
    .from(feeHeads)
    .where(and(eq(feeHeads.schoolId, tenant.id), eq(feeHeads.name, name)))
    .limit(1)

  if (existing) return { ok: false, errors: { name: 'A fee head with this name already exists.' } }

  await db.insert(feeHeads).values(
    ownedBySchool(tenant, {
      name,
      description: data.description,
      isActive: true,
    })
  )

  return { ok: true, errors: {} }
}

/** Form entry point for adding a fee head. */
export async function addFeeHeadAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await createFeeHead(tenant, {
    name: read(formData, 'name'),
    description: read(formData, 'description').trim() || undefined,
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

/** List all fee heads for a school. */
export async function listFeeHeads(tenant: Tenant): Promise<{
  id: string
  name: string
  description: string | null
  isActive: boolean
}[]> {
  return await db
    .select({
      id: feeHeads.id,
      name: feeHeads.name,
      description: feeHeads.description,
      isActive: feeHeads.isActive,
    })
    .from(feeHeads)
    .where(inSchool(feeHeads, tenant))
    .orderBy(asc(feeHeads.name))
}

/* ---------------------------------------------------------------- fee structures */

/** Create a fee structure for a class arm + academic term. */
export async function createFeeStructureAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const classArmId = read(formData, 'classArmId')
  const academicTermId = read(formData, 'academicTermId')

  if (!classArmId) {
    return failed(previous, { classArmId: 'Select a class arm.' })
  }
  if (!academicTermId) {
    return failed(previous, { academicTermId: 'Select an academic term.' })
  }

  // A term bills at most once a month, so 12 is already generous.
  const requestedCount = readInt(formData, 'installmentCount')
  const installmentCount =
    Number.isInteger(requestedCount) && requestedCount >= 1 && requestedCount <= 12
      ? requestedCount
      : 1

  const requestedInterval = readInt(formData, 'installmentIntervalDays')
  const installmentIntervalDays =
    Number.isInteger(requestedInterval) && requestedInterval >= 1 && requestedInterval <= 365
      ? requestedInterval
      : DEFAULT_DUE_DAYS

  // Check for existing structure with same slotKey
  const [existing] = await db
    .select({ id: feeStructures.id })
    .from(feeStructures)
    .where(
      and(
        eq(feeStructures.schoolId, tenant.id),
        eq(feeStructures.classArmId, classArmId),
        eq(feeStructures.academicTermId, academicTermId)
      )
    )
    .limit(1)

  if (existing) {
    return failed(previous, {
      classArmId: 'A fee structure already exists for this class arm and term.',
    })
  }

  const [arm] = await db
    .select({ name: classArms.name })
    .from(classArms)
    .where(and(eq(classArms.id, classArmId), eq(classArms.schoolId, tenant.id)))
    .limit(1)

  const [term] = await db
    .select({ session: academicTerms.session, termNumber: academicTerms.termNumber })
    .from(academicTerms)
    .where(
      and(eq(academicTerms.id, academicTermId), eq(academicTerms.schoolId, tenant.id))
    )
    .limit(1)

  if (!arm) return failed(previous, { classArmId: 'That class arm does not exist.' })
  if (!term) return failed(previous, { academicTermId: 'That academic term does not exist.' })

  await db.insert(feeStructures).values(
    ownedBySchool(tenant, {
      name: `${arm.name} — ${term.session} Term ${term.termNumber}`,
      classArmId,
      academicTermId,
      installmentCount,
      installmentIntervalDays,
    })
  )

  return succeeded(previous)
}

/** List all fee structures for a school, with readable arm/term labels. */
export async function listFeeStructures(tenant: Tenant): Promise<{
  id: string
  name: string
  classArmId: string
  classArmName: string | null
  academicTermId: string
  termLabel: string | null
  installmentCount: number
  installmentIntervalDays: number
  isActive: boolean
}[]> {
  const rows = await db
    .select({
      id: feeStructures.id,
      name: feeStructures.name,
      classArmId: feeStructures.classArmId,
      classArmName: classArms.name,
      academicTermId: feeStructures.academicTermId,
      installmentCount: feeStructures.installmentCount,
      installmentIntervalDays: feeStructures.installmentIntervalDays,
      termSession: academicTerms.session,
      termNumber: academicTerms.termNumber,
      isActive: feeStructures.isActive,
    })
    .from(feeStructures)
    .leftJoin(classArms, eq(classArms.id, feeStructures.classArmId))
    .leftJoin(academicTerms, eq(academicTerms.id, feeStructures.academicTermId))
    .where(inSchool(feeStructures, tenant))
    .orderBy(desc(feeStructures.createdAt))

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    classArmId: row.classArmId,
    classArmName: row.classArmName,
    academicTermId: row.academicTermId,
    termLabel: row.termSession ? `${row.termSession} — Term ${row.termNumber}` : null,
    installmentCount: row.installmentCount,
    installmentIntervalDays: row.installmentIntervalDays,
    isActive: row.isActive,
  }))
}

/** List invoices with student and structure, for the payments section. */
export async function listInvoices(tenant: Tenant): Promise<{
  id: string
  studentName: string
  structureName: string
  installmentNumber: number
  totalAmount: number
  paidAmount: number
  balanceAmount: number
  status: string
}[]> {
  return await db
    .select({
      id: invoices.id,
      studentName: users.name,
      structureName: feeStructures.name,
      installmentNumber: invoices.installmentNumber,
      totalAmount: invoices.totalAmount,
      paidAmount: invoices.paidAmount,
      balanceAmount: invoices.balanceAmount,
      status: invoices.status,
    })
    .from(invoices)
    .innerJoin(users, eq(users.id, invoices.studentId))
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .where(inSchool(invoices, tenant))
    .orderBy(desc(invoices.createdAt))
}

/* ---------------------------------------------------------------- fee structure items */

/** Add a fee head + amount to a fee structure. */
export async function addFeeStructureItemAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const feeStructureId = read(formData, 'feeStructureId')
  const feeHeadId = read(formData, 'feeHeadId')
  const amount = readInt(formData, 'amount')

  if (!feeStructureId) {
    return failed(previous, { feeStructureId: 'Select a fee structure.' })
  }
  if (!feeHeadId) {
    return failed(previous, { feeHeadId: 'Select a fee head.' })
  }
  if (!amount || amount < 1) {
    return failed(previous, { amount: 'Amount must be a positive number (in kobo).' })
  }

  // Check for existing item with same slotKey (structure + fee_head)
  const [existing] = await db
    .select({ id: feeStructureItems.id })
    .from(feeStructureItems)
    .where(
      and(
        eq(feeStructureItems.schoolId, tenant.id),
        eq(feeStructureItems.feeStructureId, feeStructureId),
        eq(feeStructureItems.feeHeadId, feeHeadId)
      )
    )
    .limit(1)

  if (existing) {
    return failed(previous, {
      feeHeadId: 'This fee head is already in the selected fee structure.',
    })
  }

  const result = await db.insert(feeStructureItems).values(
    ownedBySchool(tenant, {
      feeStructureId,
      feeHeadId,
      amount,
    })
  )

  return succeeded(previous)
}

/** List all fee structure items for a structure. */
export async function listFeeStructureItems(
  tenant: Tenant,
  feeStructureId: string
): Promise<{
  id: string
  feeHeadId: string
  feeHeadName: string
  amount: number
  isActive: boolean
}[]> {
  return await db
    .select({
      id: feeStructureItems.id,
      feeHeadId: feeStructureItems.feeHeadId,
      feeHeadName: feeHeads.name,
      amount: feeStructureItems.amount,
      isActive: feeStructureItems.isActive,
    })
    .from(feeStructureItems)
    .innerJoin(feeHeads, eq(feeHeads.id, feeStructureItems.feeHeadId))
    .where(
      and(
        eq(feeStructureItems.schoolId, tenant.id),
        eq(feeStructureItems.feeStructureId, feeStructureId)
      )
    )
    .orderBy(asc(feeHeads.name))
}

/* ---------------------------------------------------------------- invoices */

/**
 * What each invoice item still owes, after every allocation recorded so far.
 * Items are returned in creation order so payments settle the oldest charge first.
 */
async function outstandingInvoiceItems(
  tx: Tx,
  tenant: Tenant,
  invoiceId: string
): Promise<{ invoiceItemId: string; due: number }[]> {
  const items = await tx
    .select({
      id: invoiceItems.id,
      amount: invoiceItems.amount,
      discountAmount: invoiceItems.discountAmount,
    })
    .from(invoiceItems)
    .where(and(eq(invoiceItems.schoolId, tenant.id), eq(invoiceItems.invoiceId, invoiceId)))
    // Items written in one transaction share a timestamp, so break the tie by id
    // to keep "oldest charge first" deterministic.
    .orderBy(asc(invoiceItems.createdAt), asc(invoiceItems.id))

  const allocatedRows = await tx
    .select({
      invoiceItemId: paymentAllocations.invoiceItemId,
      total: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(Number),
    })
    .from(paymentAllocations)
    .innerJoin(invoiceItems, eq(invoiceItems.id, paymentAllocations.invoiceItemId))
    .where(and(eq(paymentAllocations.schoolId, tenant.id), eq(invoiceItems.invoiceId, invoiceId)))
    .groupBy(paymentAllocations.invoiceItemId)

  const allocated = new Map(allocatedRows.map((row) => [row.invoiceItemId, Number(row.total)]))

  const adjustedRows = await tx
    .select({
      invoiceItemId: feeAdjustments.invoiceItemId,
      total: sql`COALESCE(SUM(${feeAdjustments.amount}), 0)`.mapWith(Number),
    })
    .from(feeAdjustments)
    .where(
      and(eq(feeAdjustments.schoolId, tenant.id), eq(feeAdjustments.invoiceId, invoiceId))
    )
    .groupBy(feeAdjustments.invoiceItemId)

  const adjusted = new Map(
    adjustedRows.map((row) => [row.invoiceItemId, Number(row.total)])
  )

  return items.map((item) => ({
    invoiceItemId: item.id,
    due: Math.max(
      0,
      item.amount - item.discountAmount - (adjusted.get(item.id) ?? 0) - (allocated.get(item.id) ?? 0)
    ),
  }))
}

/** Split an amount across invoice items, oldest first. Returns what was placed. */
async function allocateToItems(
  tx: Tx,
  tenant: Tenant,
  paymentId: string,
  amount: number,
  outstanding: { invoiceItemId: string; due: number }[]
): Promise<number> {
  let remaining = amount

  for (const item of outstanding) {
    if (remaining <= 0) break
    const allocation = Math.min(remaining, item.due)
    if (allocation <= 0) continue

    await tx.insert(paymentAllocations).values(
      ownedBySchool(tenant, {
        paymentId,
        invoiceItemId: item.invoiceItemId,
        allocatedAmount: allocation,
      })
    )
    remaining -= allocation
  }

  return amount - remaining
}

/** Rewrite an invoice's paid/balance/status from its allocation ledger. */
async function refreshInvoice(tx: Tx, tenant: Tenant, invoiceId: string): Promise<number> {
  const outstanding = await outstandingInvoiceItems(tx, tenant, invoiceId)
  const balance = sumKobo(outstanding.map((item) => item.due))

  const [itemTotals] = await tx
    .select({
      total: sql`COALESCE(SUM(${invoiceItems.amount} - ${invoiceItems.discountAmount}), 0)`.mapWith(
        Number
      ),
    })
    .from(invoiceItems)
    .where(and(eq(invoiceItems.schoolId, tenant.id), eq(invoiceItems.invoiceId, invoiceId)))

  const [adjustmentTotals] = await tx
    .select({
      total: sql`COALESCE(SUM(${feeAdjustments.amount}), 0)`.mapWith(Number),
    })
    .from(feeAdjustments)
    .where(
      and(eq(feeAdjustments.schoolId, tenant.id), eq(feeAdjustments.invoiceId, invoiceId))
    )

  const total = Math.max(0, Number(itemTotals?.total ?? 0) - Number(adjustmentTotals?.total ?? 0))

  await tx
    .update(invoices)
    .set({
      totalAmount: total,
      paidAmount: total - balance,
      balanceAmount: balance,
      status: balance === 0 ? 'paid' : 'open',
      updatedAt: new Date(),
    })
    .where(and(eq(invoices.schoolId, tenant.id), eq(invoices.id, invoiceId)))

  return balance
}

/**
 * Credit a student is carrying: money received that no invoice item has claimed.
 *
 * Only invoice-based payments count — the older fee-category payments that carry
 * no `invoiceId` are left out, so they never show up as phantom credit.
 */
async function studentCredit(tx: Tx, tenant: Tenant, studentId: string): Promise<number> {
  const [received] = await tx
    .select({ total: sql`COALESCE(SUM(${payments.paidAmount}), 0)`.mapWith(Number) })
    .from(payments)
    .where(
      and(
        eq(payments.schoolId, tenant.id),
        eq(payments.studentId, studentId),
        eq(payments.status, 'success'),
        isNotNull(payments.invoiceId)
      )
    )

  const [claimed] = await tx
    .select({
      total: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(Number),
    })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(
      and(
        eq(paymentAllocations.schoolId, tenant.id),
        eq(payments.studentId, studentId),
        isNotNull(payments.invoiceId)
      )
    )

  return Math.max(0, Number(received?.total ?? 0) - Number(claimed?.total ?? 0))
}

/**
 * Spend a student's credit on a fresh invoice.
 *
 * The money was already recorded when it came in — an overpayment left part of
 * a receipt unclaimed. So credit is claimed by pointing those existing
 * allocations at the new invoice items, never by writing a second payment (that
 * would count the same naira twice). No receipt: no money arrived today.
 */
async function applyCreditToInvoice(
  tx: Tx,
  tenant: Tenant,
  invoiceId: string,
  studentId: string
): Promise<number> {
  const credit = await studentCredit(tx, tenant, studentId)
  if (credit <= 0) return 0

  const outstanding = await outstandingInvoiceItems(tx, tenant, invoiceId)
  const owed = sumKobo(outstanding.map((item) => item.due))
  let remaining = Math.min(credit, owed)
  if (remaining <= 0) return 0

  // Oldest money first, so the earliest overpayment is the first one spent.
  const unclaimedRows = await tx
    .select({
      paymentId: payments.id,
      paid: payments.paidAmount,
      claimed: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(Number),
    })
    .from(payments)
    .leftJoin(paymentAllocations, eq(paymentAllocations.paymentId, payments.id))
    .where(
      and(
        eq(payments.schoolId, tenant.id),
        eq(payments.studentId, studentId),
        eq(payments.status, 'success'),
        isNotNull(payments.invoiceId)
      )
    )
    .groupBy(payments.id)
    .orderBy(asc(payments.paymentDate), asc(payments.createdAt))

  let applied = 0

  for (const row of unclaimedRows) {
    if (remaining <= 0) break

    let available = Number(row.paid) - Number(row.claimed)
    if (available <= 0) continue

    // Dues are decremented in place, so a second payment skips filled items.
    for (const item of outstanding) {
      if (available <= 0 || remaining <= 0) break
      const allocation = Math.min(available, remaining, item.due)
      if (allocation <= 0) continue

      await tx.insert(paymentAllocations).values(
        ownedBySchool(tenant, {
          paymentId: row.paymentId,
          invoiceItemId: item.invoiceItemId,
          allocatedAmount: allocation,
        })
      )

      item.due -= allocation
      available -= allocation
      remaining -= allocation
      applied += allocation
    }
  }

  if (applied > 0) await refreshInvoice(tx, tenant, invoiceId)

  return applied
}

type AppliedDiscount = { name: string; amount: number }

/**
 * Every active discount that applies to one invoice, already converted to kobo.
 *
 * A discount is scoped by its class arm and/or term when those are set; a
 * sibling discount is given to every child after the first sharing a guardian
 * phone.
 */
async function invoiceDiscounts(
  tx: Tx,
  tenant: Tenant,
  input: { studentId: string; classArmId: string; academicTermId: string; subtotal: number }
): Promise<AppliedDiscount[]> {
  if (input.subtotal <= 0) return []

  const rows = await tx
    .select()
    .from(discounts)
    .where(and(eq(discounts.schoolId, tenant.id), eq(discounts.isActive, true)))

  if (rows.length === 0) return []

  let isLaterSibling = false

  if (rows.some((row) => row.type === 'sibling')) {
    const [student] = await tx
      .select({ guardianPhone: users.guardianPhone })
      .from(users)
      .where(eq(users.id, input.studentId))
      .limit(1)

    if (student?.guardianPhone) {
      const siblings = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.schoolId, tenant.id),
            eq(users.role, 'student'),
            eq(users.guardianPhone, student.guardianPhone)
          )
        )
        .orderBy(asc(users.createdAt), asc(users.id))

      isLaterSibling = siblings.length > 1 && siblings[0]?.id !== input.studentId
    }
  }

  return rows.flatMap((row) => {
    if (row.classArmId && row.classArmId !== input.classArmId) return []
    if (row.academicTermId && row.academicTermId !== input.academicTermId) return []
    if (row.type === 'sibling' && !isLaterSibling) return []

    const amount =
      row.type === 'fixed'
        ? Math.min(row.value, input.subtotal)
        : Math.floor((input.subtotal * Math.min(Math.max(row.value, 0), 100)) / 100)

    return amount > 0 ? [{ name: row.name, amount }] : []
  })
}

/**
 * Create a student's invoices from a fee structure and immediately put any
 * credit they already hold against them.
 *
 * A structure may split into several installments. Each installment becomes
 * its own invoice, its own due date and its own discount, so a parent can pay
 * one slice at a time and the balance stays per-installment.
 */
async function createInvoiceForStudent(
  tx: Tx,
  tenant: Tenant,
  input: {
    studentId: string
    feeStructureId: string
    dueDate: Date
    actorId?: string | null
  }
): Promise<
  | { error: string }
  | { created: number; skipped: number; total: number; creditApplied: number }
> {
  const [structure] = await tx
    .select({
      classArmId: feeStructures.classArmId,
      academicTermId: feeStructures.academicTermId,
      installmentCount: feeStructures.installmentCount,
      installmentIntervalDays: feeStructures.installmentIntervalDays,
    })
    .from(feeStructures)
    .where(
      and(eq(feeStructures.id, input.feeStructureId), eq(feeStructures.schoolId, tenant.id))
    )
    .limit(1)

  if (!structure) return { error: 'That fee structure does not exist for this school.' }

  const items = await tx
    .select({
      feeHeadId: feeStructureItems.feeHeadId,
      feeHeadName: feeHeads.name,
      amount: feeStructureItems.amount,
    })
    .from(feeStructureItems)
    .innerJoin(feeHeads, eq(feeHeads.id, feeStructureItems.feeHeadId))
    .where(
      and(
        eq(feeStructureItems.schoolId, tenant.id),
        eq(feeStructureItems.feeStructureId, input.feeStructureId)
      )
    )
    .orderBy(asc(feeHeads.name))

  if (items.length === 0) return { error: 'This fee structure has no fee heads yet.' }

  const count = Math.min(Math.max(structure.installmentCount, 1), 12)
  const intervalDays = Math.max(structure.installmentIntervalDays, 0)
  const itemShares = items.map((item) => splitAmount(item.amount, count))

  const existing = await tx
    .select({ installmentNumber: invoices.installmentNumber })
    .from(invoices)
    .where(
      and(
        eq(invoices.schoolId, tenant.id),
        eq(invoices.studentId, input.studentId),
        eq(invoices.feeStructureId, input.feeStructureId)
      )
    )

  const existingNumbers = new Set(existing.map((row) => row.installmentNumber))

  let created = 0
  let skipped = 0
  let total = 0
  let creditApplied = 0

  for (let installment = 1; installment <= count; installment += 1) {
    if (existingNumbers.has(installment)) {
      skipped += 1
      continue
    }

    const shares = itemShares.map((parts) => parts[installment - 1] ?? 0)
    const subtotal = sumKobo(shares)
    if (subtotal <= 0) continue

    const appliedDiscounts = await invoiceDiscounts(tx, tenant, {
      studentId: input.studentId,
      classArmId: structure.classArmId,
      academicTermId: structure.academicTermId,
      subtotal,
    })

    const discountTotal = Math.min(
      subtotal,
      sumKobo(appliedDiscounts.map((discount) => discount.amount))
    )
    const itemDiscounts = distributeAmount(discountTotal, shares)
    const discountReason =
      appliedDiscounts.length > 0
        ? appliedDiscounts.map((discount) => discount.name).join(', ')
        : null

    const dueDate = new Date(
      input.dueDate.getTime() + (installment - 1) * intervalDays * 24 * 60 * 60 * 1000
    )

    const charged = subtotal - discountTotal

    const [invoice] = await tx
      .insert(invoices)
      .values(
        ownedBySchool(tenant, {
          studentId: input.studentId,
          feeStructureId: input.feeStructureId,
          installmentNumber: installment,
          totalAmount: charged,
          balanceAmount: charged,
          dueDate,
        })
      )
      .returning({ id: invoices.id })

    for (let index = 0; index < items.length; index += 1) {
      const share = shares[index] ?? 0
      if (share <= 0) continue

      await tx.insert(invoiceItems).values(
        ownedBySchool(tenant, {
          invoiceId: invoice!.id,
          feeHeadId: items[index]!.feeHeadId,
          description:
            count > 1
              ? `${items[index]!.feeHeadName} (${installment} of ${count})`
              : items[index]!.feeHeadName,
          amount: share,
          discountAmount: itemDiscounts[index] ?? 0,
          discountReason,
        })
      )
    }

    await writeAuditLog(tx, {
      schoolId: tenant.id,
      actorId: input.actorId,
      action: 'invoice.generate',
      entity: 'invoice',
      entityId: invoice!.id,
      meta: {
        studentId: input.studentId,
        feeStructureId: input.feeStructureId,
        installment,
        installmentCount: count,
        total: charged,
        discount: discountTotal,
      },
    })

    creditApplied += await applyCreditToInvoice(tx, tenant, invoice!.id, input.studentId)
    created += 1
    total += charged
  }

  return { created, skipped, total, creditApplied }
}

/** Read the optional "due in N days" field, defaulting to 30 days. */
const readDueDate = (formData: FormData): Date => {
  const days = readInt(formData, 'dueInDays')
  const safeDays = Number.isInteger(days) && days > 0 && days <= 365 ? days : DEFAULT_DUE_DAYS
  return new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000)
}

/** Check that a fee structure belongs to this school and actually has fee heads. */
async function validateStructure(
  tenant: Tenant,
  feeStructureId: string
): Promise<Record<string, string> | null> {
  const [structure] = await db
    .select({ id: feeStructures.id })
    .from(feeStructures)
    .where(and(eq(feeStructures.id, feeStructureId), inSchool(feeStructures, tenant)))
    .limit(1)

  if (!structure) return { feeStructureId: 'That fee structure does not exist for this school.' }

  const items = await listFeeStructureItems(tenant, feeStructureId)
  if (items.length === 0) return { feeStructureId: 'Add fee heads to this structure first.' }

  return null
}

/** Generate an invoice for a student based on a fee structure. */
export async function generateInvoiceAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { user, tenant } = await requireAdminTenant()

  const studentId = read(formData, 'studentId')
  const feeStructureId = read(formData, 'feeStructureId')

  if (!studentId) {
    return failed(previous, { studentId: 'Select a student.' })
  }
  if (!feeStructureId) {
    return failed(previous, { feeStructureId: 'Select a fee structure.' })
  }

  const structureErrors = await validateStructure(tenant, feeStructureId)
  if (structureErrors) return failed(previous, structureErrors)

  const [student] = await db
    .select({ id: users.id, name: users.name, classArmId: users.classArmId })
    .from(users)
    .where(
      and(
        eq(users.id, studentId),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student')
      )
    )
    .limit(1)

  if (!student) return failed(previous, { studentId: 'That student does not exist for this school.' })

  // A structure bills one class arm. Billing a student from another arm would
  // put a balance on their record for fees they were never meant to pay.
  const [scopedStructure] = await db
    .select({ classArmId: feeStructures.classArmId, classArmName: classArms.name })
    .from(feeStructures)
    .leftJoin(classArms, eq(classArms.id, feeStructures.classArmId))
    .where(and(eq(feeStructures.id, feeStructureId), inSchool(feeStructures, tenant)))
    .limit(1)

  if (!student.classArmId) {
    return failed(previous, {
      studentId: `${student.name} has no class arm yet. Set one on the Students page first.`,
    })
  }
  if (scopedStructure && student.classArmId !== scopedStructure.classArmId) {
    return failed(previous, {
      feeStructureId: `This structure bills ${scopedStructure.classArmName ?? 'another class arm'}, and ${student.name} is in a different one.`,
    })
  }

  const result = await db.transaction((tx) =>
    createInvoiceForStudent(tx, tenant, {
      studentId,
      feeStructureId,
      dueDate: readDueDate(formData),
      actorId: user.id,
    })
  )

  if ('error' in result) return failed(previous, { feeStructureId: result.error })

  if (result.created === 0) {
    return failed(previous, {
      feeStructureId: 'An invoice already exists for this student and structure.',
    })
  }

  const invoiceLabel =
    result.created === 1
      ? `Invoice for ${naira(result.total)} created.`
      : `${result.created} installment invoices for ${naira(result.total)} created.`

  const successMessage =
    result.creditApplied > 0
      ? `${invoiceLabel.replace(/\.$/, '')}; ${naira(result.creditApplied)} of credit applied.`
      : invoiceLabel

  return { ...succeeded(previous), successMessage }
}

/**
 * Generate invoices for a whole class and term in one go.
 *
 * The fee structure already pins a class arm and an academic term, so that is
 * the class/term pair. Students who already have an invoice for the structure
 * are skipped, which makes the button safe to press twice.
 */
export async function bulkGenerateInvoicesAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { user, tenant } = await requireAdminTenant()

  const feeStructureId = read(formData, 'feeStructureId')
  if (!feeStructureId) {
    return failed(previous, { feeStructureId: 'Select a fee structure.' })
  }

  const structureErrors = await validateStructure(tenant, feeStructureId)
  if (structureErrors) return failed(previous, structureErrors)

  // A structure pins exactly one class arm, so only students in that arm are billed.
  const [structure] = await db
    .select({ classArmId: feeStructures.classArmId, classArmName: classArms.name })
    .from(feeStructures)
    .leftJoin(classArms, eq(classArms.id, feeStructures.classArmId))
    .where(and(eq(feeStructures.id, feeStructureId), inSchool(feeStructures, tenant)))
    .limit(1)

  if (!structure) {
    return failed(previous, { feeStructureId: 'That fee structure does not exist for this school.' })
  }

  const armLabel = structure.classArmName ?? 'this class arm'

  const students = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student'),
        eq(users.isActive, true),
        eq(users.classArmId, structure.classArmId)
      )
    )
    .orderBy(asc(users.name))

  if (students.length === 0) {
    return failed(previous, {
      feeStructureId: `No active students are assigned to ${armLabel}. Set class arms on the Students page first.`,
    })
  }

  const dueDate = readDueDate(formData)

  const summary = await db.transaction(async (tx) => {
    let created = 0
    let skipped = 0
    let invoicedTotal = 0
    let creditApplied = 0

    for (const student of students) {
      const result = await createInvoiceForStudent(tx, tenant, {
        studentId: student.id,
        feeStructureId,
        dueDate,
        actorId: user.id,
      })

      if ('error' in result) continue

      created += result.created
      skipped += result.skipped
      invoicedTotal += result.total
      creditApplied += result.creditApplied
    }

    return { created, skipped, invoicedTotal, creditApplied }
  })

  if (summary.created === 0) {
    return failed(previous, {
      feeStructureId: `Every student in ${armLabel} already has an invoice for this structure.`,
    })
  }

  const parts = [
    `${summary.created} invoice${summary.created === 1 ? '' : 's'} for ${naira(summary.invoicedTotal)}`,
    summary.skipped > 0
      ? `${summary.skipped} installment${summary.skipped === 1 ? '' : 's'} already invoiced`
      : null,
    summary.creditApplied > 0 ? `${naira(summary.creditApplied)} credited` : null,
  ].filter(Boolean)

  return { ...succeeded(previous), successMessage: `${parts.join(' · ')}.` }
}

/** Credit balances per student, for the fees page. */
export async function listCredits(tenant: Tenant): Promise<{
  studentId: string
  studentName: string
  credit: number
}[]> {
  const totals = await db
    .select({
      studentId: payments.studentId,
      received: sql`COALESCE(SUM(${payments.paidAmount}), 0)`.mapWith(Number),
    })
    .from(payments)
    .where(
      and(
        eq(payments.schoolId, tenant.id),
        eq(payments.status, 'success'),
        isNotNull(payments.invoiceId)
      )
    )
    .groupBy(payments.studentId)

  const claimedRows = await db
    .select({
      studentId: payments.studentId,
      claimed: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(Number),
    })
    .from(paymentAllocations)
    .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
    .where(and(eq(paymentAllocations.schoolId, tenant.id), isNotNull(payments.invoiceId)))
    .groupBy(payments.studentId)

  const claimed = new Map(claimedRows.map((row) => [row.studentId, Number(row.claimed)]))

  if (totals.length === 0) return []

  const names = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        inArray(
          users.id,
          totals.map((row) => row.studentId)
        )
      )
    )

  const studentName = new Map(names.map((row) => [row.id, row.name]))

  return totals
    .map((row) => ({
      studentId: row.studentId,
      studentName: studentName.get(row.studentId) ?? 'Unknown student',
      credit: Math.max(0, Number(row.received) - (claimed.get(row.studentId) ?? 0)),
    }))
    .filter((row) => row.credit > 0)
    .sort((a, b) => b.credit - a.credit)
}

/* ---------------------------------------------------------------- invoice items */

/** List invoice items for an invoice. */
export async function listInvoiceItems(
  tenant: Tenant,
  invoiceId: string
): Promise<{
  id: string
  feeHeadId: string
  feeHeadName: string
  amount: number
  discountAmount: number
  discountReason: string | null
}[]> {
  return await db
    .select({
      id: invoiceItems.id,
      feeHeadId: invoiceItems.feeHeadId,
      feeHeadName: feeHeads.name,
      amount: invoiceItems.amount,
      discountAmount: invoiceItems.discountAmount,
      discountReason: invoiceItems.discountReason,
    })
    .from(invoiceItems)
    .innerJoin(feeHeads, eq(feeHeads.id, invoiceItems.feeHeadId))
    .where(
      and(
        eq(invoiceItems.schoolId, tenant.id),
        eq(invoiceItems.invoiceId, invoiceId)
      )
    )
    .orderBy(asc(feeHeads.name))
}

/* ---------------------------------------------------------------- payment allocations */

/**
 * Record a cash/bank payment against an invoice.
 *
 * The amount is allocated automatically across the invoice's unpaid items, in
 * the order they appear, so staff only have to enter how much was received.
 * Anything over the invoice balance is kept as the student's credit and put
 * against their next invoice. Payment, allocations, invoice totals and receipt
 * are written in one transaction — a failure leaves no half-posted payment.
 */
export async function recordPaymentAction2(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { user, tenant } = await requireAdminTenant()

  const invoiceId = read(formData, 'invoiceId')
  const paymentMethod = read(formData, 'paymentMethod') || 'cash'
  const amountPaid = readInt(formData, 'amountPaid')
  const payerName = read(formData, 'payerName').trim()
  const reference = read(formData, 'reference').trim()

  const errors: Record<string, string> = {}
  if (!invoiceId) errors.invoiceId = 'Select an invoice.'
  if (!Number.isInteger(amountPaid) || amountPaid < 1) {
    errors.amountPaid = 'Amount must be a positive number (in kobo).'
  }
  const validMethods = ['cash', 'bank_transfer', 'pos', 'cheque']
  if (!validMethods.includes(paymentMethod)) {
    errors.paymentMethod = 'Choose cash, bank transfer, POS or cheque.'
  }
  if (payerName.length > 120) errors.payerName = 'Keep the payer name under 120 characters.'
  if (reference.length > 120) errors.reference = 'Keep the reference under 120 characters.'
  if (Object.keys(errors).length > 0) return failed(previous, errors)

  const result = await db.transaction(async (tx) => {
    const [invoice] = await tx
      .select({
        id: invoices.id,
        studentId: invoices.studentId,
        structureName: feeStructures.name,
      })
      .from(invoices)
      .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
      .where(and(eq(invoices.schoolId, tenant.id), eq(invoices.id, invoiceId)))
      .limit(1)

    if (!invoice) {
      return { ok: false as const, errors: { invoiceId: 'Invoice not found for this school.' } }
    }

    const outstanding = await outstandingInvoiceItems(tx, tenant, invoiceId)
    const owed = sumKobo(outstanding.map((item) => item.due))

    if (outstanding.length === 0) {
      return { ok: false as const, errors: { invoiceId: 'This invoice has no items to allocate to.' } }
    }

    if (owed === 0) {
      return { ok: false as const, errors: { invoiceId: 'This invoice is already fully paid.' } }
    }

    const now = new Date()

    const [payment] = await tx
      .insert(payments)
      .values(
        ownedBySchool(tenant, {
          studentId: invoice.studentId,
          invoiceId,
          payerName: payerName || null,
          providerRef: reference || null,
          amount: amountPaid,
          paidAmount: amountPaid,
          paymentDate: now,
          status: 'success',
          provider: paymentMethod,
        })
      )
      .returning({ id: payments.id })

    const applied = await allocateToItems(tx, tenant, payment!.id, amountPaid, outstanding)
    await refreshInvoice(tx, tenant, invoiceId)

    // Receipt numbers are sequential per school, zero-padded to six digits.
    const [lastReceipt] = await tx
      .select({ receiptNumber: receipts.receiptNumber })
      .from(receipts)
      .where(eq(receipts.schoolId, tenant.id))
      .orderBy(desc(receipts.receiptNumber))
      .limit(1)

    const nextReceiptNumber = lastReceipt?.receiptNumber
      ? String(Number(lastReceipt.receiptNumber) + 1).padStart(6, '0')
      : '000001'

    await tx.insert(receipts).values(
      ownedBySchool(tenant, {
        paymentId: payment!.id,
        receiptNumber: nextReceiptNumber,
        studentId: invoice.studentId,
        amount: amountPaid,
        currency: 'NGN',
        paymentMethod,
        receivedBy: user.id,
        description: invoice.structureName,
        paymentDate: now,
      })
    )

    await writeAuditLog(tx, {
      schoolId: tenant.id,
      actorId: user.id,
      action: 'payment.record',
      entity: 'payment',
      entityId: payment!.id,
      meta: {
        invoiceId,
        studentId: invoice.studentId,
        amount: amountPaid,
        applied,
        credit: amountPaid - applied,
        method: paymentMethod,
        reference: reference || null,
        receiptNumber: nextReceiptNumber,
      },
    })

    return {
      ok: true as const,
      receiptNumber: nextReceiptNumber,
      applied,
      credit: amountPaid - applied,
    }
  })

  if (!result.ok) return failed(previous, result.errors)

  const successMessage =
    result.credit > 0
      ? `Receipt ${result.receiptNumber}: ${naira(result.applied)} applied, ${naira(result.credit)} kept as credit.`
      : `Receipt ${result.receiptNumber} issued for ${naira(result.applied)}.`

  return { ...succeeded(previous), successMessage }
}

/* ---------------------------------------------------------------- payments (invoice-based) */

/** List payments (now invoice-based) for a school. */
export async function listPayments2(tenant: Tenant): Promise<{
  id: string
  studentId: string
  studentName: string
  invoiceId: string | null
  feeStructureName: string | null
  totalAmount: number | null
  allocatedAmount: number
  balanceAmount: number | null
  paymentDate: string | null
  paymentMethod: string
  receiptNumber: string | null
}[]> {
  const rows = await db
    .select({
      id: payments.id,
      studentId: payments.studentId,
      studentName: users.name,
      invoiceId: payments.invoiceId,
      feeStructureName: feeStructures.name,
      totalAmount: invoices.totalAmount,
      allocatedAmount: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(
        Number
      ),
      balanceAmount: sql`${invoices.totalAmount} - COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(
        Number
      ),
      paymentDate: payments.paymentDate,
      paymentMethod: payments.provider,
      receiptNumber: receipts.receiptNumber,
    })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.studentId))
    .leftJoin(invoices, eq(invoices.id, payments.invoiceId))
    .leftJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .leftJoin(paymentAllocations, eq(paymentAllocations.paymentId, payments.id))
    .leftJoin(receipts, eq(receipts.paymentId, payments.id))
    .where(inSchool(payments, tenant))
    .groupBy(payments.id, users.id, invoices.id, feeStructures.id, receipts.id)
    .orderBy(desc(payments.createdAt))

  return rows.map((row) => ({
    id: row.id as string,
    studentId: row.studentId as string,
    studentName: row.studentName as string,
    invoiceId: row.invoiceId as string | null,
    feeStructureName: row.feeStructureName as string | null,
    totalAmount: row.totalAmount as number | null,
    allocatedAmount: row.allocatedAmount as number,
    balanceAmount: row.balanceAmount as number | null,
    paymentDate: row.paymentDate ? row.paymentDate.toString() : null,
    paymentMethod: row.paymentMethod as string,
    receiptNumber: row.receiptNumber as string | null,
  }))
}

/* ---------------------------------------------------------------- discounts */

const DISCOUNT_TYPES = ['percentage', 'fixed', 'sibling'] as const
const DISCOUNT_SCOPES = ['class', 'term', 'invoice'] as const

/** Add a discount/scholarship/sibling rule. Amount is kobo for fixed, % otherwise. */
export async function createDiscountAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { user, tenant } = await requireAdminTenant()

  const name = read(formData, 'name').trim()
  const type = read(formData, 'type')
  const appliesTo = read(formData, 'appliesTo')
  const value = readInt(formData, 'value')
  const classArmId = read(formData, 'classArmId')
  const academicTermId = read(formData, 'academicTermId')

  const errors: Record<string, string> = {}
  if (name.length < 2 || name.length > 60) errors.name = 'Enter a discount name.'
  if (!DISCOUNT_TYPES.includes(type as (typeof DISCOUNT_TYPES)[number])) {
    errors.type = 'Choose percentage, fixed or sibling.'
  }
  if (!DISCOUNT_SCOPES.includes(appliesTo as (typeof DISCOUNT_SCOPES)[number])) {
    errors.appliesTo = 'Choose where the discount applies.'
  }
  if (!Number.isInteger(value) || value < 1) {
    errors.value = 'Enter a positive value.'
  } else if (type !== 'fixed' && value > 100) {
    errors.value = 'A percentage cannot be more than 100.'
  }
  if (appliesTo === 'class' && !classArmId) {
    errors.classArmId = 'Select the class arm this discount covers.'
  }
  if (appliesTo === 'term' && !academicTermId) {
    errors.academicTermId = 'Select the academic term this discount covers.'
  }
  if (Object.keys(errors).length > 0) return failed(previous, errors)

  const [existing] = await db
    .select({ id: discounts.id })
    .from(discounts)
    .where(and(eq(discounts.schoolId, tenant.id), eq(discounts.name, name)))
    .limit(1)

  if (existing) return failed(previous, { name: 'A discount with this name already exists.' })

  // Only accept a class arm / term that belongs to this school.
  if (classArmId) {
    const [arm] = await db
      .select({ id: classArms.id })
      .from(classArms)
      .where(and(eq(classArms.id, classArmId), eq(classArms.schoolId, tenant.id)))
      .limit(1)
    if (!arm) return failed(previous, { classArmId: 'That class arm does not exist.' })
  }
  if (academicTermId) {
    const [term] = await db
      .select({ id: academicTerms.id })
      .from(academicTerms)
      .where(
        and(eq(academicTerms.id, academicTermId), eq(academicTerms.schoolId, tenant.id))
      )
      .limit(1)
    if (!term) return failed(previous, { academicTermId: 'That term does not exist.' })
  }

  const [discount] = await db
    .insert(discounts)
    .values(
      ownedBySchool(tenant, {
        name,
        type,
        value,
        appliesTo,
        classArmId: classArmId || null,
        academicTermId: academicTermId || null,
      })
    )
    .returning({ id: discounts.id })

  await writeAuditLog(db, {
    schoolId: tenant.id,
    actorId: user.id,
    action: 'discount.create',
    entity: 'discount',
    entityId: discount!.id,
    meta: { name, type, value, appliesTo, classArmId: classArmId || null, academicTermId: academicTermId || null },
  })

  return succeeded(previous)
}

/** List discounts for a school. */
export async function listDiscounts(tenant: Tenant): Promise<{
  id: string
  name: string
  type: string
  value: number
  appliesTo: string
  classArmId: string | null
  classArmName: string | null
  academicTermId: string | null
  termLabel: string | null
}[]> {
  const rows = await db
    .select({
      id: discounts.id,
      name: discounts.name,
      type: discounts.type,
      value: discounts.value,
      appliesTo: discounts.appliesTo,
      classArmId: discounts.classArmId,
      classArmName: classArms.name,
      academicTermId: discounts.academicTermId,
      termSession: academicTerms.session,
      termNumber: academicTerms.termNumber,
    })
    .from(discounts)
    .leftJoin(classArms, eq(classArms.id, discounts.classArmId))
    .leftJoin(academicTerms, eq(academicTerms.id, discounts.academicTermId))
    .where(inSchool(discounts, tenant))
    .orderBy(asc(discounts.name))

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    value: row.value,
    appliesTo: row.appliesTo,
    classArmId: row.classArmId,
    classArmName: row.classArmName,
    academicTermId: row.academicTermId,
    termLabel: row.termSession ? `${row.termSession} — Term ${row.termNumber}` : null,
  }))
}

/* ---------------------------------------------------------------- adjustments */

const ADJUSTMENT_REASONS = [
  'scholarship',
  'staff_child',
  'sibling',
  'hardship',
  'correction',
  'other',
] as const

/** Take money off one invoice item, with a reason code and an audit row. */
export async function applyAdjustmentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { user, tenant } = await requireAdminTenant()

  const invoiceItemId = read(formData, 'invoiceItemId')
  const amount = readInt(formData, 'amount')
  const reasonCode = read(formData, 'reasonCode')
  const note = read(formData, 'note').trim()

  const errors: Record<string, string> = {}
  if (!invoiceItemId) errors.invoiceItemId = 'Select the fee head to adjust.'
  if (!Number.isInteger(amount) || amount < 1) {
    errors.amount = 'Enter a positive amount in kobo.'
  }
  if (!ADJUSTMENT_REASONS.includes(reasonCode as (typeof ADJUSTMENT_REASONS)[number])) {
    errors.reasonCode = 'Choose a reason.'
  }
  if (note.length > 240) errors.note = 'Keep the note under 240 characters.'
  if (Object.keys(errors).length > 0) return failed(previous, errors)

  const result = await db.transaction(async (tx) => {
    const [item] = await tx
      .select({
        id: invoiceItems.id,
        invoiceId: invoiceItems.invoiceId,
        feeHeadName: feeHeads.name,
        studentName: users.name,
      })
      .from(invoiceItems)
      .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
      .innerJoin(users, eq(users.id, invoices.studentId))
      .innerJoin(feeHeads, eq(feeHeads.id, invoiceItems.feeHeadId))
      .where(
        and(eq(invoiceItems.id, invoiceItemId), eq(invoiceItems.schoolId, tenant.id))
      )
      .limit(1)

    if (!item) {
      return { ok: false as const, errors: { invoiceItemId: 'That invoice item does not exist.' } }
    }

    const outstanding = await outstandingInvoiceItems(tx, tenant, item.invoiceId)
    const due = outstanding.find((row) => row.invoiceItemId === item.id)?.due ?? 0

    if (due <= 0) {
      return {
        ok: false as const,
        errors: { invoiceItemId: 'This fee head is already settled — nothing left to adjust.' },
      }
    }
    if (amount > due) {
      return {
        ok: false as const,
        errors: { amount: `Only ${naira(due)} is still owing on this fee head.` },
      }
    }

    await tx.insert(feeAdjustments).values(
      ownedBySchool(tenant, {
        invoiceId: item.invoiceId,
        invoiceItemId: item.id,
        amount,
        reasonCode,
        note: note || null,
        actorId: user.id,
      })
    )

    await refreshInvoice(tx, tenant, item.invoiceId)

    await writeAuditLog(tx, {
      schoolId: tenant.id,
      actorId: user.id,
      action: 'invoice.adjust',
      entity: 'invoice',
      entityId: item.invoiceId,
      meta: {
        invoiceItemId: item.id,
        studentName: item.studentName,
        feeHeadName: item.feeHeadName,
        amount,
        reasonCode,
        note: note || null,
      },
    })

    return {
      ok: true as const,
      studentName: item.studentName,
      feeHeadName: item.feeHeadName,
      amount,
    }
  })

  if (!result.ok) return failed(previous, result.errors as unknown as Record<string, string>)

  return {
    ...succeeded(previous),
    successMessage: `${naira(result.amount)} taken off ${result.studentName}'s ${result.feeHeadName}.`,
  }
}

export type OpenInvoiceItem = {
  id: string
  studentName: string
  structureName: string
  feeHeadName: string
  due: number
}

/** Invoice items that still have money owing, for the adjustment select. */
export async function listOpenInvoiceItems(tenant: Tenant): Promise<OpenInvoiceItem[]> {
  const rows = await db
    .select({
      id: invoiceItems.id,
      studentName: users.name,
      structureName: feeStructures.name,
      feeHeadName: feeHeads.name,
      amount: invoiceItems.amount,
      discountAmount: invoiceItems.discountAmount,
      allocated: sql<number>`COALESCE((SELECT SUM(${paymentAllocations.allocatedAmount}) FROM ${paymentAllocations} WHERE ${paymentAllocations.invoiceItemId} = ${invoiceItems.id}), 0)`.mapWith(
        Number
      ),
      adjusted: sql<number>`COALESCE((SELECT SUM(${feeAdjustments.amount}) FROM ${feeAdjustments} WHERE ${feeAdjustments.invoiceItemId} = ${invoiceItems.id}), 0)`.mapWith(
        Number
      ),
    })
    .from(invoiceItems)
    .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
    .innerJoin(users, eq(users.id, invoices.studentId))
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .innerJoin(feeHeads, eq(feeHeads.id, invoiceItems.feeHeadId))
    .where(eq(invoiceItems.schoolId, tenant.id))
    .orderBy(asc(users.name), asc(feeHeads.name))

  return rows
    .map((row) => ({
      id: row.id,
      studentName: row.studentName,
      structureName: row.structureName,
      feeHeadName: row.feeHeadName,
      due: row.amount - row.discountAmount - Number(row.adjusted) - Number(row.allocated),
    }))
    .filter((row) => row.due > 0)
}

export type AdjustmentRow = {
  id: string
  studentName: string
  feeHeadName: string
  amount: number
  reasonCode: string
  note: string | null
  actorName: string | null
  createdAt: Date
}

/** Recent adjustments, newest first. */
export async function listAdjustments(tenant: Tenant, limit = 15): Promise<AdjustmentRow[]> {
  return db
    .select({
      id: feeAdjustments.id,
      studentName: studentUsers.name,
      feeHeadName: feeHeads.name,
      amount: feeAdjustments.amount,
      reasonCode: feeAdjustments.reasonCode,
      note: feeAdjustments.note,
      actorName: actorUsers.name,
      createdAt: feeAdjustments.createdAt,
    })
    .from(feeAdjustments)
    .innerJoin(invoices, eq(invoices.id, feeAdjustments.invoiceId))
    .innerJoin(studentUsers, eq(studentUsers.id, invoices.studentId))
    .innerJoin(invoiceItems, eq(invoiceItems.id, feeAdjustments.invoiceItemId))
    .innerJoin(feeHeads, eq(feeHeads.id, invoiceItems.feeHeadId))
    .leftJoin(actorUsers, eq(actorUsers.id, feeAdjustments.actorId))
    .where(eq(feeAdjustments.schoolId, tenant.id))
    .orderBy(desc(feeAdjustments.createdAt))
    .limit(limit)
}

/* ---------------------------------------------------------------- transfer matching */

export type TransferSuggestion = {
  invoiceId: string
  studentId: string
  studentName: string
  classArmName: string | null
  structureName: string
  balanceAmount: number
}

/**
 * Suggest who a bank transfer belongs to from the reference the bursar types.
 *
 * A transfer reference often carries the payer or student name ("TRF/OKONKWO
 * CHINEDU/004521"), and a repeat payer's reference can be matched against the
 * reference already stored on earlier payments. Every still-open invoice of a
 * matching student is returned so the bursar can post the money directly.
 */
export async function suggestStudentsForReference(
  tenant: Tenant,
  reference: string
): Promise<TransferSuggestion[]> {
  const needle = reference.trim()
  if (needle.length < 2) return []

  const words = needle
    .split(/[^a-zA-Z]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 3)
    .slice(0, 6)

  const nameMatches =
    words.length > 0
      ? await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.schoolId, tenant.id),
              eq(users.role, 'student'),
              or(...words.map((word) => ilike(users.name, `%${word}%`)))
            )
          )
          .limit(25)
      : []

  const referenceMatches = await db
    .select({ id: payments.studentId })
    .from(payments)
    .where(
      and(
        eq(payments.schoolId, tenant.id),
        isNotNull(payments.providerRef),
        ilike(payments.providerRef, `%${needle}%`)
      )
    )
    .limit(25)

  const studentIds = [
    ...new Set([...nameMatches.map((row) => row.id), ...referenceMatches.map((row) => row.id)]),
  ]

  if (studentIds.length === 0) return []

  return db
    .select({
      invoiceId: invoices.id,
      studentId: invoices.studentId,
      studentName: users.name,
      classArmName: classArms.name,
      structureName: feeStructures.name,
      balanceAmount: invoices.balanceAmount,
    })
    .from(invoices)
    .innerJoin(users, eq(users.id, invoices.studentId))
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .leftJoin(classArms, eq(classArms.id, feeStructures.classArmId))
    .where(
      and(
        eq(invoices.schoolId, tenant.id),
        inArray(invoices.studentId, studentIds),
        sql`${invoices.balanceAmount} > 0`
      )
    )
    .orderBy(asc(users.name), asc(invoices.installmentNumber))
    .limit(25)
}

/* ---------------------------------------------------------------- students */

/** List students for a school. */
export async function listStudents2(
  tenant: Tenant
): Promise<{ id: string; name: string; classArmId: string | null; classArmName: string | null }[]> {
  return db
    .select({ id: users.id, name: users.name, classArmId: users.classArmId, classArmName: classArms.name })
    .from(users)
    .leftJoin(classArms, eq(classArms.id, users.classArmId))
    .where(and(inSchool(users, tenant), eq(users.role, 'student')))
    .orderBy(asc(users.name))
}

/* ---------------------------------------------------------------- fee structure helpers */

/** Get fee structure with its items and student invoices. */
export async function getFeeStructureDetails(
  tenant: Tenant,
  feeStructureId: string
) {
  const [structure] = await db
    .select({
      id: feeStructures.id,
      name: feeStructures.name,
      classArmId: feeStructures.classArmId,
      academicTermId: feeStructures.academicTermId,
    })
    .from(feeStructures)
    .where(
      and(
        eq(feeStructures.id, feeStructureId),
        inSchool(feeStructures, tenant)
      )
    )
    .limit(1)

  if (!structure) return null

  const items = await listFeeStructureItems(tenant, feeStructureId)

  return {
    structure,
    items,
  }
}

/* ---------------------------------------------------------------- receipts */

const studentUsers = alias(users, 'students')
const receiverUsers = alias(users, 'receivers')
const actorUsers = alias(users, 'actors')

export type ReceiptRow = {
  id: string
  receiptNumber: string
  studentId: string
  studentName: string
  amount: number
  paymentMethod: string
  paymentDate: Date
  payerName: string | null
  reference: string | null
  description: string | null
  receivedByName: string | null
}

/** The school's most recent receipts, newest first. */
export async function listReceipts(tenant: Tenant, limit = 25): Promise<ReceiptRow[]> {
  return db
    .select({
      id: receipts.id,
      receiptNumber: receipts.receiptNumber,
      studentId: receipts.studentId,
      studentName: studentUsers.name,
      amount: receipts.amount,
      paymentMethod: receipts.paymentMethod,
      paymentDate: receipts.paymentDate,
      payerName: payments.payerName,
      reference: payments.providerRef,
      description: receipts.description,
      receivedByName: receiverUsers.name,
    })
    .from(receipts)
    .innerJoin(payments, eq(payments.id, receipts.paymentId))
    .innerJoin(studentUsers, eq(studentUsers.id, receipts.studentId))
    .leftJoin(receiverUsers, eq(receiverUsers.id, receipts.receivedBy))
    .where(eq(receipts.schoolId, tenant.id))
    .orderBy(desc(receipts.receiptNumber))
    .limit(limit)
}

/** One receipt, scoped to this school, for the printable page. */
export async function getReceipt(
  tenant: Tenant,
  receiptId: string
): Promise<(ReceiptRow & { studentEmail: string; paymentMethodLabel: string }) | null> {
  const [row] = await db
    .select({
      id: receipts.id,
      receiptNumber: receipts.receiptNumber,
      studentId: receipts.studentId,
      studentName: studentUsers.name,
      studentEmail: studentUsers.email,
      amount: receipts.amount,
      paymentMethod: receipts.paymentMethod,
      paymentDate: receipts.paymentDate,
      payerName: payments.payerName,
      reference: payments.providerRef,
      description: receipts.description,
      receivedByName: receiverUsers.name,
    })
    .from(receipts)
    .innerJoin(payments, eq(payments.id, receipts.paymentId))
    .innerJoin(studentUsers, eq(studentUsers.id, receipts.studentId))
    .leftJoin(receiverUsers, eq(receiverUsers.id, receipts.receivedBy))
    .where(and(eq(receipts.schoolId, tenant.id), eq(receipts.id, receiptId)))
    .limit(1)

  if (!row) return null
  return { ...row, paymentMethodLabel: methodLabel(row.paymentMethod) }
}

const methodLabel = (method: string): string =>
  ({
    cash: 'Cash',
    bank_transfer: 'Bank transfer',
    pos: 'POS',
    cheque: 'Cheque',
  })[method] ?? method

/* ---------------------------------------------------------------- balances */

export type FeeSummary = {
  billed: number
  paid: number
  outstanding: number
  collectedToday: number
  collectedThisTerm: number
  defaulters: number
  termLabel: string | null
}

/** Totals a bursar checks first: what is owed, what came in, who is behind. */
export async function getFeeSummary(tenant: Tenant): Promise<FeeSummary> {
  const [totals] = await db
    .select({
      billed: sql`COALESCE(SUM(${invoices.totalAmount}), 0)`.mapWith(Number),
      paid: sql`COALESCE(SUM(${invoices.paidAmount}), 0)`.mapWith(Number),
      outstanding: sql`COALESCE(SUM(${invoices.balanceAmount}), 0)`.mapWith(Number),
      defaulters: sql`COUNT(*) FILTER (WHERE ${invoices.balanceAmount} > 0)`.mapWith(Number),
    })
    .from(invoices)
    .where(eq(invoices.schoolId, tenant.id))

  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)

  const [today] = await db
    .select({ total: sql`COALESCE(SUM(${receipts.amount}), 0)`.mapWith(Number) })
    .from(receipts)
    .where(and(eq(receipts.schoolId, tenant.id), gte(receipts.paymentDate, startOfToday)))

  const [currentTerm] = await db
    .select({ session: academicTerms.session, termNumber: academicTerms.termNumber, startsOn: academicTerms.startsOn })
    .from(academicTerms)
    .where(and(eq(academicTerms.schoolId, tenant.id), eq(academicTerms.isCurrent, true)))
    .limit(1)

  // The term window is a date range on receipts: every receipt belongs to a
  // payment, and payments carry the date the money actually arrived.
  const termStart = currentTerm?.startsOn ? new Date(currentTerm.startsOn) : null
  const [thisTerm] = await db
    .select({ total: sql`COALESCE(SUM(${receipts.amount}), 0)`.mapWith(Number) })
    .from(receipts)
    .where(
      and(
        eq(receipts.schoolId, tenant.id),
        termStart ? gte(receipts.paymentDate, termStart) : undefined
      )
    )

  return {
    billed: Number(totals?.billed ?? 0),
    paid: Number(totals?.paid ?? 0),
    outstanding: Number(totals?.outstanding ?? 0),
    collectedToday: Number(today?.total ?? 0),
    collectedThisTerm: Number(thisTerm?.total ?? 0),
    defaulters: Number(totals?.defaulters ?? 0),
    termLabel: currentTerm
      ? `${currentTerm.session} · Term ${currentTerm.termNumber}`
      : null,
  }
}

export type ClassBalance = {
  classArmName: string | null
  termLabel: string | null
  billed: number
  paid: number
  outstanding: number
}

/** Billed/paid/owing totals per class arm and term. */
export async function listClassBalances(tenant: Tenant): Promise<ClassBalance[]> {
  const rows = await db
    .select({
      classArmName: classArms.name,
      termSession: academicTerms.session,
      termNumber: academicTerms.termNumber,
      billed: sql`COALESCE(SUM(${invoices.totalAmount}), 0)`.mapWith(Number),
      paid: sql`COALESCE(SUM(${invoices.paidAmount}), 0)`.mapWith(Number),
      outstanding: sql`COALESCE(SUM(${invoices.balanceAmount}), 0)`.mapWith(Number),
    })
    .from(invoices)
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .leftJoin(classArms, eq(classArms.id, feeStructures.classArmId))
    .leftJoin(academicTerms, eq(academicTerms.id, feeStructures.academicTermId))
    .where(eq(invoices.schoolId, tenant.id))
    .groupBy(classArms.name, academicTerms.session, academicTerms.termNumber)
    .orderBy(asc(classArms.name), asc(academicTerms.session), asc(academicTerms.termNumber))

  return rows.map((row) => ({
    classArmName: row.classArmName,
    termLabel: row.termSession ? `${row.termSession} · Term ${row.termNumber}` : null,
    billed: Number(row.billed),
    paid: Number(row.paid),
    outstanding: Number(row.outstanding),
  }))
}

export type DefaulterRow = {
  invoiceId: string
  studentName: string
  classArmName: string | null
  structureName: string
  balanceAmount: number
  dueDate: Date | null
}

/** Students still owing, biggest balance first. */
export async function listDefaulters(tenant: Tenant, limit = 25): Promise<DefaulterRow[]> {
  return db
    .select({
      invoiceId: invoices.id,
      studentName: users.name,
      classArmName: classArms.name,
      structureName: feeStructures.name,
      balanceAmount: invoices.balanceAmount,
      dueDate: invoices.dueDate,
    })
    .from(invoices)
    .innerJoin(users, eq(users.id, invoices.studentId))
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .leftJoin(classArms, eq(classArms.id, feeStructures.classArmId))
    .where(and(eq(invoices.schoolId, tenant.id), sql`${invoices.balanceAmount} > 0`))
    .orderBy(desc(invoices.balanceAmount))
    .limit(limit)
}
