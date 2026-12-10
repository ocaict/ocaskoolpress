'use server'

import { db } from '@/db'
import {
  schools,
  studentVirtualAccounts,
  users,
} from '@/db/schema'
import { and, asc, eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'
import { runReconciliation } from '@/lib/payments/reconcile'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const succeeded = (previous: SetupState): SetupState => ({
  errors: {},
  ok: true,
  done: previous.done + 1,
})

const failed = (previous: SetupState, errors: Record<string, string>, message?: string): SetupState => ({
  errors,
  message,
  done: previous.done,
})

export async function createSubaccountAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const businessName = read(formData, 'businessName').trim()
  const bankCode = read(formData, 'bankCode').trim()
  const accountNumber = read(formData, 'accountNumber').trim()
  const primaryContactEmail = read(formData, 'primaryContactEmail').trim()
  const primaryContactName = read(formData, 'primaryContactName').trim()
  const primaryContactPhone = read(formData, 'primaryContactPhone').trim()

  const errors: Record<string, string> = {}

  if (businessName.length < 2) errors.businessName = 'Enter a business name.'
  if (!bankCode) errors.bankCode = 'Select a bank.'
  if (!/^\d{10}$/.test(accountNumber)) errors.accountNumber = 'Enter a valid 10-digit account number.'
  if (!primaryContactEmail.includes('@')) errors.primaryContactEmail = 'Enter a valid email.'
  if (primaryContactName.length < 2) errors.primaryContactName = 'Enter a contact name.'
  if (primaryContactPhone.length < 10) errors.primaryContactPhone = 'Enter a valid phone number.'

  if (Object.keys(errors).length > 0) {
    return failed(previous, errors)
  }

  try {
    const res = await fetch(
      `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/api/payments/subaccount`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          bankCode,
          accountNumber,
          primaryContactEmail,
          primaryContactName,
          primaryContactPhone,
        }),
      }
    )

    const data = await res.json()

    if (!res.ok) {
      return failed(previous, {}, data.error ?? 'Failed to create subaccount.')
    }

    return succeeded(previous)
  } catch (error) {
    console.error('Subaccount creation error:', error)
    return failed(previous, {}, 'Failed to create subaccount. Please try again.')
  }
}

export async function getSubaccountStatus(tenant: Tenant): Promise<{
  configured: boolean
  subaccountCode: string | null
}> {
  return {
    configured: !!tenant.paystackSubaccountCode,
    subaccountCode: tenant.paystackSubaccountCode,
  }
}

export type StudentDva = {
  studentId: string
  studentName: string
  bankName: string | null
  bankCode: string | null
  accountNumber: string | null
  accountName: string | null
  isActive: boolean | null
}

/** List all students with their DVA info (if assigned). */
export async function listStudentsWithDva(tenant: Tenant): Promise<StudentDva[]> {
  const rows = await db
    .select({
      studentId: users.id,
      studentName: users.name,
      bankName: studentVirtualAccounts.bankName,
      bankCode: studentVirtualAccounts.bankCode,
      accountNumber: studentVirtualAccounts.accountNumber,
      accountName: studentVirtualAccounts.accountName,
      isActive: studentVirtualAccounts.isActive,
    })
    .from(users)
    .leftJoin(
      studentVirtualAccounts,
      and(
        eq(studentVirtualAccounts.studentId, users.id),
        eq(studentVirtualAccounts.schoolId, tenant.id)
      )
    )
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student')
      )
    )
    .orderBy(asc(users.name))

  return rows.map((row) => ({
    studentId: row.studentId,
    studentName: row.studentName,
    bankName: row.bankName,
    bankCode: row.bankCode,
    accountNumber: row.accountNumber,
    accountName: row.accountName,
    isActive: row.isActive,
  }))
}

/**
 * Assign (or update) a dedicated virtual account for a student.
 * Admin-only: assigns a bank account number that parents can transfer to.
 */
export async function assignVirtualAccountAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const studentId = read(formData, 'studentId').trim()
  const bankName = read(formData, 'bankName').trim()
  const bankCode = read(formData, 'bankCode').trim()
  const accountNumber = read(formData, 'accountNumber').trim()
  const accountName = read(formData, 'accountName').trim()

  const errors: Record<string, string> = {}

  if (!studentId) errors.studentId = 'Select a student.'
  if (!bankName) errors.bankName = 'Enter a bank name.'
  if (!bankCode) errors.bankCode = 'Enter a bank code.'
  if (!/^\d{10}$/.test(accountNumber)) errors.accountNumber = 'Enter a valid 10-digit account number.'
  if (!accountName) errors.accountName = 'Enter an account name.'

  if (Object.keys(errors).length > 0) {
    return failed(previous, errors)
  }

  // Verify student belongs to this school
  const [student] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.id, studentId),
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student')
      )
    )
    .limit(1)

  if (!student) {
    return failed(previous, { studentId: 'Student not found in this school.' })
  }

  // Check if account number is already taken by another student
  const [existing] = await db
    .select({ id: studentVirtualAccounts.id })
    .from(studentVirtualAccounts)
    .where(
      and(
        eq(studentVirtualAccounts.accountNumber, accountNumber),
        eq(studentVirtualAccounts.schoolId, tenant.id)
      )
    )
    .limit(1)

  if (existing) {
    return failed(previous, { accountNumber: 'This account number is already assigned to another student.' })
  }

  // Upsert the virtual account
  await db
    .insert(studentVirtualAccounts)
    .values({
      schoolId: tenant.id,
      studentId,
      bankName,
      bankCode,
      accountNumber,
      accountName,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [studentVirtualAccounts.studentId],
      set: {
        bankName,
        bankCode,
        accountNumber,
        accountName,
        isActive: true,
      },
    })

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    message: `DVA assigned for ${student.name} (${accountNumber}).`,
  }
}

/**
 * Manually trigger reconciliation of pending bank transfers to invoices.
 * Admin-only.
 */
export async function reconcileNowAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  try {
    const summary = await runReconciliation()
    const updated = summary[tenant.id] ?? 0

    return {
      errors: {},
      ok: true,
      done: previous.done + 1,
      message: updated > 0
        ? `Reconciled ${updated} transfer(s).`
        : 'No pending transfers to reconcile.',
    }
  } catch (error) {
    console.error('Reconciliation error:', error)
    return failed(previous, {}, 'Reconciliation failed. Check server logs.')
  }
}