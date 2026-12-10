/**
 * Weekly bursar summary job — Phase 10.
 *
 * For each school, collects this week's fee stats and sends a summary to
 * admins/bursars.
 */
import { db } from '@/db'
import {
  invoices,
  notificationDeliveries,
  notificationTemplates,
  payments,
  users,
} from '@/db/schema'
import { and, eq, gte, sql, sum } from 'drizzle-orm'

const SEVEN_DAYS_AGO = new Date()
SEVEN_DAYS_AGO.setDate(SEVEN_DAYS_AGO.getDate() - 7)
SEVEN_DAYS_AGO.setHours(0, 0, 0, 0)

export async function runWeeklyBursarSummary(schoolId: string, jobId: string): Promise<void> {
  // Collect this week's stats
  const [paymentsSummary] = await db
    .select({
      totalPaid: sql`COALESCE(SUM(${payments.paidAmount}), 0)`.mapWith(Number),
      count: sql`COUNT(*)`.mapWith(Number),
    })
    .from(payments)
    .where(and(
      eq(payments.schoolId, schoolId),
      eq(payments.status, 'success'),
      gte(payments.paymentDate, SEVEN_DAYS_AGO)
    ))

  const [invoicesSummary] = await db
    .select({
      totalBilled: sql`COALESCE(SUM(${invoices.totalAmount}), 0)`.mapWith(Number),
      totalPaid: sql`COALESCE(SUM(${invoices.paidAmount}), 0)`.mapWith(Number),
      totalBalance: sql`COALESCE(SUM(${invoices.balanceAmount}), 0)`.mapWith(Number),
    })
    .from(invoices)
    .where(and(
      eq(invoices.schoolId, schoolId),
      gte(invoices.createdAt, SEVEN_DAYS_AGO)
    ))

  const [defaulterCount] = await db
    .select({
      count: sql`COUNT(DISTINCT ${invoices.studentId})`.mapWith(Number),
    })
    .from(invoices)
    .where(and(
      eq(invoices.schoolId, schoolId),
      eq(invoices.status, 'open'),
      sql`${invoices.balanceAmount} > 0`
    ))

  const totalPaid = Number(paymentsSummary?.totalPaid ?? 0)
  const totalBilled = Number(invoicesSummary?.totalBilled ?? 0)
  const totalBalance = Number(invoicesSummary?.totalBalance ?? 0)
  const defaulters = Number(defaulterCount?.count ?? 0)

  // Get admins/bursars to notify
  const staff = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(users)
    .where(and(
      eq(users.schoolId, schoolId),
      eq(users.isActive, true)
    ))

  // Filter to admin/super_admin/bursar roles
  const staffMembers = staff.filter((u) => u.role === 'admin' || u.role === 'super_admin' || u.role === 'bursar')

  if (!staffMembers.length) return

  const [template] = await db
    .select()
    .from(notificationTemplates)
    .where(and(
      eq(notificationTemplates.schoolId, schoolId),
      eq(notificationTemplates.name, 'weekly_bursar_summary'),
      eq(notificationTemplates.isActive, true)
    ))
    .limit(1)

  if (!template) return

  const subject = template.subject || 'Weekly Bursar Summary'
  const body = template.body
    .replace('{{school}}', 'Your School')
    .replace('{{collected}}', totalPaid.toString())
    .replace('{{billed}}', totalBilled.toString())
    .replace('{{outstanding}}', totalBalance.toString())
    .replace('{{defaulters}}', defaulters.toString())

  for (const staffMember of staffMembers) {
    await db.insert(notificationDeliveries).values({
      schoolId,
      jobRunId: jobId,
      recipientType: staffMember.role,
      recipientId: staffMember.id,
      channel: 'email',
      subject,
      body,
      status: 'pending',
    })
  }
}
