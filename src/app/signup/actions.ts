'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { clientKey, describeWait, rateLimit } from '@/lib/rate-limit'
import { createSchoolWithAdmin } from '@/lib/schools'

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
