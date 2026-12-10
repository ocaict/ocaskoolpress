/**
 * Absence digest job — Phase 10.
 *
 * For each school, finds students marked absent yesterday and sends one
 * notification per parent (deduplicated: one message per parent even if they
 * have multiple absent children).
 */
import { db } from '@/db'
import {
  attendance,
  notificationDeliveries,
  notificationTemplates,
  studentGuardians,
  users,
} from '@/db/schema'
import { and, eq, gte, inArray, lt } from 'drizzle-orm'

const YESTERDAY = new Date()
YESTERDAY.setDate(YESTERDAY.getDate() - 1)
YESTERDAY.setHours(0, 0, 0, 0)
const TOMORROW = new Date(YESTERDAY.getTime() + 24 * 60 * 60 * 1000)

export async function runAbsenceDigest(schoolId: string, jobId: string): Promise<void> {
  // Find students marked absent yesterday
  const absentRows = await db
    .select({
      studentId: attendance.studentId,
      studentName: users.name,
    })
    .from(attendance)
    .innerJoin(users, eq(users.id, attendance.studentId))
    .where(and(
      eq(attendance.schoolId, schoolId),
      eq(attendance.status, 'absent'),
      gte(attendance.date, YESTERDAY.toISOString().split('T')[0]),
      lt(attendance.date, TOMORROW.toISOString().split('T')[0])
    ))

  if (absentRows.length === 0) return

  const studentIds = [...new Set(absentRows.map((r) => r.studentId))]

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

  // Get template
  const [template] = await db
    .select()
    .from(notificationTemplates)
    .where(and(
      eq(notificationTemplates.schoolId, schoolId),
      eq(notificationTemplates.name, 'absence_digest'),
      eq(notificationTemplates.isActive, true)
    ))
    .limit(1)

  if (!template || !guardians.length) return

  // Build student names per guardian
  const guardiansWithStudents = guardianLinks
    .filter((g) => guardianIds.includes(g.guardianId))
    .map((g) => ({
      guardianId: g.guardianId,
      studentName: absentRows.find((r) => r.studentId === g.studentId)?.studentName,
    }))

  const byGuardian = new Map<string, string[]>()
  for (const g of guardiansWithStudents) {
    const names = byGuardian.get(g.guardianId) ?? []
    if (g.studentName) names.push(g.studentName)
    byGuardian.set(g.guardianId, names)
  }

  for (const guardian of guardians) {
    const studentNames = byGuardian.get(guardian.id) ?? []
    if (studentNames.length === 0) continue

    const subject = template.subject || 'Absence Alert'
    const body = template.body
      .replace('{{student_names}}', studentNames.join(', '))
      .replace('{{date}}', YESTERDAY.toISOString().split('T')[0])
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
