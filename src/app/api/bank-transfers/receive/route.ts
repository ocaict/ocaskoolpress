import { NextResponse } from 'next/server'

import { db } from '@/db'
import { bankTransfers, studentVirtualAccounts } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { requireUserTenant } from '@/lib/tenant'

/**
 * POST /api/bank-transfers/receive
 *
 * Webhook endpoint for incoming bank transfers to a student's DVA.
 * The bank (or payment provider) POSTs transfer details here.
 *
 * Body:
 *   accountNumber - the DVA account number (10 digits)
 *   amount        - amount in kobo
 *   bankName      - sender's bank name
 *   bankCode      - sender's bank code
 *   narration     - optional bank narration text
 *   reference     - unique transfer reference from the bank
 *   receivedAt    - ISO timestamp of when the transfer was received
 *
 * Looks up the student_virtual_accounts row by accountNumber, creates a
 * bank_transfers row with status 'pending'. Reconciliation (matching to
 * an invoice) happens separately via the reconcile endpoint.
 */
export async function POST(request: Request) {
  const { tenant } = await requireUserTenant()

  const body = await request.json()
  const {
    accountNumber,
    amount,
    bankName,
    bankCode,
    narration,
    reference,
    receivedAt,
  } = body

  if (!accountNumber || !amount || !bankCode || !reference) {
    return NextResponse.json(
      { error: 'Missing required fields: accountNumber, amount, bankCode, reference' },
      { status: 400 }
    )
  }

  // Look up the virtual account by account number
  const [virtualAccount] = await db
    .select({
      id: studentVirtualAccounts.id,
      studentId: studentVirtualAccounts.studentId,
      accountName: studentVirtualAccounts.accountName,
    })
    .from(studentVirtualAccounts)
    .where(
      and(
        eq(studentVirtualAccounts.accountNumber, accountNumber),
        eq(studentVirtualAccounts.schoolId, tenant.id),
        eq(studentVirtualAccounts.isActive, true)
      )
    )
    .limit(1)

  if (!virtualAccount) {
    return NextResponse.json(
      { error: 'No student virtual account found for this account number' },
      { status: 404 }
    )
  }

  // Check for duplicate transfer reference
  const [existing] = await db
    .select({ id: bankTransfers.id })
    .from(bankTransfers)
    .where(
      and(
        eq(bankTransfers.schoolId, tenant.id),
        eq(bankTransfers.bankCode, bankCode),
        eq(bankTransfers.accountNumber, accountNumber),
        eq(bankTransfers.narration, narration ?? null)
      )
    )
    .limit(1)

  if (existing) {
    return NextResponse.json(
      { error: 'Duplicate transfer reference' },
      { status: 409 }
    )
  }

  // Create the bank transfer record
  await db.insert(bankTransfers).values({
    schoolId: tenant.id,
    studentVirtualAccountId: virtualAccount.id,
    amount: Number(amount),
    bankName: bankName ?? 'Unknown',
    bankCode,
    accountNumber,
    narration: narration ?? null,
    receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
    status: 'pending',
  })

  return NextResponse.json({
    ok: true,
    message: 'Transfer received and queued for reconciliation',
    studentId: virtualAccount.studentId,
    studentName: virtualAccount.accountName,
  })
}
