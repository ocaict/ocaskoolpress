'use server'

import {
  assignSubject,
  createArm,
  createClass,
  createSubject,
  createTerm,
  deleteArm,
  deleteAssignment,
  deleteClass,
  deleteSubject,
  deleteTerm,
  saveGrading,
  setCurrentTerm,
  updateArm,
} from '@/lib/academics'
import { db } from '@/db'
import { schools } from '@/db/schema'
import { eq, sql } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'

import type { SetupState } from './setup-state'

/**
 * Setup actions.
 *
 * Every one re-checks that the caller is an admin of the tenant on the request,
 * because a server action is a public endpoint: the page that rendered the
 * button proves nothing, and the id in the form could belong to any school.
 *
 * All of them are called through `<form action={...}>`, so they work with
 * JavaScript disabled and errors come back as rendered text.
 */

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const readInt = (formData: FormData, key: string): number => {
  const parsed = Number.parseInt(read(formData, key), 10)
  return Number.isNaN(parsed) ? Number.NaN : parsed
}

const succeeded = (previous: SetupState): SetupState => ({
  errors: {},
  ok: true,
  done: previous.done + 1,
})

const failed = (previous: SetupState, errors: Record<string, string>): SetupState => ({
  errors,
  done: previous.done,
})

/* ------------------------------------------------------------------ terms */

export async function addTermAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await createTerm(tenant, {
    session: read(formData, 'session'),
    termNumber: readInt(formData, 'termNumber'),
    startsOn: read(formData, 'startsOn'),
    endsOn: read(formData, 'endsOn'),
    makeCurrent: read(formData, 'makeCurrent') === 'on',
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function setCurrentTermAction(formData: FormData): Promise<void> {
  const { tenant } = await requireAdminTenant()
  await setCurrentTerm(tenant, read(formData, 'termId'))
}

export async function deleteTermAction(formData: FormData): Promise<void> {
  const { tenant } = await requireAdminTenant()
  await deleteTerm(tenant, read(formData, 'termId'))
}

/* ---------------------------------------------------------------- classes */

export async function addClassAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await createClass(tenant, {
    name: read(formData, 'name'),
    level: readInt(formData, 'level'),
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function deleteClassAction(formData: FormData): Promise<void> {
  const { tenant } = await requireAdminTenant()
  await deleteClass(tenant, read(formData, 'classId'))
}

export async function addArmAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await createArm(tenant, {
    classId: read(formData, 'classId'),
    name: read(formData, 'name'),
    capacity: readInt(formData, 'capacity'),
    classTeacherId: read(formData, 'classTeacherId') || null,
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function updateArmAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await updateArm(tenant, {
    armId: read(formData, 'armId'),
    capacity: readInt(formData, 'capacity'),
    classTeacherId: read(formData, 'classTeacherId') || null,
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function deleteArmAction(formData: FormData): Promise<void> {
  const { tenant } = await requireAdminTenant()
  await deleteArm(tenant, read(formData, 'armId'))
}

/* --------------------------------------------------------------- subjects */

export async function addSubjectAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await createSubject(tenant, {
    name: read(formData, 'name'),
    code: read(formData, 'code'),
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function deleteSubjectAction(formData: FormData): Promise<void> {
  const { tenant } = await requireAdminTenant()
  await deleteSubject(tenant, read(formData, 'subjectId'))
}

export async function assignSubjectAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const result = await assignSubject(tenant, {
    armId: read(formData, 'armId'),
    subjectId: read(formData, 'subjectId'),
    teacherId: read(formData, 'teacherId') || null,
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

export async function deleteAssignmentAction(formData: FormData): Promise<void> {
  const { tenant } = await requireAdminTenant()
  await deleteAssignment(tenant, read(formData, 'assignmentId'))
}

/* ---------------------------------------------------------------- grading */

const MAX_COMPONENT_ROWS = 6
const MAX_BAND_ROWS = 12

/**
 * Grading is replaced wholesale rather than edited row by row: the weights are
 * only meaningful as a set that totals 100, so a partial write could leave a
 * school unable to compute a result.
 */
export async function saveGradingAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const components: { name: string; weight: number }[] = []
  for (let index = 0; index < MAX_COMPONENT_ROWS; index += 1) {
    const name = read(formData, `component-${index}-name`).trim()
    if (!name) continue
    components.push({ name, weight: readInt(formData, `component-${index}-weight`) })
  }

  const bands: { label: string; minScore: number; maxScore: number; remark: string }[] = []
  for (let index = 0; index < MAX_BAND_ROWS; index += 1) {
    const label = read(formData, `band-${index}-label`).trim()
    if (!label) continue
    bands.push({
      label,
      minScore: readInt(formData, `band-${index}-min`),
      maxScore: readInt(formData, `band-${index}-max`),
      remark: read(formData, `band-${index}-remark`),
    })
  }

  const result = await saveGrading(tenant, {
    components,
    bands,
    passMark: readInt(formData, 'passMark'),
  })

  return result.ok ? succeeded(previous) : failed(previous, result.errors)
}

/* ---------------------------------------------------------------- settings */

export async function saveSchoolSettingsAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const errors: Record<string, string> = {}

  const address = read(formData, 'address').trim()
  if (address.length > 0 && address.length < 5) {
    errors.address = 'Address is too short.'
  }

  const phone = read(formData, 'phone').trim().replace(/[\s\-()]/g, '')
  if (phone.length > 0) {
    const phonePattern = /^(\+?234|0)?[789]\d{9}$/i
    if (!phonePattern.test(phone)) {
      errors.phone = 'Enter a valid Nigerian phone number (e.g. 08031234567 or +2348031234567).'
    }
  }

  const principalName = read(formData, 'principalName').trim()
  if (principalName.length > 0 && principalName.length < 2) {
    errors.principalName = 'Principal name is too short.'
  }

  const motto = read(formData, 'motto').trim()
  if (motto.length > 0 && motto.length < 2) {
    errors.motto = 'Motto is too short.'
  }

  if (Object.keys(errors).length > 0) return failed(previous, errors)

  await db
    .update(schools)
    .set({
      settings: sql`${schools.settings} || ${JSON.stringify({
        address,
        phone,
        principalName,
        motto,
      })}::jsonb`,
      updatedAt: new Date(),
    })
    .where(eq(schools.id, tenant.id))

  return succeeded(previous)
}

