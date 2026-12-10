'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { clientKey, describeWait, rateLimit } from '@/lib/rate-limit'
import { createSchoolWithAdmin } from '@/lib/schools'
import { auth } from '@/lib/auth'
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { linkGuardianByPhone } from '@/lib/guardians'
import type { Tenant } from '@/lib/tenant'
import { getTenant } from '@/lib/tenant'

import type { SignupState, SignupValues } from './signup-state'

/**
 * Signup as a server action.
 *
 * Called through `<form action={...}>`, so it works with JavaScript switched
 * off: the browser posts every field, the action validates, and the page is
 * re-rendered with errors attached to the fields that caused them.
 */

/** Five school creations per hour per address. Creating one is rare. */
const SIGNUP_LIMIT = 5
const SIGNUP_WINDOW_MS = 60 * 60 * 1000

/** School-specific signups per hour per address. */
const JOIN_SCHOOL_LIMIT = 10
const JOIN_SCHOOL_WINDOW_MS = 60 * 60 * 1000

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

export async function signupAction(
  _previous: SignupState,
  formData: FormData
): Promise<SignupState> {
  const values: SignupValues = {
    schoolName: read(formData, 'schoolName'),
    slug: read(formData, 'slug'),
    primary: read(formData, 'primary'),
    accent: read(formData, 'accent'),
    adminName: read(formData, 'adminName'),
    adminEmail: read(formData, 'adminEmail'),
  }

  const requestHeaders = await headers()
  const limit = await rateLimit(
    `signup:${clientKey(requestHeaders)}`,
    SIGNUP_LIMIT,
    SIGNUP_WINDOW_MS
  )

  if (!limit.ok) {
    return {
      errors: {},
      values,
      message: `Too many schools created from this connection. Try again in ${describeWait(limit.retryAfterMs)}.`,
    }
  }

  const result = await createSchoolWithAdmin(
    { ...values, adminPassword: read(formData, 'adminPassword') },
    requestHeaders
  )

  if (!result.ok) {
    return { errors: result.errors, values }
  }

  // Signs the new admin in (the action created their session) and lands them
  // in their own school's portal.
  redirect(`/s/${result.slug}/dashboard`)
}

/* ------------------------------------------------------------
 * School-specific signup: parent or student joins an existing school.
 * Reached via /s/<slug>/signup; the tenant header is set by middleware.
 * ---------------------------------------------------------- */

export type JoinSchoolValues = {
  name: string
  email: string
  role: 'parent' | 'student'
  phone: string
}

export type JoinSchoolState = {
  errors: Record<string, string>
  values: Partial<JoinSchoolValues>
  message?: string
}

export const initialJoinSchoolState: JoinSchoolState = { errors: {}, values: {} }

/** Five school joins per hour per address. */
const JOIN_SCHOOL_RATE = 10
const JOIN_SCHOOL_WINDOW = 60 * 60 * 1000

export async function joinSchoolAction(
  _previous: JoinSchoolState,
  formData: FormData
): Promise<JoinSchoolState> {
  const tenant = await getTenant()
  if (!tenant) {
    return { errors: {}, values: {}, message: 'No school context. Sign up for a new school instead.' }
  }

  const values: JoinSchoolValues = {
    name: read(formData, 'name'),
    email: read(formData, 'email'),
    role: (read(formData, 'role') as 'parent' | 'student') ?? 'parent',
    phone: read(formData, 'phone'),
  }

  const errors: Record<string, string> = {}

  if (!values.name.trim()) errors.name = 'Enter your full name.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim()))
    errors.email = 'Enter a valid email address.'
  if (values.role !== 'parent' && values.role !== 'student') errors.role = 'Select parent or student.'
  if (values.role === 'parent' && !values.phone.trim())
    errors.phone = 'Parents must provide a phone number so we can link you to your child.'

  if (Object.keys(errors).length > 0) {
    return { errors, values }
  }

  const requestHeaders = await headers()
  const limit = await rateLimit(
    `joinschool:${clientKey(requestHeaders)}`,
    JOIN_SCHOOL_RATE,
    JOIN_SCHOOL_WINDOW
  )
  if (!limit.ok) {
    return {
      errors: {},
      values,
      message: `Too many sign-up attempts from this connection. Try again in ${describeWait(limit.retryAfterMs)}.`,
    }
  }

  // Create the Better Auth account. schoolId and role are input:false, so they
  // must be assigned server-side afterwards.
  try {
    await auth.api.signUpEmail({
      body: { email: values.email, password: read(formData, 'password'), name: values.name },
      headers: requestHeaders,
    })
  } catch {
    return {
      errors: { email: 'That email already has an account. Sign in instead.' },
      values,
    }
  }

  // Look up the just-created user so we can assign school/role and (for parents)
  // auto-link to children by guardian phone.
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, values.email))
    .limit(1)

  if (!user) {
    return { errors: {}, values, message: 'Account created but could not be linked to the school. Contact support.' }
  }

  await db
    .update(users)
    .set({ schoolId: tenant.id, role: values.role, isActive: true })
    .where(eq(users.id, user.id))

  // If this is a parent, try to auto-link to any student whose guardian phone
  // matches. If no match yet, the parent can still log in; an admin can link
  // them later from Setup → Parents.
  if (values.role === 'parent') {
    await linkGuardianByPhone(tenant, user.id, values.phone)
  }

  redirect(`/s/${tenant.slug}/login?joined=1`)
}
