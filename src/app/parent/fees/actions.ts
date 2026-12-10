'use server'

import { and, asc, desc, eq, inArray } from 'drizzle-orm'

import { db } from '@/db'
import { feeStructures, invoices, receipts, studentVirtualAccounts, users } from '@/db/schema'
import { requireParentTenant } from '@/lib/tenant'
import { ensureGuardianLinks, linkedStudentIds } from '@/lib/guardians'

export type ParentInvoice = {
  id: string
  structureName: string
  installmentNumber: number
  dueDate: Date | null
  status: string
  totalAmount: number
  paidAmount: number
  balanceAmount: number
}

export type ParentReceipt = {
  id: string
  receiptNumber: string
  amount: number
  paymentMethod: string
  paymentDate: Date
  description: string | null
}

export type StudentFeeAccount = {
  studentId: string
  studentName: string
  billed: number
  paid: number
  balance: number
  dvaAccountNumber: string | null
  dvaBankName: string | null
  dvaBankCode: string | null
  invoices: ParentInvoice[]
  receipts: ParentReceipt[]
}

/** What each student owes, has paid, and every receipt issued — for a parent. */
export async function listFeeAccounts(): Promise<StudentFeeAccount[]> {
  const { user, tenant } = await requireParentTenant()
  await ensureGuardianLinks(tenant, user.id)
  const linkedIds = await linkedStudentIds(tenant, user.id)
  if (linkedIds.length === 0) return []

  const students = await db
    .select({
      id: users.id,
      name: users.name,
      dvaAccountNumber: studentVirtualAccounts.accountNumber,
      dvaBankName: studentVirtualAccounts.bankName,
      dvaBankCode: studentVirtualAccounts.bankCode,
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
        eq(users.role, 'student'),
        inArray(users.id, linkedIds)
      )
    )
    .orderBy(asc(users.name))

  if (students.length === 0) return []

  const studentIds = students.map((student) => student.id)

  const invoiceRows = await db
    .select({
      id: invoices.id,
      studentId: invoices.studentId,
      structureName: feeStructures.name,
      installmentNumber: invoices.installmentNumber,
      dueDate: invoices.dueDate,
      status: invoices.status,
      totalAmount: invoices.totalAmount,
      paidAmount: invoices.paidAmount,
      balanceAmount: invoices.balanceAmount,
    })
    .from(invoices)
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .where(and(eq(invoices.schoolId, tenant.id), inArray(invoices.studentId, studentIds)))
    .orderBy(asc(invoices.installmentNumber), desc(invoices.createdAt))

  const receiptRows = await db
    .select({
      id: receipts.id,
      studentId: receipts.studentId,
      receiptNumber: receipts.receiptNumber,
      amount: receipts.amount,
      paymentMethod: receipts.paymentMethod,
      paymentDate: receipts.paymentDate,
      description: receipts.description,
    })
    .from(receipts)
    .where(and(eq(receipts.schoolId, tenant.id), inArray(receipts.studentId, studentIds)))
    .orderBy(desc(receipts.receiptNumber))

  return students.map((student) => {
    const studentInvoices = invoiceRows.filter((row) => row.studentId === student.id)
    const studentReceipts = receiptRows.filter((row) => row.studentId === student.id)

    return {
      studentId: student.id,
      studentName: student.name,
      dvaAccountNumber: student.dvaAccountNumber,
      dvaBankName: student.dvaBankName,
      dvaBankCode: student.dvaBankCode,
      billed: studentInvoices.reduce((sum, row) => sum + row.totalAmount, 0),
      paid: studentInvoices.reduce((sum, row) => sum + row.paidAmount, 0),
      balance: studentInvoices.reduce((sum, row) => sum + row.balanceAmount, 0),
      invoices: studentInvoices,
      receipts: studentReceipts,
    }
  })
}
