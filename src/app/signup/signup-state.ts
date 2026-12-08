/**
 * Signup form state, shared by the server action and the client form.
 *
 * This lives outside `actions.ts` on purpose: a `'use server'` module only
 * exports async functions, so a constant imported from there arrives as
 * `undefined` in the browser.
 */
export type SignupValues = {
  schoolName: string
  slug: string
  primary: string
  accent: string
  adminName: string
  adminEmail: string
}

export type SignupState = {
  errors: Record<string, string>
  /** Echoed back so a failed no-JS submit does not empty the form. */
  values: Partial<SignupValues>
  /** Form-level message: rate limits and anything not tied to one field. */
  message?: string
}

export const initialSignupState: SignupState = { errors: {}, values: {} }

export const SIGNUP_FIELDS = [
  'schoolName',
  'slug',
  'primary',
  'accent',
  'adminName',
  'adminEmail',
  'adminPassword',
] as const
