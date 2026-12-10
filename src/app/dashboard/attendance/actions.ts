import { and, asc, eq, inArray, sql } from 'drizzle-orm'

import { db } from '@/db'
import { attendance, classArms, classes, staffAttendance, users } from '@/db/schema'
import { requireAcademicTenant } from '@/lib/tenant'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'

export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'] as const
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

/** Every arm an admin/teacher can take a register for. */
export async function listAttendanceArms(tenant: Tenant) {
  return db
    .select({
      id: classArms.id,
      className: classes.name,
      armName: classArms.name,
      level: classes.level,
    })
    .from(classArms)
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .where(eq(classArms.schoolId, tenant.id))
    .orderBy(asc(classes.level), asc(classArms.name))
}

export type RegisterRow = {
  studentId: string
  studentName: string
  status: AttendanceStatus
  reason: string | null
}

/** The register for one arm and day, with unsaved students defaulted to present. */
export async function getAttendanceRegister(
  tenant: Tenant,
  armId: string,
  date: string
): Promise<{ armLabel: string; rows: RegisterRow[] } | null> {
  const [arm] = await db
    .select({
      id: classArms.id,
      className: classes.name,
      armName: classArms.name,
    })
    .from(classArms)
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .where(and(eq(classArms.id, armId), eq(classArms.schoolId, tenant.id)))
    .limit(1)

  if (!arm) return null

  const students = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student'),
        eq(users.classArmId, armId)
      )
    )
    .orderBy(asc(users.name))

  if (students.length === 0) {
    return { armLabel: `${arm.className} ${arm.armName}`, rows: [] }
  }

  const marks = await db
    .select({
      studentId: attendance.studentId,
      status: attendance.status,
      reason: attendance.reason,
    })
    .from(attendance)
    .where(
      and(
        eq(attendance.schoolId, tenant.id),
        eq(attendance.date, date),
        inArray(
          attendance.studentId,
          students.map((student) => student.id)
        )
      )
    )

  const byStudent = new Map(marks.map((mark) => [mark.studentId, mark]))

  return {
    armLabel: `${arm.className} ${arm.armName}`,
    rows: students.map((student) => {
      const saved = byStudent.get(student.id)
      const status = ATTENDANCE_STATUSES.includes(saved?.status as AttendanceStatus)
        ? (saved!.status as AttendanceStatus)
        : 'present'
      return {
        studentId: student.id,
        studentName: student.name,
        status,
        reason: saved?.reason ?? null,
      }
    }),
  }
}

/** Save a whole arm's register in one submit. */
export async function saveAttendanceAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  'use server'

  const { user, tenant } = await requireAcademicTenant()

  const armId = read(formData, 'armId')
  const date = read(formData, 'date')

  const errors: Record<string, string> = {}
  if (!armId) errors.armId = 'Select a class arm.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.date = 'Select a valid date.'

  if (Object.keys(errors).length > 0) return { errors, done: previous.done }

  const [arm] = await db
    .select({ id: classArms.id })
    .from(classArms)
    .where(and(eq(classArms.id, armId), eq(classArms.schoolId, tenant.id)))
    .limit(1)

  if (!arm) return { errors: { armId: 'That class arm is not in this school.' }, done: previous.done }

  const students = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.role, 'student'),
        eq(users.classArmId, armId)
      )
    )

  if (students.length === 0) {
    return { errors: {}, message: 'There are no students in that arm yet.', done: previous.done }
  }

  const values = students.map((student) => {
    const requested = read(formData, `status_${student.id}`) as AttendanceStatus
    const status = ATTENDANCE_STATUSES.includes(requested) ? requested : 'present'
    const reason = read(formData, `reason_${student.id}`).trim() || null
    return {
      schoolId: tenant.id,
      studentId: student.id,
      date,
      status,
      reason,
      markedBy: user.id,
      updatedAt: new Date(),
    }
  })

  await db
    .insert(attendance)
    .values(values)
    .onConflictDoUpdate({
      target: [attendance.schoolId, attendance.studentId, attendance.date],
      set: {
        status: sql`excluded.status`,
        reason: sql`excluded.reason`,
        markedBy: sql`excluded.marked_by`,
        updatedAt: new Date(),
      },
    })

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    successMessage: `Register saved for ${students.length} student${students.length === 1 ? '' : 's'}.`,
  }
}

/* ------------------------------------------------------------
 * Staff attendance
 * ---------------------------------------------------------- */

export type StaffAttendanceRow = {
  staffId: string
  staffName: string
  staffRole: string
  status: AttendanceStatus
  reason: string | null
}

/** Every staff member (non-student) in the school, for attendance marking. */
export async function listStaffForAttendance(tenant: Tenant) {
  return db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
    })
    .from(users)
    .where(
      and(
        eq(users.schoolId, tenant.id),
        eq(users.isActive, true)
      )
    )
    .orderBy(asc(users.name))
}

/** The staff attendance register for one day, defaulting to present. */
export async function getStaffAttendanceRegister(
  tenant: Tenant,
  date: string
): Promise<{ rows: StaffAttendanceRow[] }> {
  const staff = await listStaffForAttendance(tenant)

  if (staff.length === 0) {
    return { rows: [] }
  }

  const marks = await db
    .select({
      staffId: staffAttendance.staffId,
      status: staffAttendance.status,
      reason: staffAttendance.reason,
    })
    .from(staffAttendance)
    .where(
      and(
        eq(staffAttendance.schoolId, tenant.id),
        eq(staffAttendance.date, date),
        inArray(
          staffAttendance.staffId,
          staff.map((s) => s.id)
        )
      )
    )

  const byStaff = new Map(marks.map((mark) => [mark.staffId, mark]))

  return {
    rows: staff.map((s) => {
      const saved = byStaff.get(s.id)
      const status = ATTENDANCE_STATUSES.includes(saved?.status as AttendanceStatus)
        ? (saved!.status as AttendanceStatus)
        : 'present'
      return {
        staffId: s.id,
        staffName: s.name,
        staffRole: s.role ?? 'staff',
        status,
        reason: saved?.reason ?? null,
      }
    }),
  }
}

/** Save a whole school's staff attendance in one submit. */
export async function saveStaffAttendanceAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  'use server'

  const { user, tenant } = await requireAcademicTenant()

  const date = read(formData, 'date')

  const errors: Record<string, string> = {}
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.date = 'Select a valid date.'

  if (Object.keys(errors).length > 0) return { errors, done: previous.done }

  const staff = await listStaffForAttendance(tenant)

  if (staff.length === 0) {
    return { errors: {}, message: 'There are no staff members in this school yet.', done: previous.done }
  }

  const values = staff.map((s) => {
    const requested = read(formData, `status_${s.id}`) as AttendanceStatus
    const status = ATTENDANCE_STATUSES.includes(requested) ? requested : 'present'
    const reason = read(formData, `reason_${s.id}`).trim() || null
    return {
      schoolId: tenant.id,
      staffId: s.id,
      date,
      status,
      reason,
      markedBy: user.id,
      updatedAt: new Date(),
    }
  })

  await db
    .insert(staffAttendance)
    .values(values)
    .onConflictDoUpdate({
      target: [staffAttendance.schoolId, staffAttendance.staffId, staffAttendance.date],
      set: {
        status: sql`excluded.status`,
        reason: sql`excluded.reason`,
        markedBy: sql`excluded.marked_by`,
        updatedAt: new Date(),
      },
    })

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    successMessage: `Staff attendance saved for ${staff.length} staff member${staff.length === 1 ? '' : 's'}.`,
  }
}
