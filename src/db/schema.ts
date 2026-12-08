/**
 * Database schema — Phase 0.
 *
 * Two rules that hold for every table added later:
 *   1. Every school-owned table carries `schoolId` and an index on it.
 *   2. `schoolId` is never read from a request body; the repository layer
 *      injects it from the resolved tenant.
 *
 * The `users` / `sessions` / `accounts` / `verifications` tables are the shape
 * Better Auth expects (v1.7). The extra `schoolId` and `role` columns on users
 * are declared in `src/lib/auth.ts` as additional user fields.
 */
import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

/** Roles in the product. Bursar is unused until Phase 7. */
export const roles = ['super_admin', 'admin', 'teacher', 'student', 'parent', 'bursar'] as const
export type Role = (typeof roles)[number]

/** Brand colours a school has overridden. Null = use platform defaults. */
export type SchoolColors = Partial<Record<string, string>>

/** Everything a school can configure about itself. Grows every phase. */
export type SchoolSettings = {
  motto?: string
  address?: string
  phone?: string
  principalName?: string
  [key: string]: unknown
}

export const schools = pgTable(
  'schools',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    /** Tenant path segment: /s/greenfield */
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    /** Landing page copy, shown on the school's own login screen. */
    logoUrl: text('logo_url'),
    colors: jsonb('colors').$type<SchoolColors>(),
    settings: jsonb('settings').$type<SchoolSettings>().notNull().default({}),
    timezone: text('timezone').notNull().default('Africa/Lagos'),
    currency: text('currency').notNull().default('NGN'),
    /** Paystack subaccount code for this school's settlement account. */
    paystackSubaccountCode: text('paystack_subaccount_code'),
    /** Soft switch for a suspended or unpaid school. */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    slugIdx: uniqueIndex('schools_slug_key').on(table.slug),
  })
)

export const users = pgTable(
  'users',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text('name').notNull(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    /** Null only for platform super-admins, who belong to no school. */
    schoolId: text('school_id').references(() => schools.id, { onDelete: 'cascade' }),
    role: text('role').$type<Role>().notNull().default('admin'),
    /** Deactivated staff keep their history but cannot sign in. */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    emailIdx: uniqueIndex('users_email_key').on(table.email),
    schoolIdx: index('users_school_idx').on(table.schoolId),
  })
)

export const sessions = pgTable(
  'sessions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    token: text('token').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tokenIdx: uniqueIndex('sessions_token_key').on(table.token),
    userIdx: index('sessions_user_idx').on(table.userId),
  })
)

export const accounts = pgTable(
  'accounts',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    /** Password hash lives here for the credential provider. */
    password: text('password'),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdx: index('accounts_user_idx').on(table.userId),
  })
)

export const verifications = pgTable(
  'verifications',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    identifierIdx: index('verifications_identifier_idx').on(table.identifier),
  })
)

/** Written by `writeAuditLog()`. Empty until Phase 5 has something to audit; the table exists now so every later phase has somewhere to write. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id').references(() => schools.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity'),
    entityId: text('entity_id'),
    meta: jsonb('meta').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('audit_logs_school_idx').on(table.schoolId, table.createdAt),
  })
)

/* ------------------------------------------------------------------------
 * Phase 1 — school structure
 *
 * Terms are the spine of everything after this: marks, attendance, fees and
 * report cards are all term-scoped. `isCurrent` is therefore a database
 * guarantee, not a convention — the partial unique index below allows exactly
 * one current term per school.
 * ---------------------------------------------------------------------- */

export const academicTerms = pgTable(
  'academic_terms',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    /** Nigerian session label: "2025/2026". */
    session: text('session').notNull(),
    /** 1, 2 or 3 — three terms make a session. */
    termNumber: integer('term_number').notNull(),
    /** Calendar dates are stored without a time: a term starts on a day. */
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    isCurrent: boolean('is_current').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('academic_terms_school_idx').on(table.schoolId),
    slotKey: uniqueIndex('academic_terms_slot_key').on(
      table.schoolId,
      table.session,
      table.termNumber
    ),
    currentKey: uniqueIndex('academic_terms_current_key')
      .on(table.schoolId)
      .where(sql`is_current`),
  })
)

/** JSS1, JSS2 … SS3. `level` orders them; `name` is what humans read. */
export const classes = pgTable(
  'classes',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    level: integer('level').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('classes_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('classes_name_key').on(table.schoolId, table.name),
  })
)

/** The A, B, Science, Arts arms inside a class. Capacity and teacher live here. */
export const classArms = pgTable(
  'class_arms',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    classId: text('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    capacity: integer('capacity').notNull().default(40),
    classTeacherId: text('class_teacher_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('class_arms_school_idx').on(table.schoolId),
    classIdx: index('class_arms_class_idx').on(table.classId),
    nameKey: uniqueIndex('class_arms_name_key').on(table.schoolId, table.classId, table.name),
  })
)

export const subjects = pgTable(
  'subjects',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Optional: schools code subjects differently (MTH, MATH, F/Math). */
    code: text('code'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('subjects_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('subjects_name_key').on(table.schoolId, table.name),
  })
)

/** "Mathematics is taught to JSS1 A by Mrs Bello." Keyed on the arm, not the class, because that is the unit a teacher enters marks for. */
export const classSubjects = pgTable(
  'class_subjects',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    armId: text('arm_id')
      .notNull()
      .references(() => classArms.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    teacherId: text('teacher_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('class_subjects_school_idx').on(table.schoolId),
    slotKey: uniqueIndex('class_subjects_slot_key').on(
      table.schoolId,
      table.armId,
      table.subjectId
    ),
  })
)

/** A1 … F9 (or A … F). Scores are whole percentages, inclusive on both ends. */
export const gradingBands = pgTable(
  'grading_bands',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    minScore: integer('min_score').notNull(),
    maxScore: integer('max_score').notNull(),
    /** Shown on the report card: "Excellent", "Pass", "Fail". */
    remark: text('remark'),
    /** Nigerian GPA-style points, e.g. A1 = 9 … F9 = 1. Optional. */
    points: integer('points'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('grading_bands_school_idx').on(table.schoolId),
    labelKey: uniqueIndex('grading_bands_label_key').on(table.schoolId, table.label),
  })
)

/** CA1 / CA2 / Exam, with weights that must total 100. */
export const examComponents = pgTable(
  'exam_components',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Marks this component is out of. The set must sum to 100. */
    weight: integer('weight').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('exam_components_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('exam_components_name_key').on(table.schoolId, table.name),
  })
)

/** Rate-limit counters, shared by every instance and surviving deploys. Not tenant data: keys are per action and per address, with no `schoolId`. Rows are disposable — the next request recreates whatever it needs. */
export const rateLimits = pgTable(
  'rate_limits',
  {
    /** e.g. `signup:41.1.2.3` */
    key: text('key').primaryKey(),
    count: integer('count').notNull().default(0),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  },
  (table) => ({
    resetIdx: index('rate_limits_reset_idx').on(table.resetAt),
  })
)

/* ------------------------------------------------------------------------
 * Phase 4 — bursar / finance
 *
 * Fee categories that a school can create (Tuition, PTA, Exam, Library, etc.).
 * Payments record each transaction per student per fee category.
 * ---------------------------------------------------------------------- */

export const feeCategories = pgTable(
  'fee_categories',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** e.g. "per_term", "per_annum", "one_off" */
    billingCycle: text('billing_cycle').notNull().default('per_term'),
    /** Amount in kobo (smallest unit of NGN) to avoid float issues */
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('NGN'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('fee_categories_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('fee_categories_name_key').on(table.schoolId, table.name),
  })
)

export const payments = pgTable(
  'payments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    feeCategoryId: text('fee_category_id')
      .notNull()
      .references(() => feeCategories.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    /** Amount paid in kobo */
    paidAmount: integer('paid_amount').notNull().default(0),
    paymentDate: timestamp('payment_date', { withTimezone: true }),
    transactionId: text('transaction_id'),
    /** Payment provider: cash, bank_transfer, pos, cheque, paystack */
    provider: text('provider').notNull().default('cash'),
    /** Provider reference (Paystack reference, bank transfer ref, etc.) */
    providerRef: text('provider_ref'),
    /** Raw provider payload (webhook body, etc.) */
    providerPayload: jsonb('provider_payload').$type<Record<string, unknown>>(),
    /** Payment status: pending, success, failed, expired, reversed */
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('payments_school_idx').on(table.schoolId),
    studentIdx: index('payments_student_idx').on(table.studentId),
    feeCategoryIdx: index('payments_fee_category_idx').on(table.feeCategoryId),
    transactionIdx: uniqueIndex('payments_transaction_idx').on(table.transactionId),
    providerRefIdx: index('payments_provider_ref_idx').on(table.providerRef),
  })
)

/* ------------------------------------------------------------------------
 * Relations
 * ---------------------------------------------------------------------- */

export const usersRelations = relations(users, ({ one, many }) => ({
  school: one(schools, { fields: [users.schoolId], references: [schools.id] }),
  sessions: many(sessions),
  accounts: many(accounts),
}))

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}))

/* ------------------------------------------------------------------------
 * Phase 8 — Paystack: online fee payment
 *
 * Webhook events store raw payloads for audit and idempotency.
 * Unmatched payments are payments that couldn't be auto-allocated.
 * Subscriptions track the school's own billing for the platform.
 * ---------------------------------------------------------------------- */

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id').references(() => schools.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    processed: boolean('processed').notNull().default(false),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('webhook_events_school_idx').on(table.schoolId),
    providerIdx: index('webhook_events_provider_idx').on(table.provider),
  })
)

export const unmatchedPayments = pgTable(
  'unmatched_payments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerRef: text('provider_ref').notNull(),
    amount: integer('amount').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    resolved: boolean('resolved').notNull().default(false),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('unmatched_payments_school_idx').on(table.schoolId),
    providerRefIdx: index('unmatched_payments_provider_ref_idx').on(table.providerRef),
  })
)

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    plan: text('plan').notNull().default('free'),
    status: text('status').notNull().default('active'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('subscriptions_school_idx').on(table.schoolId),
  })
)

/* ------------------------------------------------------------------------
 * Relations
 * ---------------------------------------------------------------------- */

export const schoolsRelations = relations(schools, ({ many }) => ({
  users: many(users),
  feeCategories: many(feeCategories),
  payments: many(payments),
}))

export const feeCategoriesRelations = relations(feeCategories, ({ many }) => ({
  payments: many(payments),
}))

export const paymentsRelations = relations(payments, ({ one }) => ({
  school: one(schools, { fields: [payments.schoolId], references: [schools.id] }),
  student: one(users, { fields: [payments.studentId], references: [users.id] }),
  feeCategory: one(feeCategories, { fields: [payments.feeCategoryId], references: [feeCategories.id] }),
}))