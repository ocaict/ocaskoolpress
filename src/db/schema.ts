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
  type AnyPgColumn,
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
    /** Quiet-hours window (UTC hours, 0-23). Null = no quiet hours. */
    quietHoursStart: integer('quiet_hours_start'),
    quietHoursEnd: integer('quiet_hours_end'),
    /** Max notification deliveries per calendar day. Null = unlimited. */
    dailySendCap: integer('daily_send_cap'),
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
    /** Contact number, stored normalised (e.g. 08031234567). */
    phone: text('phone'),
    /**
     * A parent/guardian's phone, used to spot siblings for sibling discounts.
     * Only meaningful for `role = 'student'`; the real guardian relationship
     * arrives with the parent portal in Phase 12.
     */
    guardianPhone: text('guardian_phone'),
    /** Deactivated staff keep their history but cannot sign in. */
    isActive: boolean('is_active').notNull().default(true),
    /** Phase 3 student profile: the school's own admission number. */
    admissionNumber: text('admission_number'),
    dateOfBirth: date('date_of_birth', { mode: 'string' }),
    /** male, female, other */
    gender: text('gender'),
    /** active, graduated, withdrawn, suspended */
    studentStatus: text('student_status').notNull().default('active'),
    admissionDate: date('admission_date', { mode: 'string' }),
    /**
     * The class arm a student is currently in. Only meaningful for
     * `role = 'student'`; fee structures are billed per class arm, so bulk
     * invoicing needs this link. Phase 12 replaces it with term-by-term
     * `student_enrolments`.
     */
    // Explicit return type: users and class_arms reference each other, and
    // TypeScript cannot infer through that cycle.
    classArmId: text('class_arm_id').references((): AnyPgColumn => classArms.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    emailIdx: uniqueIndex('users_email_key').on(table.email),
    schoolIdx: index('users_school_idx').on(table.schoolId),
    classArmIdx: index('users_class_arm_idx').on(table.classArmId),
    admissionKey: uniqueIndex('users_admission_key').on(table.schoolId, table.admissionNumber),
  })
)

/**
 * Phase 3 — the guardian relationship.
 *
 * Students are still user rows (their fees, marks and login all key off
 * `users.id`), but a parent is linked explicitly here rather than inferred from
 * a shared phone number. A student can have more than one guardian and a
 * guardian can have more than one child.
 */
export const studentGuardians = pgTable(
  'student_guardians',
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
    guardianId: text('guardian_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** mother, father, guardian, sponsor, other */
    relationship: text('relationship').notNull().default('guardian'),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('student_guardians_school_idx').on(table.schoolId),
    studentIdx: index('student_guardians_student_idx').on(table.studentId),
    guardianIdx: index('student_guardians_guardian_idx').on(table.guardianId),
    slotKey: uniqueIndex('student_guardians_slot_key').on(
      table.schoolId,
      table.studentId,
      table.guardianId
    ),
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

/* ------------------------------------------------------------------------
 * Phase 4 — attendance
 *
 * One row per student per day. The unique key makes a register idempotent:
 * re-saving an arm updates the same rows instead of creating duplicates.
 * ---------------------------------------------------------------------- */

export const attendanceReasons = pgTable(
  'attendance_reasons',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('attendance_reasons_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('attendance_reasons_name_key').on(table.schoolId, table.name),
  })
)

export const attendance = pgTable(
  'attendance',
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
    /** Calendar day in the school's timezone, stored as YYYY-MM-DD. */
    date: date('date', { mode: 'string' }).notNull(),
    /** present, absent, late, excused */
    status: text('status').notNull().default('present'),
    reason: text('reason'),
    markedBy: text('marked_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('attendance_school_idx').on(table.schoolId, table.date),
    studentIdx: index('attendance_student_idx').on(table.studentId),
    slotKey: uniqueIndex('attendance_slot_key').on(table.schoolId, table.studentId, table.date),
  })
)

export const staffAttendance = pgTable(
  'staff_attendance',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    staffId: text('staff_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    /** present, absent, late, excused */
    status: text('status').notNull().default('present'),
    reason: text('reason'),
    markedBy: text('marked_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('staff_attendance_school_idx').on(table.schoolId, table.date),
    staffIdx: index('staff_attendance_staff_idx').on(table.staffId),
    slotKey: uniqueIndex('staff_attendance_slot_key').on(table.schoolId, table.staffId, table.date),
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

/* ------------------------------------------------------------------------
 * Phase 5 — Exams and results
 * ---------------------------------------------------------------------- */

export const exams = pgTable(
  'exams',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    termId: text('term_id')
      .notNull()
      .references(() => academicTerms.id, { onDelete: 'cascade' }),
    armId: text('arm_id')
      .notNull()
      .references(() => classArms.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    isPublished: boolean('is_published').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('exams_school_idx').on(table.schoolId),
    termIdx: index('exams_term_idx').on(table.termId),
    armIdx: index('exams_arm_idx').on(table.armId),
  })
)

export const examSubjects = pgTable(
  'exam_subjects',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    classSubjectId: text('class_subject_id').references(() => classSubjects.id, {
      onDelete: 'set null',
    }),
    componentIds: jsonb('component_ids').$type<string[]>().notNull().default([]),
    maxScore: integer('max_score').notNull().default(100),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('exam_subjects_school_idx').on(table.schoolId),
    examIdx: index('exam_subjects_exam_idx').on(table.examId),
    subjectIdx: index('exam_subjects_subject_idx').on(table.subjectId),
    slotKey: uniqueIndex('exam_subjects_slot_key').on(table.examId, table.subjectId),
  })
)

export const results = pgTable(
  'results',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examSubjectId: text('exam_subject_id')
      .notNull()
      .references(() => examSubjects.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    componentId: text('component_id')
      .notNull()
      .references(() => examComponents.id, { onDelete: 'cascade' }),
    score: integer('score'),
    isExempt: boolean('is_exempt').notNull().default(false),
    enteredBy: text('entered_by').references(() => users.id, { onDelete: 'set null' }),
    enteredAt: timestamp('entered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('results_school_idx').on(table.schoolId),
    examSubjectIdx: index('results_exam_subject_idx').on(table.examSubjectId),
    studentIdx: index('results_student_idx').on(table.studentId),
    componentIdx: index('results_component_idx').on(table.componentId),
    slotKey: uniqueIndex('results_slot_key').on(
      table.examSubjectId,
      table.studentId,
      table.componentId
    ),
  })
)

export const markChangeLog = pgTable(
  'mark_change_log',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    resultId: text('result_id')
      .notNull()
      .references(() => results.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    oldScore: integer('old_score'),
    newScore: integer('new_score'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('mark_change_log_school_idx').on(table.schoolId),
    resultIdx: index('mark_change_log_result_idx').on(table.resultId),
  })
)

export const studentTermSummaries = pgTable(
  'student_term_summaries',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    totalScore: integer('total_score').notNull().default(0),
    totalMax: integer('total_max').notNull().default(0),
    averagePct: integer('average_pct').notNull().default(0),
    position: integer('position'),
    classSize: integer('class_size'),
    subjectsEntered: integer('subjects_entered').notNull().default(0),
    subjectsExpected: integer('subjects_expected').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('student_term_summaries_school_idx').on(table.schoolId),
    examIdx: index('student_term_summaries_exam_idx').on(table.examId),
    studentIdx: index('student_term_summaries_student_idx').on(table.studentId),
    slotKey: uniqueIndex('student_term_summaries_slot_key').on(table.examId, table.studentId),
  })
)

export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    token: text('token').notNull(),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => ({
    schoolIdx: index('verification_tokens_school_idx').on(table.schoolId),
    tokenKey: uniqueIndex('verification_tokens_token_key').on(table.token),
    examIdx: index('verification_tokens_exam_idx').on(table.examId),
  })
)

export const reportCards = pgTable(
  'report_cards',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    examId: text('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    teacherComment: text('teacher_comment'),
    principalComment: text('principal_comment'),
    isPublished: boolean('is_published').notNull().default(false),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    verificationTokenId: text('verification_token_id').references(
      () => verificationTokens.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('report_cards_school_idx').on(table.schoolId),
    examIdx: index('report_cards_exam_idx').on(table.examId),
    studentIdx: index('report_cards_student_idx').on(table.studentId),
    slotKey: uniqueIndex('report_cards_slot_key').on(table.examId, table.studentId),
  })
)

/* ------------------------------------------------------------------------
 * Phase 7 — Fees: heads, structures, invoices
 *
 * A fee head is a named charge (Tuition, Bus, Books). A fee structure ties a
 * set of heads (with amounts) to one class arm and academic term. Invoices
 * snapshot a structure's items for a single student.
 *
 * Every monetary column is an integer in kobo — never a float.
 * ---------------------------------------------------------------------- */

export const feeHeads = pgTable(
  'fee_heads',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('fee_heads_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('fee_heads_name_key').on(table.schoolId, table.name),
  })
)

export const feeStructures = pgTable(
  'fee_structures',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    classArmId: text('class_arm_id')
      .notNull()
      .references(() => classArms.id, { onDelete: 'cascade' }),
    academicTermId: text('academic_term_id')
      .notNull()
      .references(() => academicTerms.id, { onDelete: 'cascade' }),
    /** How many invoices one student gets for this structure (1 = pay in full). */
    installmentCount: integer('installment_count').notNull().default(1),
    /** Days between installment due dates. */
    installmentIntervalDays: integer('installment_interval_days').notNull().default(30),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('fee_structures_school_idx').on(table.schoolId),
    classArmIdx: index('fee_structures_class_arm_idx').on(table.classArmId),
    termIdx: index('fee_structures_term_idx').on(table.academicTermId),
    slotKey: uniqueIndex('fee_structures_slot_key').on(
      table.schoolId,
      table.classArmId,
      table.academicTermId
    ),
  })
)

export const feeStructureItems = pgTable(
  'fee_structure_items',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    feeStructureId: text('fee_structure_id')
      .notNull()
      .references(() => feeStructures.id, { onDelete: 'cascade' }),
    feeHeadId: text('fee_head_id')
      .notNull()
      .references(() => feeHeads.id, { onDelete: 'cascade' }),
    /** Amount in kobo. */
    amount: integer('amount').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('fee_structure_items_school_idx').on(table.schoolId),
    structureIdx: index('fee_structure_items_structure_idx').on(table.feeStructureId),
    feeHeadIdx: index('fee_structure_items_fee_head_idx').on(table.feeHeadId),
    slotKey: uniqueIndex('fee_structure_items_slot_key').on(
      table.feeStructureId,
      table.feeHeadId
    ),
  })
)

export const invoices = pgTable(
  'invoices',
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
    feeStructureId: text('fee_structure_id')
      .notNull()
      .references(() => feeStructures.id, { onDelete: 'cascade' }),
    dueDate: timestamp('due_date', { withTimezone: true }),
    /** Which slice of an installment-split structure this invoice is (1-based). */
    installmentNumber: integer('installment_number').notNull().default(1),
    /** open, paid, void, cancelled */
    status: text('status').notNull().default('open'),
    /** Amounts in kobo. */
    totalAmount: integer('total_amount').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0),
    balanceAmount: integer('balance_amount').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('invoices_school_idx').on(table.schoolId),
    studentIdx: index('invoices_student_idx').on(table.studentId),
    structureIdx: index('invoices_structure_idx').on(table.feeStructureId),
    slotKey: uniqueIndex('invoices_slot_key').on(
      table.schoolId,
      table.studentId,
      table.feeStructureId,
      table.installmentNumber
    ),
  })
)

export const invoiceItems = pgTable(
  'invoice_items',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    feeHeadId: text('fee_head_id')
      .notNull()
      .references(() => feeHeads.id, { onDelete: 'cascade' }),
    description: text('description'),
    /** Amount in kobo. */
    amount: integer('amount').notNull(),
    /** Discount in kobo. */
    discountAmount: integer('discount_amount').notNull().default(0),
    discountReason: text('discount_reason'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('invoice_items_school_idx').on(table.schoolId),
    invoiceIdx: index('invoice_items_invoice_idx').on(table.invoiceId),
    feeHeadIdx: index('invoice_items_fee_head_idx').on(table.feeHeadId),
    slotKey: uniqueIndex('invoice_items_slot_key').on(table.invoiceId, table.feeHeadId),
  })
)

/**
 * A one-off change to what one invoice item costs: scholarship, staff child,
 * hardship waiver, data-entry correction. `amount` is the kobo taken off the
 * item, and every row is written with an `audit_logs` entry.
 */
export const feeAdjustments = pgTable(
  'fee_adjustments',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    invoiceItemId: text('invoice_item_id')
      .notNull()
      .references(() => invoiceItems.id, { onDelete: 'cascade' }),
    /** Kobo removed from what is owed. Never negative. */
    amount: integer('amount').notNull(),
    /** scholarship, staff_child, sibling, hardship, correction, other */
    reasonCode: text('reason_code').notNull(),
    note: text('note'),
    actorId: text('actor_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('fee_adjustments_school_idx').on(table.schoolId),
    invoiceIdx: index('fee_adjustments_invoice_idx').on(table.invoiceId),
    itemIdx: index('fee_adjustments_item_idx').on(table.invoiceItemId),
  })
)

export const discounts = pgTable(
  'discounts',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** percentage, fixed, sibling, term */
    type: text('type').notNull(),
    /** Percentage (0-100) or fixed amount in kobo. */
    value: integer('value').notNull(),
    /** invoice, invoice_item, student, class, term */
    appliesTo: text('appliesTo').notNull(),
    classArmId: text('class_arm_id').references(() => classArms.id, { onDelete: 'set null' }),
    academicTermId: text('academic_term_id').references(() => academicTerms.id, {
      onDelete: 'set null',
    }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('discounts_school_idx').on(table.schoolId),
    typeIdx: index('discounts_type_idx').on(table.type),
    nameKey: uniqueIndex('discounts_name_key').on(table.schoolId, table.name),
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
    /** Null for invoice-based payments (Phase 7 onwards). */
    feeCategoryId: text('fee_category_id').references(() => feeCategories.id, {
      onDelete: 'cascade',
    }),
    /** Set when the payment is against a single fee head. */
    feeHeadId: text('fee_head_id').references(() => feeHeads.id, { onDelete: 'set null' }),
    /** Set when the payment settles an invoice. */
    invoiceId: text('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    /** Who handed over the money: the parent, guardian or student. */
    payerName: text('payer_name'),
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

/** How one payment is split across the invoice items it settles. */
export const paymentAllocations = pgTable(
  'paymentAllocations',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    paymentId: text('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    invoiceItemId: text('invoice_item_id')
      .notNull()
      .references(() => invoiceItems.id, { onDelete: 'cascade' }),
    /** Amount in kobo. */
    allocatedAmount: integer('allocated_amount').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('paymentAllocations_school_idx').on(table.schoolId),
    paymentIdx: index('paymentAllocations_payment_idx').on(table.paymentId),
    itemIdx: index('paymentAllocations_item_idx').on(table.invoiceItemId),
    slotKey: uniqueIndex('paymentAllocations_slot_key').on(
      table.paymentId,
      table.invoiceItemId
    ),
  })
)

/** A cash/bank receipt. Receipt numbers are sequential per school. */
export const receipts = pgTable(
  'receipts',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    paymentId: text('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    receiptNumber: text('receipt_number').notNull(),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Amount in kobo. */
    amount: integer('amount').notNull(),
    currency: text('currency').notNull().default('NGN'),
    /** cash, bank_transfer, pos, cheque */
    paymentMethod: text('payment_method').notNull().default('cash'),
    receivedBy: text('received_by').references(() => users.id, { onDelete: 'set null' }),
    paymentDate: timestamp('payment_date', { withTimezone: true }).notNull(),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('receipts_school_idx').on(table.schoolId),
    paymentIdx: index('receipts_payment_idx').on(table.paymentId),
    studentIdx: index('receipts_student_idx').on(table.studentId),
    receiptNumberKey: uniqueIndex('receipts_receipt_number_key').on(
      table.schoolId,
      table.receiptNumber
    ),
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

/* ------------------------------------------------------------------------
 * Phase 9 — Dedicated Virtual Accounts (DVA) for fee reconciliation
 *
 * Each student gets a dedicated bank account number. Parents transfer fees
 * directly to that number; the system matches incoming transfers to the
 * student's oldest open invoice automatically.
 * ---------------------------------------------------------------------- */

export const studentVirtualAccounts = pgTable(
  'student_virtual_accounts',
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
    bankName: text('bank_name').notNull(),
    bankCode: text('bank_code').notNull(),
    accountNumber: text('account_number').notNull().unique(),
    accountName: text('account_name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('student_virtual_accounts_school_idx').on(table.schoolId),
    studentIdx: index('student_virtual_accounts_student_idx').on(table.studentId),
    accountUnique: uniqueIndex('student_virtual_accounts_account_unique').on(
      table.accountNumber
    ),
  })
)

export const bankTransfers = pgTable(
  'bank_transfers',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    studentVirtualAccountId: text('student_virtual_account_id')
      .references(() => studentVirtualAccounts.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    bankName: text('bank_name').notNull(),
    bankCode: text('bank_code').notNull(),
    accountNumber: text('account_number').notNull(),
    narration: text('narration'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    status: text('status').notNull().default('pending'),
    matchedInvoiceId: text('matched_invoice_id').references(() => invoices.id),
    matchedPaymentId: text('matched_payment_id').references(() => payments.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('bank_transfers_school_idx').on(table.schoolId),
    svaIdx: index('bank_transfers_sva_idx').on(table.studentVirtualAccountId),
    receivedIdx: index('bank_transfers_received_idx').on(table.receivedAt),
  })
)

export const studentVirtualAccountsRelations = relations(
  studentVirtualAccounts,
  ({ one, many }) => ({
    school: one(schools, {
      fields: [studentVirtualAccounts.schoolId],
      references: [schools.id],
    }),
    student: one(users, {
      fields: [studentVirtualAccounts.studentId],
      references: [users.id],
    }),
    transfers: many(bankTransfers),
  })
)

export const bankTransfersRelations = relations(bankTransfers, ({ one }) => ({
  school: one(schools, {
    fields: [bankTransfers.schoolId],
    references: [schools.id],
  }),
  virtualAccount: one(studentVirtualAccounts, {
    fields: [bankTransfers.studentVirtualAccountId],
    references: [studentVirtualAccounts.id],
  }),
  invoice: one(invoices, {
    fields: [bankTransfers.matchedInvoiceId],
    references: [invoices.id],
  }),
  payment: one(payments, {
    fields: [bankTransfers.matchedPaymentId],
    references: [payments.id],
  }),
}))

/* ------------------------------------------------------------------------
 * Phase 10 — Automation & scheduled jobs
 *
 * Jobs run on cron schedules per school: absence digests, fee reminders,
 * weekly bursar summaries, results-published notices.
 * ---------------------------------------------------------------------- */

export const jobs = pgTable(
  'jobs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    cron: text('cron').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('jobs_school_idx').on(table.schoolId),
    typeIdx: index('jobs_type_idx').on(table.type),
  })
)

export const jobRuns = pgTable(
  'job_runs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    jobId: text('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    lastError: text('last_error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    jobIdx: index('job_runs_job_idx').on(table.jobId),
    schoolIdx: index('job_runs_school_idx').on(table.schoolId),
    statusIdx: index('job_runs_status_idx').on(table.status),
  })
)

export const notificationTemplates = pgTable(
  'notification_templates',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    channel: text('channel').notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('notification_templates_school_idx').on(table.schoolId),
    nameIdx: index('notification_templates_name_idx').on(table.schoolId, table.name),
  })
)

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    jobRunId: text('job_run_id').references(() => jobRuns.id, { onDelete: 'set null' }),
    recipientType: text('recipient_type').notNull(),
    recipientId: text('recipient_id').notNull(),
    channel: text('channel').notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    status: text('status').notNull().default('pending'),
    providerRef: text('provider_ref'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (table) => ({
    schoolIdx: index('notification_deliveries_school_idx').on(table.schoolId),
    recipientIdx: index('notification_deliveries_recipient_idx').on(table.recipientId),
    statusIdx: index('notification_deliveries_status_idx').on(table.status),
  })
)

export const jobsRelations = relations(jobs, ({ one, many }) => ({
  school: one(schools, {
    fields: [jobs.schoolId],
    references: [schools.id],
  }),
  runs: many(jobRuns),
}))

export const jobRunsRelations = relations(jobRuns, ({ one }) => ({
  job: one(jobs, {
    fields: [jobRuns.jobId],
    references: [jobs.id],
  }),
  school: one(schools, {
    fields: [jobRuns.schoolId],
    references: [schools.id],
  }),
}))

export const notificationTemplatesRelations = relations(
  notificationTemplates,
  ({ one, many }) => ({
    school: one(schools, {
      fields: [notificationTemplates.schoolId],
      references: [schools.id],
    }),
    deliveries: many(notificationDeliveries),
  })
)

export const notificationDeliveriesRelations = relations(
  notificationDeliveries,
  ({ one }) => ({
    school: one(schools, {
      fields: [notificationDeliveries.schoolId],
      references: [schools.id],
    }),
    jobRun: one(jobRuns, {
      fields: [notificationDeliveries.jobRunId],
      references: [jobRuns.id],
    }),
  })
)

/* ------------------------------------------------------------------------
 * Phase 11 — Alerts: email + WhatsApp
 *
 * Per-school channel config, WhatsApp template approval workflow,
 * per-guardian channel preferences + opt-in, message-credit metering, and
 * a per-attempt provider log so every send can be traced and retried.
 * ---------------------------------------------------------------------- */

export const notificationChannels = pgTable(
  'notification_channels',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    /** 'resend' | 'whatsapp' */
    provider: text('provider').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    /** Resend: { api_key, from_email, from_name }; WhatsApp: { phone_number_id, token } */
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('notification_channels_school_idx').on(table.schoolId),
    providerKey: uniqueIndex('notification_channels_provider_key').on(
      table.schoolId,
      table.provider
    ),
  })
)

export const whatsappTemplates = pgTable(
  'whatsapp_templates',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    language: text('language').notNull().default('en'),
    category: text('category').notNull().default('utility'),
    /** pending | approved | rejected | failed */
    status: text('status').notNull().default('pending'),
    metaTemplateId: text('meta_template_id'),
    components: jsonb('components').$type<Record<string, unknown>[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('whatsapp_templates_school_idx').on(table.schoolId),
    nameKey: uniqueIndex('whatsapp_templates_name_key').on(table.schoolId, table.name),
  })
)

export const guardianPreferences = pgTable(
  'guardian_preferences',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    guardianId: text('guardian_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** email | whatsapp | both | off */
    channel: text('channel').notNull().default('email'),
    whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(false),
    whatsappOptInAt: timestamp('whatsapp_opt_in_at', { withTimezone: true }),
    /** E.164, e.g. +2348031234567 */
    phone: text('phone'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('guardian_preferences_school_idx').on(table.schoolId),
    guardianKey: uniqueIndex('guardian_preferences_guardian_key').on(
      table.schoolId,
      table.guardianId
    ),
  })
)

export const messageCredits = pgTable(
  'message_credits',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    schoolId: text('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    /** 'YYYY-MM' */
    month: text('month').notNull(),
    /** email | whatsapp */
    channel: text('channel').notNull(),
    sentCount: integer('sent_count').notNull().default(0),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    schoolIdx: index('message_credits_school_idx').on(table.schoolId),
    monthChannelKey: uniqueIndex('message_credits_month_channel_key').on(
      table.schoolId,
      table.month,
      table.channel
    ),
  })
)

export const deliveryAttempts = pgTable(
  'delivery_attempts',
  {
    id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
    deliveryId: text('delivery_id')
      .notNull()
      .references(() => notificationDeliveries.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    provider: text('provider').notNull(),
    status: text('status').notNull(),
    providerMessageId: text('provider_message_id'),
    error: text('error'),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    deliveryIdx: index('delivery_attempts_delivery_idx').on(table.deliveryId),
    attemptedIdx: index('delivery_attempts_attempted_idx').on(table.attemptedAt),
  })
)

export const notificationChannelsRelations = relations(
  notificationChannels,
  ({ one }) => ({
    school: one(schools, {
      fields: [notificationChannels.schoolId],
      references: [schools.id],
    }),
  })
)

export const whatsappTemplatesRelations = relations(whatsappTemplates, ({ one }) => ({
  school: one(schools, {
    fields: [whatsappTemplates.schoolId],
    references: [schools.id],
  }),
}))

export const guardianPreferencesRelations = relations(guardianPreferences, ({ one }) => ({
  school: one(schools, {
    fields: [guardianPreferences.schoolId],
    references: [schools.id],
  }),
  guardian: one(users, {
    fields: [guardianPreferences.guardianId],
    references: [users.id],
  }),
}))

export const messageCreditsRelations = relations(messageCredits, ({ one }) => ({
  school: one(schools, {
    fields: [messageCredits.schoolId],
    references: [schools.id],
  }),
}))

export const deliveryAttemptsRelations = relations(deliveryAttempts, ({ one }) => ({
  delivery: one(notificationDeliveries, {
    fields: [deliveryAttempts.deliveryId],
    references: [notificationDeliveries.id],
  }),
}))