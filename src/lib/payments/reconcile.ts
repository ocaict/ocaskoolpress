/**
 * Nightly reconciliation job — Phase 9.
 *
 * Checks for pending payments that may have succeeded but weren't verified
 * (e.g., parent closed browser before returning from Paystack).
 *
 * This runs as a server-side job (e.g., via cron, Vercel Cron, Cloudflare
 * Workers, etc.). It does not return a response — it just processes and
 * updates the database.
 */
import { db } from '@/db'
import { payments, schools } from '@/db/schema'
import { eq, and, gte, sql } from 'drizzle-orm'
import { getPaymentProvider } from '@/lib/payments'

/**
 * Run reconciliation for a single school.
 * Returns the count of payments updated.
 */
export async function reconcileSchoolPayments(schoolId: string): Promise<number> {
  // 24 hours ago from now
  const now = new Date()
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  // Find pending payments older than 24 hours that have providerPayload
  const oldPending = await db
    .select({ id: payments.id, providerPayload: payments.providerPayload, providerRef: payments.providerRef })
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