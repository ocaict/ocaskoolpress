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
  discounts,
  receipts,
  users,
  payments,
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
  isActive: boolean
}[]> {
  const rows = await db
    .select({
      id: feeStructures.id,
      name: feeStructures.name,
      classArmId: feeStructures.classArmId,
      classArmName: classArms.name,
      academicTermId: feeStructures.academicTermId,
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
    isActive: row.isActive,
  }))
}

/** List invoices with student and structure, for the payments section. */
export async function listInvoices(tenant: Tenant): Promise<{
  id: string
  studentName: string
  structureName: string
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

/** Generate an invoice for a student based on a fee structure. */
export async function generateInvoiceAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const studentId = read(formData, 'studentId')
  const feeStructureId = read(formData, 'feeStructureId')

  if (!studentId) {
    return failed(previous, { studentId: 'Select a student.' })
  }
  if (!feeStructureId) {
    return failed(previous, { feeStructureId: 'Select a fee structure.' })
  }

  // One invoice per student per structure — the database enforces it, so check
  // every status here rather than only open ones.
  const [existing] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(
      and(
        eq(invoices.schoolId, tenant.id),
        eq(invoices.studentId, studentId),
        eq(invoices.feeStructureId, feeStructureId)
      )
    )
    .limit(1)

  if (existing) {
    return failed(previous, {
      feeStructureId: 'An invoice already exists for this student and structure.',
    })
  }

  // Calculate total from fee structure items
  const items = await listFeeStructureItems(tenant, feeStructureId)
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0)

  const [invoice] = await db
    .insert(invoices)
    .values(
      ownedBySchool(tenant, {
        studentId,
        feeStructureId,
        totalAmount,
        balanceAmount: totalAmount,
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
      })
    )
    .returning({ id: invoices.id })

  // Snapshot each structure item onto the invoice
  for (const item of items) {
    await db.insert(invoiceItems).values(
      ownedBySchool(tenant, {
        invoiceId: invoice!.id,
        feeHeadId: item.feeHeadId,
        description: item.feeHeadName,
        amount: item.amount,
      })
    )
  }

  return succeeded(previous)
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
 * Each payment gets its own receipt with a sequential per-school number.
 */
export async function recordPaymentAction2(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const invoiceId = read(formData, 'invoiceId')
  const paymentMethod = read(formData, 'paymentMethod') || 'cash'
  const amountPaid = readInt(formData, 'amountPaid')

  const errors: Record<string, string> = {}
  if (!invoiceId) errors.invoiceId = 'Select an invoice.'
  if (!Number.isInteger(amountPaid) || amountPaid < 1) {
    errors.amountPaid = 'Amount must be a positive number (in kobo).'
  }
  if (errors.invoiceId) return failed(previous, errors)

  const [invoice] = await db
    .select({
      id: invoices.id,
      studentId: invoices.studentId,
      totalAmount: invoices.totalAmount,
    })
    .from(invoices)
    .where(and(eq(invoices.schoolId, tenant.id), eq(invoices.id, invoiceId)))
    .limit(1)

  if (!invoice) {
    return failed(previous, { invoiceId: 'Invoice not found for this school.' })
  }

  const items = await listInvoiceItems(tenant, invoiceId)
  if (items.length === 0) {
    return failed(previous, { invoiceId: 'This invoice has no items to allocate to.' })
  }

  // What is still owed per item, after every allocation recorded so far.
  const allocatedRows = await db
    .select({
      invoiceItemId: paymentAllocations.invoiceItemId,
      total: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(Number),
    })
    .from(paymentAllocations)
    .innerJoin(invoiceItems, eq(invoiceItems.id, paymentAllocations.invoiceItemId))
    .where(and(eq(paymentAllocations.schoolId, tenant.id), eq(invoiceItems.invoiceId, invoiceId)))
    .groupBy(paymentAllocations.invoiceItemId)

  const alreadyAllocated = new Map(
    allocatedRows.map((row) => [row.invoiceItemId, Number(row.total)])
  )

  const outstanding = items.map((item) => ({
    invoiceItemId: item.id,
    due: Math.max(0, item.amount - item.discountAmount - (alreadyAllocated.get(item.id) ?? 0)),
  }))

  const totalOutstanding = outstanding.reduce((sum, item) => sum + item.due, 0)
  if (totalOutstanding === 0) {
    return failed(previous, { invoiceId: 'This invoice is already fully paid.' })
  }

  if (Number.isInteger(amountPaid) && amountPaid > totalOutstanding) {
    return failed(previous, {
      amountPaid: `Amount exceeds the outstanding balance (₦${(totalOutstanding / 100).toLocaleString('en-NG')}).`,
    })
  }

  const now = new Date()

  const [payment] = await db
    .insert(payments)
    .values(
      ownedBySchool(tenant, {
        studentId: invoice.studentId,
        invoiceId,
        amount: amountPaid,
        paidAmount: amountPaid,
        paymentDate: now,
        status: 'success',
        provider: paymentMethod,
      })
    )
    .returning({ id: payments.id })

  // Allocate oldest items first until the amount is used up.
  let remaining = amountPaid
  for (const item of outstanding) {
    if (remaining <= 0) break
    const allocation = Math.min(remaining, item.due)
    if (allocation <= 0) continue

    await db.insert(paymentAllocations).values(
      ownedBySchool(tenant, {
        paymentId: payment!.id,
        invoiceItemId: item.invoiceItemId,
        allocatedAmount: allocation,
      })
    )
    remaining -= allocation
  }

  // Recompute the invoice from the allocation ledger.
  const [totals] = await db
    .select({
      paid: sql`COALESCE(SUM(${paymentAllocations.allocatedAmount}), 0)`.mapWith(Number),
    })
    .from(paymentAllocations)
    .innerJoin(invoiceItems, eq(invoiceItems.id, paymentAllocations.invoiceItemId))
    .where(and(eq(paymentAllocations.schoolId, tenant.id), eq(invoiceItems.invoiceId, invoiceId)))

  const paidTotal = Number(totals?.paid ?? 0)
  const balance = Math.max(0, invoice.totalAmount - paidTotal)

  await db
    .update(invoices)
    .set({
      paidAmount: paidTotal,
      balanceAmount: balance,
      status: balance === 0 ? 'paid' : 'open',
      updatedAt: now,
    })
    .where(eq(invoices.id, invoiceId))

  // Receipt numbers are sequential per school, zero-padded to six digits.
  const [lastReceipt] = await db
    .select({ receiptNumber: receipts.receiptNumber })
    .from(receipts)
    .where(eq(receipts.schoolId, tenant.id))
    .orderBy(desc(receipts.receiptNumber))
    .limit(1)

  const nextReceiptNumber = lastReceipt?.receiptNumber
    ? String(Number(lastReceipt.receiptNumber) + 1).padStart(6, '0')
    : '000001'

  await db.insert(receipts).values(
    ownedBySchool(tenant, {
      paymentId: payment!.id,
      receiptNumber: nextReceiptNumber,
      studentId: invoice.studentId,
      amount: amountPaid,
      currency: 'NGN',
      paymentMethod,
      paymentDate: now,
    })
  )

  return succeeded(previous)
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

/** List discounts for a school. */
export async function listDiscounts(tenant: Tenant): Promise<{
  id: string
  name: string
  type: string
  value: number
  appliesTo: string
  classArmId: string | null
  academicTermId: string | null
}[]> {
  return await db
    .select({
      id: discounts.id,
      name: discounts.name,
      type: discounts.type,
      value: discounts.value,
      appliesTo: discounts.appliesTo,
      classArmId: discounts.classArmId,
      academicTermId: discounts.academicTermId,
    })
    .from(discounts)
    .where(inSchool(discounts, tenant))
    .orderBy(asc(discounts.name))
}

/* ---------------------------------------------------------------- students */

/** List students for a school. */
export async function listStudents2(tenant: Tenant): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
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
