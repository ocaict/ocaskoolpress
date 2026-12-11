import { eq } from 'drizzle-orm'

import { db, ensureMigrations } from '@/db'
import {
  jobs,
  notificationChannels,
  notificationTemplates,
  schools,
  users,
  whatsappTemplates,
} from '@/db/schema'
import { auth } from '@/lib/auth'
import { seedDemoFees } from '@/db/dev-seed-fees'
import { nextRunAfter } from '@/lib/jobs/scheduler'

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

const JOB_DEFS: {
  name: string
  type: string
  cron: string
  templateName: string
  templateChannel: string
  templateSubject: string
  templateBody: string
}[] = [
  {
    name: 'Daily absence digest',
    type: 'absence_digest',
    cron: '0 8 * * *',
    templateName: 'absence_digest',
    templateChannel: 'email',
    templateSubject: 'Absence alert for {{date}}',
    templateBody:
      'Dear guardian, {{student_names}} was marked absent at {{school}} on {{date}}. Please contact the school if this was unexpected.',
  },
  {
    name: 'Fee due-date reminders',
    type: 'fee_reminder',
    cron: '0 9 * * *',
    templateName: 'fee_reminder',
    templateChannel: 'email',
    templateSubject: '{{type}} invoice: {{invoice_name}}',
    templateBody:
      'Hello, {{student_name}}’s {{invoice_name}} invoice ({{amount}} kobo) is {{type}} on {{due_date}}. Please settle the balance to avoid service interruption.',
  },
  {
    name: 'Weekly bursar summary',
    type: 'weekly_bursar_summary',
    cron: '0 9 * * 1',
    templateName: 'weekly_bursar_summary',
    templateChannel: 'email',
    templateSubject: 'Weekly bursar summary – {{school}}',
    templateBody:
      'This week at {{school}}: collected {{collected}} kobo of {{billed}} kobo billed, {{outstanding}} kobo outstanding, {{defaulters}} defaulter(s).',
  },
  {
    name: 'Results published notice',
    type: 'results_published',
    cron: '0 17 * * *',
    templateName: 'results_published',
    templateChannel: 'email',
    templateSubject: 'Results published – {{school}}',
    templateBody:
      "Your child's results for the term have been published at {{school}}. Log in to view the report card and verification QR code.",
  },
]

/** Seed Phase 10 notification templates and scheduled jobs for one school. */
async function seedJobsAndTemplates(school: typeof schools.$inferSelect) {
  const [existing] = await db
    .select({ id: notificationTemplates.id })
    .from(notificationTemplates)
    .where(eq(notificationTemplates.schoolId, school.id))
    .limit(1)

  if (existing) return

  await db.insert(notificationTemplates).values(
    JOB_DEFS.map((d) => ({
      schoolId: school.id,
      name: d.templateName,
      channel: d.templateChannel,
      subject: d.templateSubject,
      body: d.templateBody,
      isActive: true,
    }))
  )

  for (const d of JOB_DEFS) {
    await db.insert(jobs).values({
      schoolId: school.id,
      name: d.name,
      type: d.type,
      cron: d.cron,
      isActive: true,
      nextRunAt: nextRunAfter(d.cron, new Date()),
    })
  }
}

/** Seed Phase 11 notification channels + WhatsApp templates for one school. */
async function seedChannelsAndTemplates(school: typeof schools.$inferSelect) {
  const [existing] = await db
    .select({ id: notificationChannels.id })
    .from(notificationChannels)
    .where(eq(notificationChannels.schoolId, school.id))
    .limit(1)

  if (existing) return

  // Channels start inactive until an admin enters real keys via the UI.
  await db.insert(notificationChannels).values([
    {
      schoolId: school.id,
      provider: 'resend',
      isActive: false,
      config: {
        from_email: 'noreply@school.edu.ng',
        from_name: school.name,
      },
    },
    {
      schoolId: school.id,
      provider: 'whatsapp',
      isActive: false,
      config: {},
    },
  ])

  // WhatsApp utility templates start pending Meta approval.
  await db.insert(whatsappTemplates).values([
    {
      schoolId: school.id,
      name: 'absence_digest',
      language: 'en',
      category: 'utility',
      status: 'pending',
      metaTemplateId: null,
      components: [
        {
          type: 'body',
          text: 'Dear guardian, {{student_names}} was marked absent at {{school}} on {{date}}. Please contact the school if this was unexpected.',
        },
      ],
    },
    {
      schoolId: school.id,
      name: 'fee_reminder',
      language: 'en',
      category: 'utility',
      status: 'pending',
      metaTemplateId: null,
      components: [
        {
          type: 'body',
          text: "Hello, {{student_name}}'s {{invoice_name}} invoice ({{amount}} kobo) is {{type}} on {{due_date}}. Please settle the balance.",
        },
      ],
    },
    {
      schoolId: school.id,
      name: 'results_published',
      language: 'en',
      category: 'utility',
      status: 'pending',
      metaTemplateId: null,
      components: [
        {
          type: 'body',
          text: "Your child's results for the term have been published at {{school}}. Log in to view the report card and verification QR code.",
        },
      ],
    },
  ])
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

    // Seed the Phase 10 notification templates and scheduled jobs for this
    // school. Idempotent: skipped if templates already exist for the school.
    await seedJobsAndTemplates(school)

    // Seed the Phase 11 notification channels and WhatsApp templates.
    // Channels start inactive: an admin activates + configures them via the
    // UI once real RESEND / WhatsApp keys are configured. Templates start
    // 'pending' awaiting Meta approval.
    await seedChannelsAndTemplates(school)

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
