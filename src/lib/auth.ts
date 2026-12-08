import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'

import { db } from '@/db'
import { accounts, sessions, users, verifications } from '@/db/schema'

/**
 * Auth server.
 *
 * Email + password only until the Resend phase; magic link and email
 * verification arrive with a working mailbox.
 *
 * `schoolId` and `role` are declared `input: false`: Better Auth then refuses
 * to take them from a request body. A user's school is assigned server-side
 * when the school is created, never by the client. That is the first half of
 * the tenancy rule; the other half is the tenant-aware repository layer.
 */
const DEV_SECRET = 'dev-only-insecure-secret-change-me-32chars'

/**
 * Fail loudly at runtime, not at build time — `next build` imports this module
 * before any secret is configured.
 */
if (
  process.env.NODE_ENV === 'production' &&
  !process.env.BETTER_AUTH_SECRET &&
  process.env.NEXT_PHASE !== 'phase-production-build'
) {
  throw new Error('BETTER_AUTH_SECRET must be set in production')
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  secret: process.env.BETTER_AUTH_SECRET ?? DEV_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  emailAndPassword: {
    enabled: true,
    // No mailbox yet. Turned on in the notifications phase.
    requireEmailVerification: false,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      schoolId: { type: 'string', required: false, input: false },
      role: { type: 'string', required: false, input: false },
      isActive: { type: 'boolean', required: false, input: false, defaultValue: true },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  advanced: {
    cookiePrefix: 'ocas',
  },
  plugins: [nextCookies()],
})

export type Session = typeof auth.$Infer.Session
