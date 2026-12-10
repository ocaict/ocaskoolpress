'use server'

import { db } from '@/db'
import { classArms, classes, users } from '@/db/schema'
import { eq, and } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import { isValidNigerianPhone, normalizePhone } from '@/lib/phone'
import { linkStudentByGuardianPhone } from '@/lib/guardians'
import { headerKey, parseCsv } from '@/lib/csv'

import type { SetupState } from '@/app/dashboard/setup/setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

export async function addStudentAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const name = read(formData, 'name').trim()
  const email = read(formData, 'email').trim()
  const classArmId = read(formData, 'classArmId')
  const guardianPhone = normalizePhone(read(formData, 'guardianPhone'))
  const admissionNumber = read(formData, 'admissionNumber').trim()
  const dateOfBirth = read(formData, 'dateOfBirth') || null
  const gender = read(formData, 'gender').trim() || null
  const admissionDate = read(formData, 'admissionDate') || null

  const errors: Record<string, string> = {}

  if (!name) {
    errors.name = 'Student name is required.'
  }
  if (!email) {
    errors.email = 'Student email is required.'
  }
  if (!classArmId) {
    errors.classArmId = 'Select a class arm.'
  }
  if (guardianPhone && !isValidNigerianPhone(guardianPhone)) {
    errors.guardianPhone = 'Enter a valid Nigerian phone number, or leave it blank.'
  }
  if (gender && !['male', 'female', 'other'].includes(gender)) {
    errors.gender = 'Select a valid gender.'
  }
  if (dateOfBirth && Number.isNaN(Date.parse(dateOfBirth))) {
    errors.dateOfBirth = 'Enter a valid date of birth.'
  }
  if (admissionDate && Number.isNaN(Date.parse(admissionDate))) {
    errors.admissionDate = 'Enter a valid admission date.'
  }

  if (Object.keys(errors).length > 0) {
    return { errors, done: previous.done }
  }

  const arm = await findArm(tenant.id, classArmId)
  if (!arm) {
    return { errors: { classArmId: 'That class arm does not exist for this school.' }, done: previous.done }
  }

  // A school's admission number is the stable identifier; email is the login.
  if (admissionNumber) {
    const [existingAdmission] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.schoolId, tenant.id),
          eq(users.admissionNumber, admissionNumber)
        )
      )
      .limit(1)
    if (existingAdmission) {
      return {
        errors: { admissionNumber: 'That admission number is already in use.' },
        done: previous.done,
      }
    }
  }

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, email), eq(users.schoolId, tenant.id)))
    .limit(1)

  if (existing) {
    return { errors: { email: 'A user with this email already exists.' }, done: previous.done }
  }

  const studentId = crypto.randomUUID()
  await db.insert(users).values({
    id: studentId,
    name,
    email,
    schoolId: tenant.id,
    role: 'student' as const,
    isActive: true,
    classArmId,
    guardianPhone: guardianPhone || null,
    admissionNumber: admissionNumber || null,
    dateOfBirth,
    gender,
    admissionDate,
  })

  if (guardianPhone) {
    await linkStudentByGuardianPhone(tenant, studentId, guardianPhone)
  }

  return { errors: {}, ok: true, done: previous.done + 1, message: 'Student added successfully.' }
}

/** Move a student into a class arm, so fee structures can bill them. */
export async function setStudentClassAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const studentId = read(formData, 'studentId')
  const classArmId = read(formData, 'classArmId')
  const guardianPhone = normalizePhone(read(formData, 'guardianPhone'))

  const errors: Record<string, string> = {}
  if (!studentId) errors.studentId = 'Select a student.'
  if (!classArmId) errors.classArmId = 'Select a class arm.'
  if (guardianPhone && !isValidNigerianPhone(guardianPhone)) {
    errors.guardianPhone = 'Enter a valid Nigerian phone number, or leave it blank.'
  }
  if (Object.keys(errors).length > 0) return { errors, done: previous.done }

  const [student] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.id, studentId), eq(users.schoolId, tenant.id), eq(users.role, 'student')))
    .limit(1)

  if (!student) {
    return { errors: { studentId: 'That student does not exist for this school.' }, done: previous.done }
  }

  const arm = await findArm(tenant.id, classArmId)
  if (!arm) {
    return { errors: { classArmId: 'That class arm does not exist for this school.' }, done: previous.done }
  }

  await db
    .update(users)
    .set({ classArmId, guardianPhone: guardianPhone || null, updatedAt: new Date() })
    .where(and(eq(users.id, studentId), eq(users.schoolId, tenant.id)))

  if (guardianPhone) {
    await linkStudentByGuardianPhone(tenant, studentId, guardianPhone)
  }

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    successMessage: `${student.name} moved to ${arm}.`,
  }
}

/** A class arm belonging to this school, as a display label, or null. */
async function findArm(schoolId: string, classArmId: string): Promise<string | null> {
  const [arm] = await db
    .select({ name: classArms.name })
    .from(classArms)
    .where(and(eq(classArms.id, classArmId), eq(classArms.schoolId, schoolId)))
    .limit(1)
  return arm?.name ?? null
}

/**
 * CSV import — Phase 3.
 *
 * Expected header row (order does not matter):
 *   name, email, classArm, admissionNumber, guardianPhone, dateOfBirth,
 *   gender, admissionDate
 *
 * Rows are validated first. Valid rows are inserted; invalid rows come back in
 * the same error list as `row 4: …`, so an admin can fix the file and retry.
 */
export async function importStudentsAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const file = formData.get('csvFile')
  const pasted = formData.get('csvText')
  const text =
    file instanceof File && file.size > 0
      ? await file.text()
      : typeof pasted === 'string'
        ? pasted
        : ''

  if (!text.trim()) {
    return { errors: { csv: 'Paste CSV text or choose a CSV file.' }, done: previous.done }
  }

  const rows = parseCsv(text)
  if (rows.length < 2) {
    return {
      errors: { csv: 'The CSV needs a header row and at least one student.' },
      done: previous.done,
    }
  }

  const headers = rows[0].map(headerKey)
  const column = (...names: string[]): number =>
    headers.findIndex((header) => names.includes(header))

  const nameAt = column('name', 'studentname', 'fullname')
  const emailAt = column('email', 'studentemail')
  const armAt = column('classarm', 'arm', 'class')
  const admissionAt = column('admissionnumber', 'admissionno', 'admission')
  const guardianAt = column('guardianphone', 'phone', 'parentphone')
  const dobAt = column('dateofbirth', 'dob')
  const genderAt = column('gender', 'sex')
  const admissionDateAt = column('admissiondate', 'dateofadmission')

  if (nameAt < 0 || emailAt < 0 || armAt < 0) {
    return {
      errors: {
        csv: 'The header must include name, email and classArm (or arm).',
      },
      done: previous.done,
    }
  }

  const armRows = await db
    .select({
      id: classArms.id,
      className: classes.name,
      armName: classArms.name,
    })
    .from(classArms)
    .innerJoin(classes, eq(classes.id, classArms.classId))
    .where(eq(classArms.schoolId, tenant.id))

  const armByLabel = new Map<string, string>()
  const armNameCounts = new Map<string, number>()
  for (const arm of armRows) {
    const full = `${arm.className} ${arm.armName}`.toLowerCase().replace(/\s+/g, ' ').trim()
    armByLabel.set(full, arm.id)
    const key = arm.armName.toLowerCase().trim()
    armNameCounts.set(key, (armNameCounts.get(key) ?? 0) + 1)
  }
  for (const arm of armRows) {
    const key = arm.armName.toLowerCase().trim()
    if (armNameCounts.get(key) === 1) armByLabel.set(key, arm.id)
  }

  const existing = await db
    .select({
      email: users.email,
      admissionNumber: users.admissionNumber,
    })
    .from(users)
    .where(eq(users.schoolId, tenant.id))

  const seenEmails = new Set(existing.map((row) => row.email.toLowerCase()))
  const seenAdmissions = new Set(
    existing
      .map((row) => row.admissionNumber)
      .filter((value): value is string => Boolean(value))
  )

  const errors: Record<string, string> = {}
  const valid: {
    line: number
    name: string
    email: string
    classArmId: string
    admissionNumber: string | null
    guardianPhone: string | null
    dateOfBirth: string | null
    gender: string | null
    admissionDate: string | null
  }[] = []

  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index]
    const line = index + 1
    const cell = (at: number): string => (at >= 0 ? (row[at] ?? '').trim() : '')

    const name = cell(nameAt)
    const email = cell(emailAt).toLowerCase()
    const rawArm = cell(armAt)
    const admissionNumber = cell(admissionAt) || null
    const guardianPhone = normalizePhone(cell(guardianAt)) || null
    const dateOfBirth = cell(dobAt) || null
    const gender = cell(genderAt).toLowerCase() || null
    const admissionDate = cell(admissionDateAt) || null

    const problems: string[] = []
    if (!name) problems.push('name is blank')
    if (!email || !email.includes('@')) problems.push('email is invalid')
    if (!rawArm) problems.push('class arm is blank')
    if (gender && !['male', 'female', 'other'].includes(gender)) problems.push('gender is invalid')
    if (guardianPhone && !isValidNigerianPhone(guardianPhone)) problems.push('guardian phone is invalid')
    if (dateOfBirth && Number.isNaN(Date.parse(dateOfBirth))) problems.push('date of birth is invalid')
    if (admissionDate && Number.isNaN(Date.parse(admissionDate))) problems.push('admission date is invalid')

    const classArmId = armByLabel.get(rawArm.toLowerCase().replace(/\s+/g, ' ').trim())
    if (!classArmId) problems.push(`class arm "${rawArm}" was not found`)
    if (seenEmails.has(email)) problems.push('email already exists')
    if (admissionNumber && seenAdmissions.has(admissionNumber)) {
      problems.push('admission number already exists')
    }

    if (problems.length > 0) {
      if (Object.keys(errors).length < 15) errors[`row ${line}`] = problems.join('; ')
      continue
    }

    seenEmails.add(email)
    if (admissionNumber) seenAdmissions.add(admissionNumber)

    valid.push({
      line,
      name,
      email,
      classArmId: classArmId!,
      admissionNumber,
      guardianPhone,
      dateOfBirth,
      gender,
      admissionDate,
    })
  }

  let imported = 0
  for (const student of valid) {
    const studentId = crypto.randomUUID()
    try {
      await db.insert(users).values({
        id: studentId,
        name: student.name,
        email: student.email,
        schoolId: tenant.id,
        role: 'student',
        classArmId: student.classArmId,
        guardianPhone: student.guardianPhone,
        admissionNumber: student.admissionNumber,
        dateOfBirth: student.dateOfBirth,
        gender: student.gender,
        admissionDate: student.admissionDate,
        isActive: true,
      })
      imported += 1
      if (student.guardianPhone) {
        await linkStudentByGuardianPhone(tenant, studentId, student.guardianPhone)
      }
    } catch {
      if (Object.keys(errors).length < 15) {
        errors[`row ${student.line}`] = 'database rejected this row (duplicate email or admission number?)'
      }
    }
  }

  const failed = rows.length - 1 - imported
  return {
    errors,
    ok: imported > 0,
    done: imported > 0 ? previous.done + 1 : previous.done,
    successMessage: imported > 0 ? `Imported ${imported} student${imported === 1 ? '' : 's'}.` : undefined,
    message:
      failed > 0
        ? `${failed} row${failed === 1 ? '' : 's'} could not be imported. Fix the listed rows and retry.`
        : undefined,
  }
}