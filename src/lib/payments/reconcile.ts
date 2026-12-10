/**
 * Nightly reconciliation job — Phase 9.
 *
 * Checks for pending payments that may have succeeded but weren't verified
 * (e.g., parent closed browser before returning from Paystack).
 *
 * Also matches DVA bank transfers to student invoices automatically.
 *
 * This runs as a server-side job (e.g., via cron, Vercel Cron, Cloudflare
 * Workers, etc.). It does not return a response — it just processes and
 * updates the database.
 */
import { db } from '@/db'
import {
  bankTransfers,
  feeAdjustments,
  invoiceItems,
  invoices,
  paymentAllocations,
  payments,
  receipts,
  schools,
  studentVirtualAccounts,
} from '@/db/schema'
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm'
import { getPaymentProvider } from '@/lib/payments'
import { ownedBySchool } from '@/lib/repository'
import type { Tenant } from '@/lib/tenant'

/**
 * Reconcile pending Paystack payments for one school.
 *
 * Finds pending payments older than 24 hours that have providerPayload
 * and verifies them against the provider.
 * Returns the count of payments updated.
 */
async function reconcilePaystackPayments(schoolId: string): Promise<number> {
  // 24 hours ago from now
  const now = new Date()
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  // Find pending payments older than 24 hours that have providerPayload
  const oldPending = await db
    .select({
      id: payments.id,
      providerPayload: payments.providerPayload,
      providerRef: payments.providerRef,
    })
    .from(payments)
    .where(and(
      eq(payments.schoolId, schoolId),
      eq(payments.status, 'pending'),
      gte(payments.createdAt, cutoff),
      // Only check payments that have provider data (i.e., were initialized via Paystack)
      sql`${payments.providerPayload} IS NOT NULL`
    ))

  let updated = 0

  for (const row of oldPending) {
    try {
      const provider = getPaymentProvider()
      const result = await provider.verifyPayment(row.providerRef!)

      if (result.ok && result.status === 'success') {
        // Payment likely succeeded — update the record
        await db
          .update(payments)
          .set({
            status: 'success',
            paidAmount: result.amount ?? 0,
            paymentDate: new Date(),
            transactionId: result.transactionId,
            providerPayload: result.raw,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, row.id))

        updated++
      }
    } catch (error) {
      // Skip on error — the provider may be fake (no keys set)
      console.error(`Reconciliation error for payment ${row.id}:`, error)
    }
  }

  return updated
}

/**
 * Reconcile pending bank transfers (DVA) to invoices for one school.
 *
 * For each pending bank_transfers row:
 *   1. Look up the student_virtual_accounts row by account number
 *   2. Find the student's oldest open invoice (balance > 0)
 *   3. Create a payments row (provider: bank_transfer)
 *   4. Allocate to invoice items
 *   5. Create a receipts row
 *   6. Mark bank_transfers as matched, linking invoice + payment
 *
 * Transfers with no matching DVA or no open invoice are marked unmatched.
 * Returns the count of transfers matched.
 */
async function reconcileBankTransfers(schoolId: string): Promise<number> {
  // Find pending bank transfers for this school
  const pendingTransfers = await db
    .select({
      id: bankTransfers.id,
      amount: bankTransfers.amount,
      studentVirtualAccountId: bankTransfers.studentVirtualAccountId,
      bankName: bankTransfers.bankName,
      bankCode: bankTransfers.bankCode,
      accountNumber: bankTransfers.accountNumber,
      narration: bankTransfers.narration,
      receivedAt: bankTransfers.receivedAt,
    })
    .from(bankTransfers)
    .where(and(
      eq(bankTransfers.schoolId, schoolId),
      eq(bankTransfers.status, 'pending')
    ))

  if (pendingTransfers.length === 0) return 0

  // Collect all student virtual account IDs involved
  const svaIds = [...new Set(pendingTransfers.map((t) => t.studentVirtualAccountId).filter(Boolean))]

  // Load all relevant virtual accounts with their students
  const virtualAccounts = svaIds.length > 0
    ? await db
        .select({
          id: studentVirtualAccounts.id,
          studentId: studentVirtualAccounts.studentId,
          accountNumber: studentVirtualAccounts.accountNumber,
          accountName: studentVirtualAccounts.accountName,
        })
        .from(studentVirtualAccounts)
        .where(and(
          eq(studentVirtualAccounts.schoolId, schoolId),
          eq(studentVirtualAccounts.isActive, true)
        ))
    : []

  const vaById = new Map(
    virtualAccounts.map((va) => [va.id, va])
  )

  let matched = 0

  const tenant: Tenant = { id: schoolId } as Tenant

  for (const transfer of pendingTransfers) {
    const va = vaById.get(transfer.studentVirtualAccountId!)

    if (!va) {
      // No matching virtual account — mark unmatched
      await db
        .update(bankTransfers)
        .set({ status: 'unmatched' })
        .where(eq(bankTransfers.id, transfer.id))
      continue
    }

    // Find the student's oldest open invoice (balance > 0)
    const [openInvoice] = await db
      .select({
        id: invoices.id,
        studentId: invoices.studentId,
        balanceAmount: invoices.balanceAmount,
        status: invoices.status,
      })
      .from(invoices)
      .where(and(
        eq(invoices.studentId, va.studentId),
        eq(invoices.schoolId, schoolId),
        // balance > 0 means there's still an outstanding amount
        sql`${invoices.balanceAmount} > 0`
      ))
      .orderBy(asc(invoices.createdAt))
      .limit(1)

    if (!openInvoice) {
      // Student has no open invoice — mark unmatched for manual review
      await db
        .update(bankTransfers)
        .set({ status: 'unmatched' })
        .where(eq(bankTransfers.id, transfer.id))
      continue
    }

    // Build the outstanding invoice items list for allocation
    const outstandingItems = await db
      .select({
        invoiceItemId: invoiceItems.id,
        due: sql`${invoiceItems.amount} - ${invoiceItems.discountAmount}`.mapWith(Number),
      })
      .from(invoiceItems)
      .where(and(
        eq(invoiceItems.invoiceId, openInvoice.id),
        // Only items that still have a balance
        sql`${invoiceItems.amount} - ${invoiceItems.discountAmount} > 0`
      ))
      .orderBy(asc(invoiceItems.createdAt))

    const itemsWithDue = outstandingItems
      .map((item) => ({ invoiceItemId: item.invoiceItemId, due: item.due ?? 0 }))
      .filter((item) => item.due > 0)

    if (itemsWithDue.length === 0) {
      // Invoice has no allocatable items — mark unmatched
      await db
        .update(bankTransfers)
        .set({ status: 'unmatched' })
        .where(eq(bankTransfers.id, transfer.id))
      continue
    }

    // Allocate the transfer amount across invoice items
    let remaining = transfer.amount
    const allocations: { invoiceItemId: string; allocatedAmount: number }[] = []

    for (const item of itemsWithDue) {
      if (remaining <= 0) break
      const allocation = Math.min(remaining, item.due)
      if (allocation <= 0) continue

      allocations.push({ invoiceItemId: item.invoiceItemId, allocatedAmount: allocation })
      remaining -= allocation
    }

    const appliedAmount = transfer.amount - remaining

    // Create a payment record
    const [newPayment] = await db
      .insert(payments)
      .values(ownedBySchool(tenant, {
        studentId: va.studentId,
        feeCategoryId: null,
        amount: transfer.amount,
        paidAmount: appliedAmount,
        status: 'success',
        provider: 'bank_transfer',
        providerRef: `dva-${transfer.id}`,
        paymentDate: new Date(),
        transactionId: `dva-${transfer.id}`,
        providerPayload: {
          source: 'dva',
          bankTransferId: transfer.id,
          narration: transfer.narration,
          bankName: transfer.bankName,
          bankCode: transfer.bankCode,
          accountNumber: transfer.accountNumber,
        },
      }))
      .returning({ id: payments.id })

    // Allocate to invoice items
    for (const alloc of allocations) {
      await db.insert(paymentAllocations).values(ownedBySchool(tenant, {
        paymentId: newPayment.id,
        invoiceItemId: alloc.invoiceItemId,
        allocatedAmount: alloc.allocatedAmount,
      }))
    }

    // Refresh the invoice totals
    const [invTotals] = await db
      .select({
        total: sql`COALESCE(SUM(${invoiceItems.amount} - ${invoiceItems.discountAmount}), 0)`.mapWith(
          Number
        ),
      })
      .from(invoiceItems)
      .where(and(
        eq(invoiceItems.invoiceId, openInvoice.id),
        eq(invoiceItems.schoolId, schoolId)
      ))

    const [adjTotals] = await db
      .select({
        total: sql`COALESCE(SUM(${feeAdjustments.amount}), 0)`.mapWith(Number),
      })
      .from(feeAdjustments)
      .where(
        and(
          eq(feeAdjustments.invoiceId, openInvoice.id),
          eq(feeAdjustments.schoolId, schoolId)
        )
      )

    const total = Math.max(0, Number(invTotals?.total ?? 0) - Number(adjTotals?.total ?? 0))

    const outstandingAfter = await db
      .select({
        due: sql`${invoiceItems.amount} - ${invoiceItems.discountAmount}`.mapWith(Number),
      })
      .from(invoiceItems)
      .where(and(
        eq(invoiceItems.invoiceId, openInvoice.id),
        eq(invoiceItems.schoolId, schoolId),
        sql`${invoiceItems.amount} - ${invoiceItems.discountAmount} > 0`
      ))

    const balance = outstandingAfter.reduce((sum, row) => sum + (row.due ?? 0), 0)

    await db
      .update(invoices)
      .set({
        totalAmount: total,
        paidAmount: total - balance,
        balanceAmount: balance,
        status: balance === 0 ? 'paid' : 'open',
        updatedAt: new Date(),
      })
      .where(and(
        eq(invoices.id, openInvoice.id),
        eq(invoices.schoolId, schoolId)
      ))

    // Create a receipt
    const [lastReceipt] = await db
      .select({ receiptNumber: receipts.receiptNumber })
      .from(receipts)
      .where(eq(receipts.schoolId, schoolId))
      .orderBy(desc(receipts.receiptNumber))
      .limit(1)

    const nextReceiptNumber = lastReceipt?.receiptNumber
      ? String(Number(lastReceipt.receiptNumber) + 1).padStart(6, '0')
      : '000001'

    await db.insert(receipts).values(ownedBySchool(tenant, {
      paymentId: newPayment.id,
      receiptNumber: nextReceiptNumber,
      studentId: va.studentId,
      amount: appliedAmount,
      currency: 'NGN',
      paymentMethod: 'bank_transfer',
      receivedBy: va.studentId,
      description: `DVA transfer ${transfer.accountNumber}`,
      paymentDate: new Date(),
    }))

    // Mark the transfer as matched
    await db
      .update(bankTransfers)
      .set({
        status: 'matched',
        matchedInvoiceId: openInvoice.id,
        matchedPaymentId: newPayment.id,
      })
      .where(eq(bankTransfers.id, transfer.id))

    matched++
  }

  return matched
}

/**
 * Run reconciliation for a single school.
 *
 * Processes both:
 *   1. Pending Paystack payments older than 24 hours (verified against provider)
 *   2. Pending DVA bank transfers (matched to student invoices)
 *
 * Returns the count of payments/transfers updated.
 */
export async function reconcileSchoolPayments(schoolId: string): Promise<number> {
  const paystackCount = await reconcilePaystackPayments(schoolId)
  const dvaCount = await reconcileBankTransfers(schoolId)
  return paystackCount + dvaCount
}

/**
 * Main entry point for the reconciliation job.
 * Finds all active schools and reconciles each one.
 * Returns a summary map of schoolId → updatedCount.
 */
export async function runReconciliation(): Promise<{ [schoolId: string]: number }> {
  const allSchools = await db.select({ id: schools.id }).from(schools).where(eq(schools.isActive, true))

  const summary: { [schoolId: string]: number } = {}

  for (const school of allSchools) {
    const count = await reconcileSchoolPayments(school.id)
    summary[school.id] = count
  }

  return summary
}
