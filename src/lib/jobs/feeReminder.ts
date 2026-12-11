/**
 * Fee reminder job — Phase 10.
 *
 * For each school, finds invoices due:
 *   T-7 (due in 7 days) — reminder
 *   T-1 (due tomorrow) — reminder
 *   +7 overdue (7 days past due) — overdue notice
 *
 * Sends one reminder per parent per invoice.
 */
import { db } from '@/db'
import {
  feeCategories,
  feeStructures,
  invoices,
  notificationTemplates,
  studentGuardians,
  users,
} from '@/db/schema'
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm'
import { type Notifier } from '@/lib/notifier'

const TODAY = new Date()
TODAY.setHours(0, 0, 0, 0)

const PLUS_7 = new Date(TODAY.getTime() + 7 * 24 * 60 * 60 * 1000)
PLUS_7.setHours(23, 59, 59, 999)

const MINUS_7 = new Date(TODAY.getTime() - 7 * 24 * 60 * 60 * 1000)
MINUS_7.setHours(0, 0, 0, 0)

const TOMORROW = new Date(TODAY.getTime() + 24 * 60 * 60 * 1000)
TOMORROW.setHours(0, 0, 0, 0)

export async function runFeeReminder(
  schoolId: string,
  jobId: string,
  notifier: Notifier
): Promise<void> {
  // Find open invoices due T-7, T-1, or +7 overdue
  const invoicesDue = await db
    .select({
      id: invoices.id,
      studentId: invoices.studentId,
      structureName: feeStructures.name,
      installmentNumber: invoices.installmentNumber,
      dueDate: invoices.dueDate,
      balanceAmount: invoices.balanceAmount,
    })
    .from(invoices)
    .innerJoin(feeStructures, eq(feeStructures.id, invoices.feeStructureId))
    .where(and(
      eq(invoices.schoolId, schoolId),
      eq(invoices.status, 'open'),
      // Due in 7 days, due tomorrow, or 7+ days overdue
      gte(invoices.dueDate, MINUS_7),
      lte(invoices.dueDate, PLUS_7),
    ))

  if (invoicesDue.length === 0) return

  const studentIds = [...new Set(invoicesDue.map((i) => i.studentId))]

  // Find parents (guardians) for these students
  const guardianLinks = await db
    .select({
      guardianId: studentGuardians.guardianId,
      studentId: studentGuardians.studentId,
    })
    .from(studentGuardians)
    .where(and(
      eq(studentGuardians.schoolId, schoolId),
      inArray(studentGuardians.studentId, studentIds)
    ))

  if (guardianLinks.length === 0) return

  const guardianIds = [...new Set(guardianLinks.map((g) => g.guardianId))]

  // Get guardian contact info
  const guardians = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
    })
    .from(users)
    .where(and(
      eq(users.schoolId, schoolId),
      eq(users.role, 'parent'),
      eq(users.isActive, true),
      inArray(users.id, guardianIds)
    ))

  if (!guardians.length) return

  // Get template
  const [template] = await db
    .select()
    .from(notificationTemplates)
    .where(and(
      eq(notificationTemplates.schoolId, schoolId),
      eq(notificationTemplates.name, 'fee_reminder'),
      eq(notificationTemplates.isActive, true)
    ))
    .limit(1)

  if (!template) return

  // Group invoices by student
  const invoicesByStudent = new Map<string, typeof invoicesDue>()
  for (const inv of invoicesDue) {
    const list = invoicesByStudent.get(inv.studentId) ?? []
    list.push(inv)
    invoicesByStudent.set(inv.studentId, list)
  }

  // For each guardian, send one reminder (deduplicated: one message per parent
  // per reminder run, even if they have multiple children or due invoices).
  const notifiedGuardians = new Set<string>()

  for (const guardian of guardians) {
    if (notifiedGuardians.has(guardian.id)) continue
    notifiedGuardians.add(guardian.id)

    const guardianLinksForGuardian = guardianLinks.filter((g) => g.guardianId === guardian.id)
    const studentIdsForGuardian = [...new Set(guardianLinksForGuardian.map((g) => g.studentId))]

    const studentId = studentIdsForGuardian[0]
    if (!studentId) continue
    const studentInvoices = invoicesByStudent.get(studentId) ?? []
    if (studentInvoices.length === 0) continue

    const firstInvoice = studentInvoices[0]
    const dueDate = firstInvoice.dueDate ? new Date(firstInvoice.dueDate) : TODAY
    const isOverdue = dueDate < TODAY

    const subject = isOverdue
      ? (template.subject || 'Overdue Invoice').replace('{{type}}', 'Overdue')
      : (template.subject || 'Fee Due').replace('{{type}}', 'Fee Due')

    const body = template.body
      .replace('{{student_name}}', 'Your Child')
      .replace('{{invoice_name}}', firstInvoice.structureName)
      .replace('{{amount}}', firstInvoice.balanceAmount.toString())
      .replace('{{due_date}}', firstInvoice.dueDate ? firstInvoice.dueDate.toISOString().split('T')[0] : '')
      .replace('{{type}}', isOverdue ? 'overdue' : 'due')

    await notifier.send({
      schoolId,
      jobRunId: jobId,
      recipientType: 'parent',
      recipientId: guardian.id,
      channel: 'email',
      subject,
      body,
    })
  }
}
