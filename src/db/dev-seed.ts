import { eq } from 'drizzle-orm'

import { db, ensureMigrations } from '@/db'
import { schools, users } from '@/db/schema'
import { auth } from '@/lib/auth'
import { seedDemoFees } from '@/db/dev-seed-fees'

/**
 * Development fixtures, created on first request in development only.
 *
 * PGlite allows a single process per data directory, so a separate seed script
 * could not run while `npm run dev` is up — seeding in-process is the way to
 * get a working login without a second connection.
 *
 * Two schools on purpose: the tenancy test is "school B cannot reach school
 * A's data", which needs a second tenant. Real onboarding (the signup wizard)
 * replaces this; it is not used in production and never inserts twice.
 */
type Fixture = {
  slug: string
  name: string
  admin: { name: string; email: string; password: string }
  settings?: Record<string, unknown>
}

const fixtures: Fixture[] = [
  {
    slug: 'greenfield',
    name: 'Greenfield College',
    admin: { name: 'Ada Okonkwo', email: 'ada@greenfield.edu.ng', password: 'greenfield2026' },
    settings: { motto: 'Knowledge and character', address: '12 Awolowo Road, Ikoyi, Lagos' },
  },
  {
    slug: 'hillcrest',
    name: 'Hillcrest Academy',
    admin: { name: 'Bola Adeyemi', email: 'bola@hillcrest.edu.ng', password: 'hillcrest2026' },
    settings: { motto: 'Rise and shine', address: '4 Ahmadu Bello Way, Kaduna' },
  },
]

/** Shown on the sign-in page in development. */
export const demoCredentials = {
  email: fixtures[0].admin.email,
  password: fixtures[0].admin.password,
}

export const DEMO_SLUG = fixtures[0].slug

let seeding: Promise<void> | null = null

export function ensureDemoSchool(): Promise<void> {
  seeding ??= seed()
  return seeding
}

async function seed() {
  await ensureMigrations()

  for (const fixture of fixtures) {
    const [existingSchool] = await db
      .select()
      .from(schools)
      .where(eq(schools.slug, fixture.slug))
      .limit(1)

    const school =
      existingSchool ??
      (
        await db
          .insert(schools)
          .values({
            slug: fixture.slug,
            name: fixture.name,
            settings: fixture.settings ?? {},
          })
          .returning()
      )[0]

    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, fixture.admin.email))
      .limit(1)

    if (existingUser) continue

    await auth.api.signUpEmail({
      body: {
        email: fixture.admin.email,
        password: fixture.admin.password,
        name: fixture.admin.name,
      },
    })

    // schoolId is input:false in the auth config, so it is assigned here —
    // server side, after the account exists. Never from a request body.
    await db
      .update(users)
      .set({ schoolId: school.id, role: 'admin' })
      .where(eq(users.email, fixture.admin.email))
  }

  // Fees, classes, terms, students and the parent demo account. Kept in its
  // own module so the fee demo can be read (and changed) in isolation; it is
  // idempotent and only runs in development.
  await seedDemoFees()
}
