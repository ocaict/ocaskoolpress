import { NextResponse } from 'next/server'
import { db } from '@/db'
import { staffAttendance, users } from '@/db/schema'
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm'
import { requireUserTenant } from '@/lib/tenant'

/**
 * GET /api/attendance/staff
 *
 * Query params:
 *   staffId?  - filter to one staff member
 *   from?     - YYYY-MM-DD start date
 *   to?       - YYYY-MM-DD end date
 *
 * Role-based access:
 *   admin   → any staff in their school
 *   teacher → their own attendance only
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const staffId = searchParams.get('staffId')
  const from = searchParams.get('from')
  const to = searchParams.get('to')

  const { user, tenant } = await requireUserTenant()

  const conditions: any[] = [eq(staffAttendance.schoolId, tenant.id)]

  if (user.role === 'teacher') {
    // Teachers only see their own attendance
    conditions.push(eq(staffAttendance.staffId, user.id))
  } else if (staffId) {
    // Admin can filter by a specific staff member
    const [staff] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, staffId),
          eq(users.schoolId, tenant.id)
        )
      )
      .limit(1)
    if (!staff) {
      return NextResponse.json({ error: 'Staff not found' }, { status: 404 })
    }
    conditions.push(eq(staffAttendance.staffId, staffId))
  }

  if (from) conditions.push(gte(staffAttendance.date, from))
  if (to) conditions.push(lte(staffAttendance.date, to))

  const records = await db
    .select({
      id: staffAttendance.id,
      staffId: staffAttendance.staffId,
      staffName: users.name,
      date: staffAttendance.date,
      status: staffAttendance.status,
      reason: staffAttendance.reason,
      markedBy: staffAttendance.markedBy,
    })
    .from(staffAttendance)
    .innerJoin(users, eq(users.id, staffAttendance.staffId))
    .where(and(...conditions))
    .orderBy(desc(staffAttendance.date), asc(users.name))

  return NextResponse.json({ records })
}
