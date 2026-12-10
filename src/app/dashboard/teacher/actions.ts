'use server'

import { db } from '@/db'
import {
  classArms,
  classes,
  classSubjects,
  subjects,
  users,
  exams,
  academicTerms,
} from '@/db/schema'
import { and, asc, eq, desc } from 'drizzle-orm'
import { requireAcademicTenant } from '@/lib/tenant'
import type { Tenant } from '@/lib/tenant'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

export type TeacherArm = {
  id: string
  className: string
  armName: string
  label: string
  role: 'class teacher' | 'subject teacher'
  subjects: { id: string; name: string; code: string | null }[]
}

/** Arms this teacher is responsible for, with the subjects they teach in each. */
export async function listTeacherDashboardArms(tenant: Tenant, teacherId: string): Promise<TeacherArm[]> {
  // Arms where this teacher is the class teacher
  const classTeacherArms = await db
    .select({
      id: classArms.id,
      className: classes.name,
      armName: classArms.name,
      classTeacherId: classArms.classTeacherId,
    })
    .from(classArms)
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .where(
      and(
        eq(classArms.schoolId, tenant.id),
        eq(classArms.classTeacherId, teacherId)
      )
    )

  // Arms where this teacher teaches at least one subject
  const subjectTeacherRows = await db
    .select({
      id: classArms.id,
      className: classes.name,
      armName: classArms.name,
      subjectId: subjects.id,
      subjectName: subjects.name,
      subjectCode: subjects.code,
    })
    .from(classSubjects)
    .innerJoin(classArms, eq(classArms.id, classSubjects.armId))
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .innerJoin(subjects, eq(subjects.id, classSubjects.subjectId))
    .where(
      and(
        eq(classArms.schoolId, tenant.id),
        eq(classSubjects.teacherId, teacherId)
      )
    )

  const armMap = new Map<string, TeacherArm>()

  for (const arm of classTeacherArms) {
    armMap.set(arm.id, {
      id: arm.id,
      className: arm.className,
      armName: arm.armName,
      label: `${arm.className} ${arm.armName}`,
      role: 'class teacher',
      subjects: [],
    })
  }

  for (const row of subjectTeacherRows) {
    let arm = armMap.get(row.id)
    if (!arm) {
      arm = {
        id: row.id,
        className: row.className,
        armName: row.armName,
        label: `${row.className} ${row.armName}`,
        role: 'subject teacher',
        subjects: [],
      }
      armMap.set(row.id, arm)
    }
    arm.subjects.push({ id: row.subjectId, name: row.subjectName, code: row.subjectCode })
  }

  return [...armMap.values()].sort((a, b) => a.label.localeCompare(b.label))
}

/** Recent exams for the teacher's arms, so they can jump straight to mark entry. */
export type RecentExam = {
  id: string
  name: string
  armLabel: string
  term: string | null
}

export async function listTeacherRecentExams(tenant: Tenant, teacherId: string): Promise<RecentExam[]> {
  const armIds = await db
    .select({ id: classArms.id })
    .from(classArms)
    .where(
      and(
        eq(classArms.schoolId, tenant.id),
        eq(classArms.classTeacherId, teacherId)
      )
    )

  const subjectArmIds = await db
    .select({ armId: classSubjects.armId })
    .from(classSubjects)
    .where(
      and(
        eq(classSubjects.schoolId, tenant.id),
        eq(classSubjects.teacherId, teacherId)
      )
    )

  const allArmIds = new Set([
    ...armIds.map((a) => a.id),
    ...subjectArmIds.map((a) => a.armId),
  ])

  if (allArmIds.size === 0) return []

  const rows = await db
    .select({
      id: exams.id,
      name: exams.name,
      armId: exams.armId,
      armName: classArms.name,
      className: classes.name,
      term: academicTerms.session,
    })
    .from(exams)
    .innerJoin(classArms, eq(classArms.id, exams.armId))
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .leftJoin(academicTerms, eq(academicTerms.id, exams.termId))
    .where(
      and(
        eq(exams.schoolId, tenant.id),
        ...[...allArmIds].map((aid) => eq(exams.armId, aid))
      )
    )
    .orderBy(desc(exams.createdAt))
    .limit(10)

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    armLabel: `${row.className} ${row.armName}`,
    term: row.term ?? null,
  }))
}
