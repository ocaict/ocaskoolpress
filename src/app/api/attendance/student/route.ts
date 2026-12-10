import { NextResponse } from 'next/server'
import { db } from '@/db'
import { attendance, users } from '@/db/schema'
import { and, asc, desc, eq, gte, lte, inArray } from 'drizzle-orm'
import { requireUserTenant } from '@/lib/tenant'
import { linkedStudentIds, isGuardianOfStudent } from '@/lib/guardians'

/**
 * GET /api/attendance/student
 *
 * Query params:
 *   studentId?  - filter to one student (parents: must be their child; staff: any in school)
 *   from?       - YYYY-MM-DD start date
 *   to?         - YYYY-MM-DD end date
 *
 * Role-based access:
 *   parent    → only their linked children's attendance
 *   admin/teacher → any student in their school
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const studentId = searchParams.get('studentId')
  const from = searchParams.get('from')
  const to = searchParams.get('to')

  const { user, tenant } = await requireUserTenant()

  // Build conditions
  const conditions: any[] = [eq(attendance.schoolId, tenant.id)]

  if (user.role === 'parent') {
    const linkedIds = await linkedStudentIds(tenant, user.id)
    if (linkedIds.length === 0) {
      return NextResponse.json({ records: [] })
    }
    conditions.push(inArray(attendance.studentId, linkedIds))
    if (studentId && !(await isGuardianOfStudent(tenant, user.id, studentId))) {
      return NextResponse.json({ error: 'Not your child' }, { status: 403 })
    }
    if (studentId) conditions.push(eq(attendance.studentId, studentId))
  } else {
    // Admin/teacher: any student in this school
    if (studentId) {
      const [student] = await db
        .select({ id: users.id })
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
        return NextResponse.json({ error: 'Student not found' }, { status: 404 })
      }
      conditions.push(eq(attendance.studentId, studentId))
    }
  }

  if (from) conditions.push(gte(attendance.date, from))
  if (to) conditions.push(lte(attendance.date, to))

  const records = await db
    .select({
      id: attendance.id,
      studentId: attendance.studentId,
      studentName: users.name,
      date: attendance.date,
      status: attendance.status,
      reason: attendance.reason,
      markedBy: attendance.markedBy,
    })
    .from(attendance)
    .innerJoin(users, eq(users.id, attendance.studentId))
    .where(and(...conditions))
    .orderBy(desc(attendance.date), asc(users.name))

  return NextResponse.json({ records })
}
