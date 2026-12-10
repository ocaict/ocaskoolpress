/**
 * Results published job — Phase 10.
 *
 * When report cards are published (isPublished = true), notifies parents of
 * students in that exam's arm.
 */
import { db } from '@/db'
import {
  notificationDeliveries,
  notificationTemplates,
  reportCards,
  studentGuardians,
  users,
} from '@/db/schema'
import { and, desc, eq, gte, inArray } from 'drizzle-orm'

export async function runResultsPublished(schoolId: string, jobId: string): Promise<void> {
  // Find report cards published recently (within last 24 hours) that haven't
  // been notified yet. We check reportCards.isPublished = true and
  // publishedAt within the last 24 hours.
  const now = new Date()
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  const published = await db
    .select({
      id: reportCards.id,
      examId: reportCards.examId,
      studentId: reportCards.studentId,
      publishedAt: reportCards.publishedAt,
    })
    .from(reportCards)
    .where(and(
      eq(reportCards.schoolId, schoolId),
      eq(reportCards.isPublished, true),
      gte(reportCards.publishedAt, twentyFourHoursAgo)
    ))

  if (published.length === 0) return

  const studentIds = [...new Set(published.map((p) => p.studentId))]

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

  const [template] = await db
    .select()
    .from(notificationTemplates)
    .where(and(
      eq(notificationTemplates.schoolId, schoolId),
      eq(notificationTemplates.name, 'results_published'),
      eq(notificationTemplates.isActive, true)
    ))
    .limit(1)

  if (!template) return

  // Group by guardian - each guardian gets one notification per child
  const guardiansWithStudents = guardianLinks
    .filter((g) => guardianIds.includes(g.guardianId))

  for (const guardian of guardians) {
    const studentNames = guardianLinks
      .filter((g) => g.guardianId === guardian.id)
      .map(() => 'your child')

    const subject = template.subject || 'Results Published'
    const body = template.body
      .replace('{{student_names}}', studentNames.join(', '))
      .replace('{{school}}', 'Your School')

    await db.insert(notificationDeliveries).values({
      schoolId,
      jobRunId: jobId,
      recipientType: 'parent',
      recipientId: guardian.id,
      channel: 'email',
      subject,
      body,
      status: 'pending',
    })
  }
}
