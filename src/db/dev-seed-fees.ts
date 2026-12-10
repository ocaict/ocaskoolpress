import { eq, and, asc, desc } from 'drizzle-orm'

import { db, ensureMigrations } from '@/db'
import {
  schools,
  users,
  academicTerms,
  classes,
  classArms,
  feeHeads,
  feeStructures,
  feeStructureItems,
  invoices,
  invoiceItems,
  discounts,
  feeAdjustments,
  payments,
  paymentAllocations,
  receipts,
  accounts,
  studentGuardians,
  studentVirtualAccounts,
} from '@/db/schema'
import { auth } from '@/lib/auth'
import { normalizePhone } from '@/lib/phone'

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

// Phase 7 fee data per school: fee heads with kobo amounts
const feeHeadsBySchool: Record<string, Array<{ name: string; description?: string; amountKobo: number }>> = {
  greenfield: [
    { name: 'Tuition', description: 'Core academic tuition', amountKobo: 200000 }, // ₦2,000.00
    { name: 'Bus', description: 'School bus service', amountKobo: 50000 }, // ₦500.00
    { name: 'Books', description: 'Textbooks and workbooks', amountKobo: 30000 }, // ₦300.00
    { name: 'Uniform', description: 'School uniform', amountKobo: 40000 }, // ₦400.00
  ],
  hillcrest: [
    { name: 'Tuition', description: 'Core academic tuition', amountKobo: 220000 }, // ₦2,200.00
    { name: 'Laboratory', description: 'Lab fees', amountKobo: 60000 }, // ₦600.00
    { name: 'Library', description: 'Library usage', amountKobo: 20000 }, // ₦200.00
    { name: 'Examination', description: 'Exam fees', amountKobo: 45000 }, // ₦450.00
  ],
}

const GUARDIAN_PHONE = '08031234567'

// Students and parents so invoices and payments can be tested end to end.
// Chinedu and Amaka share one guardian phone, so Amaka (the later sibling)
// qualifies for the sibling discount. Creation order matters for that check,
// so Chinedu is inserted before Amaka.
const peopleBySchool: Record<
  string,
  {
    students: Array<{ name: string; email: string; arm?: string; guardianPhone?: string }>
    parents: Array<{ name: string; email: string; phone: string }>
  }
> = {
  greenfield: {
    students: [
      { name: 'Chinedu Okonkwo', email: 'chinedu@greenfield.edu.ng', guardianPhone: GUARDIAN_PHONE },
      { name: 'Amaka Eze', email: 'amaka@greenfield.edu.ng', guardianPhone: GUARDIAN_PHONE },
      // In JSS2, so bulk billing for JSS1 has a student it must leave out.
      { name: 'Ngozi Okafor', email: 'ngozi@greenfield.edu.ng', arm: 'JSS2' },
    ],
    parents: [
      { name: 'Mr. Emeka Okonkwo', email: 'emeka.okonkwo@gmail.com', phone: '08031234567' },
    ],
  },
  hillcrest: {
    students: [
      { name: 'Tunde Bakare', email: 'tunde@hillcrest.edu.ng' },
      { name: 'Zainab Bello', email: 'zainab@hillcrest.edu.ng' },
    ],
    parents: [
      { name: 'Mrs. Funke Bakare', email: 'funke.bakare@gmail.com', phone: '08051234567' },
    ],
  },
}

// Discounts to seed per school. `value` is a percentage (0-100) for
// percentage/sibling types, kobo for fixed. Null scope = applies to everyone.
const discountsBySchool: Record<
  string,
  Array<{ name: string; type: 'percentage' | 'fixed' | 'sibling'; value: number }>
> = {
  greenfield: [
    { name: 'Early Bird 10%', type: 'percentage', value: 10 },
    { name: 'Sibling Discount 5%', type: 'sibling', value: 5 },
  ],
  hillcrest: [{ name: 'Staff Child ₦100', type: 'fixed', value: 10000 }],
}

// Installment layout per class arm. JSS1 = 3 installments 30 days apart,
// JSS2 = 2 installments 30 days apart, Hillcrest SS1 = 1 (pay in full).
const installmentsByArm: Record<string, { count: number; intervalDays: number }> = {
  JSS1: { count: 3, intervalDays: 30 },
  JSS2: { count: 2, intervalDays: 30 },
  SS1: { count: 1, intervalDays: 30 },
}

const termSession = '2025/2026'
const classArmNames: Record<string, string> = { greenfield: 'JSS1', hillcrest: 'SS1' }
const DAY_MS = 24 * 60 * 60 * 1000

/* ---------------- kobo helpers, copied from the fees actions ---------------- */

const sumKobo = (values: number[]): number => values.reduce((sum, value) => sum + value, 0)

const splitAmount = (amount: number, count: number): number[] =>
  Array.from(
    { length: count },
    (_, index) => Math.floor((amount * (index + 1)) / count) - Math.floor((amount * index) / count)
  )

const distributeAmount = (total: number, weights: number[]): number[] => {
  const weightSum = sumKobo(weights)
  if (total <= 0 || weightSum <= 0) return weights.map(() => 0)

  let running = 0
  let assigned = 0

  return weights.map((weight, index) => {
    running += weight
    const target = index === weights.length - 1 ? total : Math.floor((total * running) / weightSum)
    const share = target - assigned
    assigned = target
    return share
  })
}

const naira = (kobo: number): string =>
  `₦${(kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/* ----------------------------- demo billing plan ----------------------------- */
/**
 * Invoices/payments to seed after structures exist. Amounts are placeholders
 * resolved at runtime from the real invoice totals (see `payInvoice`), so the
 * demo stays consistent whatever the fee heads add up to. Idempotent: every
 * step checks for an existing row first.
 */
type InvoicePlan = {
  studentEmail: string
  arm: string
  /** Cents to subtract from one invoice item as a scholarship adjustment (Greenfield only). */
  adjustFirstItemKobo?: number
  payments: Array<{
    /** Which installment invoice (1-based) this payment settles. */
    installment: number
    provider: 'cash' | 'bank_transfer' | 'pos'
    providerRef: string
    payerName: string
    /** 'full' = pay the invoice balance in full; otherwise a kobo amount. */
    amount: 'full' | number
    daysAgo: number
  }>
}

const invoicePlansBySchool: Record<string, InvoicePlan[]> = {
  greenfield: [
    {
      studentEmail: 'chinedu@greenfield.edu.ng',
      arm: 'JSS1',
      payments: [
        // Settles installment 1 (cash).
        { installment: 1, provider: 'cash', providerRef: 'SEED-CASH-CHINEDU-1', payerName: 'Mr. Emeka Okonkwo', amount: 'full', daysAgo: 2 },
        // Partial payment against installment 2 (bank transfer) — leaves a balance.
        { installment: 2, provider: 'bank_transfer', providerRef: 'SEED-TRF-CHINEDU-2', payerName: 'Mr. Emeka Okonkwo', amount: 50000, daysAgo: 0 },
      ],
    },
    {
      studentEmail: 'amaka@greenfield.edu.ng',
      arm: 'JSS1',
      // ₦50 scholarship adjustment on her first installment, then a POS payment.
      adjustFirstItemKobo: 5000,
      payments: [
        { installment: 1, provider: 'pos', providerRef: 'SEED-POS-AMAKA-1', payerName: 'Mr. Emeka Okonkwo', amount: 'full', daysAgo: 1 },
      ],
    },
    {
      studentEmail: 'ngozi@greenfield.edu.ng',
      arm: 'JSS2',
      // No payment: she is the outstanding balance / defaulter demo.
      payments: [],
    },
  ],
  hillcrest: [
    {
      studentEmail: 'tunde@hillcrest.edu.ng',
      arm: 'SS1',
      payments: [
        { installment: 1, provider: 'cash', providerRef: 'SEED-CASH-TUNDE-1', payerName: 'Mrs. Funke Bakare', amount: 'full', daysAgo: 3 },
      ],
    },
    {
      studentEmail: 'zainab@hillcrest.edu.ng',
      arm: 'SS1',
      payments: [
        // ₦500 of her ₦3,050 (after the ₦100 fixed discount) — partial.
        { installment: 1, provider: 'pos', providerRef: 'SEED-POS-ZAINAB-1', payerName: 'Zainab Bello', amount: 50000, daysAgo: 0 },
      ],
    },
  ],
}

/** Mirror of the actions-layer discount rules (subset needed for the seed). */
async function appliedDiscountsForStudent(
  schoolId: string,
  studentId: string,
  classArmId: string,
  academicTermId: string,
  subtotal: number
): Promise<Array<{ name: string; amount: number }>> {
  if (subtotal <= 0) return []

  const rows = await db.select().from(discounts).where(and(eq(discounts.schoolId, schoolId), eq(discounts.isActive, true)))
  if (rows.length === 0) return []

  let isLaterSibling = false
  if (rows.some((row) => row.type === 'sibling')) {
    const [student] = await db.select({ guardianPhone: users.guardianPhone }).from(users).where(eq(users.id, studentId)).limit(1)
    if (student?.guardianPhone) {
      const siblings = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.schoolId, schoolId),
            eq(users.role, 'student'),
            eq(users.guardianPhone, student.guardianPhone)
          )
        )
        .orderBy(asc(users.createdAt), asc(users.id))
      isLaterSibling = siblings.length > 1 && siblings[0]?.id !== studentId
    }
  }

  return rows.flatMap((row) => {
    if (row.classArmId && row.classArmId !== classArmId) return []
    if (row.academicTermId && row.academicTermId !== academicTermId) return []
    if (row.type === 'sibling' && !isLaterSibling) return []

    const amount =
      row.type === 'fixed'
        ? Math.min(row.value, subtotal)
        : Math.floor((subtotal * Math.min(Math.max(row.value, 0), 100)) / 100)

    return amount > 0 ? [{ name: row.name, amount }] : []
  })
}

/** Recompute an invoice's totals from items, adjustments and allocations. */
async function refreshInvoiceTotals(schoolId: string, invoiceId: string): Promise<{
  totalAmount: number
  paidAmount: number
  balanceAmount: number
  status: string
  outstanding: Array<{ invoiceItemId: string; due: number }>
}> {
  const items = await db
    .select({ id: invoiceItems.id, amount: invoiceItems.amount, discountAmount: invoiceItems.discountAmount })
    .from(invoiceItems)
    .where(and(eq(invoiceItems.schoolId, schoolId), eq(invoiceItems.invoiceId, invoiceId)))
    .orderBy(asc(invoiceItems.createdAt), asc(invoiceItems.id))

  const adjustmentRows = await db
    .select({ invoiceItemId: feeAdjustments.invoiceItemId, amount: feeAdjustments.amount })
    .from(feeAdjustments)
    .where(and(eq(feeAdjustments.schoolId, schoolId), eq(feeAdjustments.invoiceId, invoiceId)))

  const allocationRows = await db
    .select({ invoiceItemId: paymentAllocations.invoiceItemId, allocatedAmount: paymentAllocations.allocatedAmount })
    .from(paymentAllocations)
    .where(eq(paymentAllocations.schoolId, schoolId))

  const adjustedByItem = new Map<string, number>()
  for (const row of adjustmentRows) {
    adjustedByItem.set(row.invoiceItemId, (adjustedByItem.get(row.invoiceItemId) ?? 0) + row.amount)
  }
  const allocatedByItem = new Map<string, number>()
  for (const row of allocationRows) {
    allocatedByItem.set(row.invoiceItemId, (allocatedByItem.get(row.invoiceItemId) ?? 0) + row.allocatedAmount)
  }

  const outstanding = items.map((item) => ({
    invoiceItemId: item.id,
    due: Math.max(
      0,
      item.amount - item.discountAmount - (adjustedByItem.get(item.id) ?? 0) - (allocatedByItem.get(item.id) ?? 0)
    ),
  }))

  const itemTotal = sumKobo(items.map((item) => item.amount - item.discountAmount))
  const adjustmentTotal = sumKobo(adjustmentRows.map((row) => row.amount))
  const totalAmount = Math.max(0, itemTotal - adjustmentTotal)
  const balanceAmount = sumKobo(outstanding.map((item) => item.due))
  const paidAmount = totalAmount - balanceAmount
  const status = balanceAmount === 0 ? 'paid' : 'open'

  await db
    .update(invoices)
    .set({ totalAmount, paidAmount, balanceAmount, status, updatedAt: new Date() })
    .where(and(eq(invoices.schoolId, schoolId), eq(invoices.id, invoiceId)))

  return { totalAmount, paidAmount, balanceAmount, status, outstanding }
}

/** Record one payment against an invoice, allocating oldest-first, + receipt. */
async function payInvoice(input: {
  schoolId: string
  adminId: string
  invoiceId: string
  studentId: string
  structureName: string
  provider: 'cash' | 'bank_transfer' | 'pos'
  providerRef: string
  payerName: string
  amount: 'full' | number
  daysAgo: number
}): Promise<void> {
  const [existing] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.schoolId, input.schoolId), eq(payments.providerRef, input.providerRef)))
    .limit(1)
  if (existing) {
    console.log(`    ○ Payment already recorded (${input.providerRef}) — skipped`)
    return
  }

  // Refresh first so the balance (and therefore a 'full' payment) is current.
  const snapshot = await refreshInvoiceTotals(input.schoolId, input.invoiceId)
  const owed = sumKobo(snapshot.outstanding.map((item) => item.due))
  const amountPaid = input.amount === 'full' ? owed : Math.min(input.amount, owed)
  if (amountPaid <= 0) {
    console.log(`    ○ Nothing owed on that invoice — payment skipped (${input.providerRef})`)
    return
  }

  const paymentDate = new Date(Date.now() - input.daysAgo * DAY_MS)

  await db.transaction(async (tx) => {
    const [payment] = await tx
      .insert(payments)
      .values({
        schoolId: input.schoolId,
        studentId: input.studentId,
        invoiceId: input.invoiceId,
        payerName: input.payerName,
        providerRef: input.providerRef,
        amount: amountPaid,
        paidAmount: amountPaid,
        paymentDate,
        status: 'success',
        provider: input.provider,
      })
      .returning({ id: payments.id })

    let remaining = amountPaid
    for (const item of snapshot.outstanding) {
      if (remaining <= 0) break
      const allocation = Math.min(remaining, item.due)
      if (allocation <= 0) continue
      await tx.insert(paymentAllocations).values({
        schoolId: input.schoolId,
        paymentId: payment!.id,
        invoiceItemId: item.invoiceItemId,
        allocatedAmount: allocation,
      })
      remaining -= allocation
    }

    const [lastReceipt] = await tx
      .select({ receiptNumber: receipts.receiptNumber })
      .from(receipts)
      .where(eq(receipts.schoolId, input.schoolId))
      .orderBy(desc(receipts.receiptNumber))
      .limit(1)

    const nextReceiptNumber = lastReceipt?.receiptNumber
      ? String(Number(lastReceipt.receiptNumber) + 1).padStart(6, '0')
      : '000001'

    await tx.insert(receipts).values({
      schoolId: input.schoolId,
      paymentId: payment!.id,
      receiptNumber: nextReceiptNumber,
      studentId: input.studentId,
      amount: amountPaid,
      currency: 'NGN',
      paymentMethod: input.provider,
      receivedBy: input.adminId,
      description: input.structureName,
      paymentDate,
    })

    console.log(`    ✅ ${input.provider} payment ${naira(amountPaid)} — receipt ${nextReceiptNumber}`)
  })

  await refreshInvoiceTotals(input.schoolId, input.invoiceId)
}

export async function seedDemoFees() {
  await ensureMigrations()

  for (const fixture of fixtures) {
    console.log(`\n🏪 Seeding fees for ${fixture.name} (${fixture.slug})`)

    // 1. Upsert school
    const [school] = await db
      .insert(schools)
      .values({ slug: fixture.slug, name: fixture.name, settings: fixture.settings ?? {} })
      .onConflictDoUpdate({ target: schools.slug, set: { name: fixture.name, settings: fixture.settings ?? {} } })
      .returning()

    // 2. Create admin user if not exists
    const [existingUser] = await db.select().from(users).where(eq(users.email, fixture.admin.email)).limit(1)
    if (!existingUser) {
      await auth.api.signUpEmail({ body: { email: fixture.admin.email, password: fixture.admin.password, name: fixture.admin.name } })
      await db.update(users).set({ schoolId: school.id, role: 'admin', isActive: true }).where(eq(users.email, fixture.admin.email))
      console.log(`  ✅ Created admin: ${fixture.admin.email}`)
    } else {
      await db.update(users).set({ schoolId: school.id, role: 'admin', isActive: true }).where(eq(users.email, fixture.admin.email))
      console.log(`  ✅ Admin already exists: ${fixture.admin.email}`)
    }

    const [adminRow] = await db.select({ id: users.id }).from(users).where(eq(users.email, fixture.admin.email)).limit(1)
    const adminId = adminRow!.id

    // 3. Create class (e.g., JSS1 / SS1)
    const className = classArmNames[fixture.slug]
    const [existingClass] = await db.select().from(classes).where(and(eq(classes.schoolId, school.id), eq(classes.name, className))).limit(1)
    let classId: string
    if (!existingClass) {
      const [createdClass] = await db.insert(classes).values({ schoolId: school.id, name: className, level: fixture.slug === 'greenfield' ? 1 : 10 }).returning()
      classId = createdClass.id
      console.log(`  ✅ Created class: ${className}`)
    } else {
      classId = existingClass.id
    }

    // 4. Create class arm
    const armName = classArmNames[fixture.slug]
    const [existingArm] = await db.select().from(classArms).where(and(eq(classArms.schoolId, school.id), eq(classArms.name, armName))).limit(1)
    let armId: string
    if (!existingArm) {
      const [createdArm] = await db.insert(classArms).values({ schoolId: school.id, classId, name: armName }).returning()
      armId = createdArm.id
      console.log(`  ✅ Created class arm: ${armName}`)
    } else {
      armId = existingArm.id
      console.log(`  ○ Class arm already exists: ${armName}`)
    }

    // 4b. A second arm for Greenfield, so class-scoped billing is testable.
    let secondArmId: string | null = null
    let secondArmName: string | null = null
    if (fixture.slug === 'greenfield') {
      const [existingSecondClass] = await db
        .select()
        .from(classes)
        .where(and(eq(classes.schoolId, school.id), eq(classes.name, 'JSS2')))
        .limit(1)

      const secondClassId = existingSecondClass
        ? existingSecondClass.id
        : (
            await db
              .insert(classes)
              .values({ schoolId: school.id, name: 'JSS2', level: 2 })
              .returning()
          )[0].id

      const [existingSecondArm] = await db
        .select()
        .from(classArms)
        .where(and(eq(classArms.schoolId, school.id), eq(classArms.name, 'JSS2')))
        .limit(1)

      secondArmId = existingSecondArm
        ? existingSecondArm.id
        : (
            await db
              .insert(classArms)
              .values({ schoolId: school.id, classId: secondClassId, name: 'JSS2' })
              .returning()
          )[0].id
      secondArmName = 'JSS2'
    }

    // 5. Create academic term
    const [existingTerm] = await db.select().from(academicTerms).where(eq(academicTerms.schoolId, school.id)).limit(1)
    let termId: string
    if (!existingTerm) {
      const [createdTerm] = await db.insert(academicTerms).values({ schoolId: school.id, session: termSession, termNumber: 1, startsOn: '2025-09-01T00:00:00.000Z', endsOn: '2026-07-31T00:00:00.000Z', isCurrent: true }).returning()
      termId = createdTerm.id
      console.log(`  ✅ Created academic term: ${termSession} T1`)
    } else {
      termId = existingTerm.id
      console.log(`  ○ Academic term already exists`)
    }

    // 6. Create fee heads
    const headsToCreate = feeHeadsBySchool[fixture.slug] || []
    const headIdByName = new Map<string, string>()
    for (const head of headsToCreate) {
      const [existingHead] = await db.select().from(feeHeads).where(and(eq(feeHeads.schoolId, school.id), eq(feeHeads.name, head.name))).limit(1)
      if (!existingHead) {
        const [createdHead] = await db.insert(feeHeads).values({ schoolId: school.id, name: head.name, description: head.description, isActive: true }).returning()
        headIdByName.set(head.name, createdHead.id)
        console.log(`  ✅ Created fee head: ${head.name}`)
      } else {
        headIdByName.set(head.name, existingHead.id)
        console.log(`  ○ Fee head already exists: ${head.name}`)
      }
    }

    // 7. Fee structure per arm (idempotent, keeps installment counts in step).
    //    Greenfield: JSS1 (3 installments) + JSS2 (2). Hillcrest: SS1 (1).
    const armsToBill: Array<{ armId: string; armNameForLayout: string }> = [
      { armId, armNameForLayout: armName },
    ]
    if (secondArmId && secondArmName) {
      armsToBill.push({ armId: secondArmId, armNameForLayout: secondArmName })
    }

    const structureByArm = new Map<string, { id: string; name: string }>()
    for (const arm of armsToBill) {
      const layout = installmentsByArm[arm.armNameForLayout] ?? { count: 1, intervalDays: 30 }
      const structureName = `${arm.armNameForLayout} - ${termSession} T1`

      const [existingStructure] = await db.select().from(feeStructures).where(and(eq(feeStructures.schoolId, school.id), eq(feeStructures.name, structureName))).limit(1)

      let structureId: string
      if (!existingStructure) {
        const [createdStructure] = await db
          .insert(feeStructures)
          .values({
            schoolId: school.id,
            name: structureName,
            classArmId: arm.armId,
            academicTermId: termId,
            installmentCount: layout.count,
            installmentIntervalDays: layout.intervalDays,
            isActive: true,
          })
          .returning()
        structureId = createdStructure.id
        console.log(`  ✅ Created fee structure: ${structureName} (${layout.count} installment${layout.count === 1 ? '' : 's'})`)
      } else {
        structureId = existingStructure.id
        await db
          .update(feeStructures)
          .set({ installmentCount: layout.count, installmentIntervalDays: layout.intervalDays, classArmId: arm.armId, academicTermId: termId })
          .where(eq(feeStructures.id, structureId))
        console.log(`  ○ Fee structure already exists: ${structureName}`)
      }

      structureByArm.set(arm.armNameForLayout, { id: structureId, name: structureName })

      // Structure items: add only the missing heads (never duplicate).
      for (const head of headsToCreate) {
        const feeHeadId = headIdByName.get(head.name)
        if (!feeHeadId) continue
        const [existingItem] = await db
          .select({ id: feeStructureItems.id })
          .from(feeStructureItems)
          .where(
            and(
              eq(feeStructureItems.schoolId, school.id),
              eq(feeStructureItems.feeStructureId, structureId),
              eq(feeStructureItems.feeHeadId, feeHeadId)
            )
          )
          .limit(1)
        if (!existingItem) {
          await db.insert(feeStructureItems).values({ schoolId: school.id, feeStructureId: structureId, feeHeadId, amount: head.amountKobo, isActive: true })
          console.log(`  ✅ Added ${head.name} to ${structureName}: ${naira(head.amountKobo)}`)
        }
      }
    }

    // 8. Students and parents, so the fees page has something to invoice.
    //    guardianPhone is set on both insert and update so re-running the
    //    seed repairs older rows that were created without one.
    for (const student of peopleBySchool[fixture.slug]?.students ?? []) {
      const studentArmId = student.arm === 'JSS2' ? secondArmId : armId

      // Ensure the student has a Better Auth account so they can log in.
      // Idempotent: skips if an account already exists for this email.
      const [existingStudentAccount] = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.accountId, student.email))
        .limit(1)

      if (!existingStudentAccount) {
        try {
          await auth.api.signUpEmail({
            body: { email: student.email, password: 'demo2026', name: student.name },
          })
        } catch {
          // Account already exists from a previous run — that's fine, we'll
          // still assign schoolId + role below.
        }
      }

      await db
        .insert(users)
        .values({
          name: student.name,
          email: student.email,
          schoolId: school.id,
          role: 'student',
          isActive: true,
          classArmId: studentArmId,
          guardianPhone: student.guardianPhone ?? null,
        })
        .onConflictDoNothing({ target: users.email })

      // signUpEmail creates the row without schoolId (input:false), so always
      // re-assign school + role here to guarantee the user can log in.
      await db
        .update(users)
        .set({
          schoolId: school.id,
          role: 'student',
          isActive: true,
          classArmId: studentArmId,
          guardianPhone: student.guardianPhone ?? null,
        })
        .where(eq(users.email, student.email))

      console.log(`  ✅ Student: ${student.name}`)
    }

    // 8b. Create dedicated virtual accounts for students so parents can
    //     transfer fees directly to their child's account number.
    const dvaBank = {
      greenfield: { name: 'Wema Bank', code: '035' },
      hillcrest: { name: 'Access Bank', code: '044' },
    }[fixture.slug] ?? { name: 'Wema Bank', code: '035' }

    let dvaCounter = 1000000000
    for (const student of peopleBySchool[fixture.slug]?.students ?? []) {
      const studentRow = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, student.email), eq(users.role, 'student')))
        .limit(1)

      if (!studentRow) continue

      const [existingSva] = await db
        .select({ id: studentVirtualAccounts.id })
        .from(studentVirtualAccounts)
        .where(eq(studentVirtualAccounts.studentId, studentRow[0].id))
        .limit(1)

      if (!existingSva) {
        dvaCounter += 1
        await db.insert(studentVirtualAccounts).values({
          schoolId: school.id,
          studentId: studentRow[0].id,
          bankName: dvaBank.name,
          bankCode: dvaBank.code,
          accountNumber: String(dvaCounter),
          accountName: `${fixture.name.toUpperCase()} - ${student.name
            .split(' ')
            .map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase())
            .join(' ')}`,
          isActive: true,
        })
        console.log(`  ✅ DVA: ${student.name} → ${dvaCounter}`)
      }
    }

    for (const parent of peopleBySchool[fixture.slug]?.parents ?? []) {
      // Ensure the parent has a Better Auth account so they can log in.
      const [existingParentAccount] = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.accountId, parent.email))
        .limit(1)

      if (!existingParentAccount) {
        try {
          await auth.api.signUpEmail({
            body: { email: parent.email, password: 'demo2026', name: parent.name },
          })
        } catch {
          // Account already exists from a previous run — that's fine, we'll
          // still assign schoolId + role below.
        }
      }

      // signUpEmail creates the row without schoolId (input:false), so always
      // re-assign school + role here to guarantee the user can log in.
      await db
        .insert(users)
        .values({
          name: parent.name,
          email: parent.email,
          phone: parent.phone,
          schoolId: school.id,
          role: 'parent',
          isActive: true,
        })
        .onConflictDoNothing({ target: users.email })

      await db
        .update(users)
        .set({
          schoolId: school.id,
          role: 'parent',
          isActive: true,
          phone: parent.phone,
        })
        .where(eq(users.email, parent.email))
      console.log(`  ✅ Parent: ${parent.name}`)
    }

    // 8b. Link parents to children by matching guardian phone.
    //    Idempotent: uses onConflictDoNothing so re-running is safe.
    const parentRows = await db
      .select({ id: users.id, phone: users.phone })
      .from(users)
      .where(and(eq(users.schoolId, school.id), eq(users.role, 'parent')))

    const studentRows = await db
      .select({ id: users.id, guardianPhone: users.guardianPhone })
      .from(users)
      .where(and(eq(users.schoolId, school.id), eq(users.role, 'student')))

    const links = []
    for (const parent of parentRows) {
      const wanted = normalizePhone(parent.phone)
      if (!wanted) continue
      for (const student of studentRows) {
        if (normalizePhone(student.guardianPhone) === wanted) {
          links.push({
            schoolId: school.id,
            studentId: student.id,
            guardianId: parent.id,
            relationship: 'guardian',
            isPrimary: false,
          })
        }
      }
    }

    if (links.length > 0) {
      await db.insert(studentGuardians).values(links).onConflictDoNothing()
      console.log(`  ✅ Linked ${links.length} parent→student guardian relationships`)
    }

    // 9. Discounts (idempotent by name).
    for (const discount of discountsBySchool[fixture.slug] ?? []) {
      const [existingDiscount] = await db
        .select({ id: discounts.id })
        .from(discounts)
        .where(and(eq(discounts.schoolId, school.id), eq(discounts.name, discount.name)))
        .limit(1)
      if (!existingDiscount) {
        await db.insert(discounts).values({
          schoolId: school.id,
          name: discount.name,
          type: discount.type,
          value: discount.value,
          appliesTo: 'invoice',
          isActive: true,
        })
        console.log(`  ✅ Discount: ${discount.name}`)
      } else {
        console.log(`  ○ Discount already exists: ${discount.name}`)
      }
    }

    // 10. Invoices (+ items), scholarship adjustment, payments and receipts.
    for (const plan of invoicePlansBySchool[fixture.slug] ?? []) {
      const [studentRow] = await db
        .select({ id: users.id, name: users.name, classArmId: users.classArmId })
        .from(users)
        .where(and(eq(users.email, plan.studentEmail), eq(users.schoolId, school.id)))
        .limit(1)
      if (!studentRow) {
        console.log(`  ○ Student not found, skipping invoices: ${plan.studentEmail}`)
        continue
      }

      const structure = structureByArm.get(plan.arm)
      if (!structure) {
        console.log(`  ○ No fee structure for arm ${plan.arm}, skipping ${plan.studentEmail}`)
        continue
      }

      console.log(`  🧾 Invoices for ${studentRow.name} (${structure.name})`)

      const structureItems = await db
        .select({
          feeHeadId: feeStructureItems.feeHeadId,
          feeHeadName: feeHeads.name,
          amount: feeStructureItems.amount,
        })
        .from(feeStructureItems)
        .innerJoin(feeHeads, eq(feeHeads.id, feeStructureItems.feeHeadId))
        .where(
          and(
            eq(feeStructureItems.schoolId, school.id),
            eq(feeStructureItems.feeStructureId, structure.id),
            eq(feeStructureItems.isActive, true)
          )
        )
        .orderBy(asc(feeHeads.name))

      if (structureItems.length === 0) {
        console.log(`    ○ Structure has no fee heads — skipped`)
        continue
      }

      const [structureRow] = await db
        .select({
          installmentCount: feeStructures.installmentCount,
          installmentIntervalDays: feeStructures.installmentIntervalDays,
        })
        .from(feeStructures)
        .where(eq(feeStructures.id, structure.id))
        .limit(1)

      const count = Math.min(Math.max(structureRow?.installmentCount ?? 1, 1), 12)
      const intervalDays = Math.max(structureRow?.installmentIntervalDays ?? 30, 0)
      const itemShares = structureItems.map((item) => splitAmount(item.amount, count))
      const baseDue = new Date(Date.now() + 30 * DAY_MS)

      const invoiceIdByInstallment = new Map<number, string>()

      for (let installment = 1; installment <= count; installment += 1) {
        const shares = itemShares.map((parts) => parts[installment - 1] ?? 0)
        const subtotal = sumKobo(shares)
        const dueDate = new Date(baseDue.getTime() + (installment - 1) * intervalDays * DAY_MS)

        const [existingInvoice] = await db
          .select({ id: invoices.id })
          .from(invoices)
          .where(
            and(
              eq(invoices.schoolId, school.id),
              eq(invoices.studentId, studentRow.id),
              eq(invoices.feeStructureId, structure.id),
              eq(invoices.installmentNumber, installment)
            )
          )
          .limit(1)

        if (existingInvoice) {
          invoiceIdByInstallment.set(installment, existingInvoice.id)
          console.log(`    ○ Installment ${installment} invoice already exists`)
          continue
        }

        const studentArmId = studentRow.classArmId ?? armId
        const applied = await appliedDiscountsForStudent(school.id, studentRow.id, studentArmId, termId, subtotal)
        const discountTotal = Math.min(subtotal, sumKobo(applied.map((d) => d.amount)))
        const itemDiscounts = distributeAmount(discountTotal, shares)
        const discountReason = applied.length > 0 ? applied.map((d) => d.name).join(', ') : null
        const charged = subtotal - discountTotal

        const [invoice] = await db
          .insert(invoices)
          .values({
            schoolId: school.id,
            studentId: studentRow.id,
            feeStructureId: structure.id,
            installmentNumber: installment,
            totalAmount: charged,
            paidAmount: 0,
            balanceAmount: charged,
            dueDate,
            status: 'open',
          })
          .returning({ id: invoices.id })

        for (let index = 0; index < structureItems.length; index += 1) {
          const share = shares[index] ?? 0
          if (share <= 0) continue
          await db.insert(invoiceItems).values({
            schoolId: school.id,
            invoiceId: invoice!.id,
            feeHeadId: structureItems[index]!.feeHeadId,
            description:
              count > 1
                ? `${structureItems[index]!.feeHeadName} (${installment} of ${count})`
                : structureItems[index]!.feeHeadName,
            amount: share,
            discountAmount: itemDiscounts[index] ?? 0,
            discountReason,
          })
        }

        invoiceIdByInstallment.set(installment, invoice!.id)
        console.log(
          `    ✅ Installment ${installment}/${count}: ${naira(charged)}` +
            (discountTotal > 0 ? ` (after ${naira(discountTotal)} discount: ${discountReason})` : '')
        )
      }

      // Scholarship adjustment on the first installment's first item.
      if (plan.adjustFirstItemKobo && plan.adjustFirstItemKobo > 0) {
        const firstInvoiceId = invoiceIdByInstallment.get(1)
        if (firstInvoiceId) {
          const [firstItem] = await db
            .select({ id: invoiceItems.id })
            .from(invoiceItems)
            .where(and(eq(invoiceItems.schoolId, school.id), eq(invoiceItems.invoiceId, firstInvoiceId)))
            .orderBy(asc(invoiceItems.createdAt), asc(invoiceItems.id))
            .limit(1)

          if (firstItem) {
            const [existingAdjustment] = await db
              .select({ id: feeAdjustments.id })
              .from(feeAdjustments)
              .where(
                and(
                  eq(feeAdjustments.schoolId, school.id),
                  eq(feeAdjustments.invoiceItemId, firstItem.id),
                  eq(feeAdjustments.reasonCode, 'scholarship'),
                  eq(feeAdjustments.amount, plan.adjustFirstItemKobo)
                )
              )
              .limit(1)

            if (!existingAdjustment) {
              await db.insert(feeAdjustments).values({
                schoolId: school.id,
                invoiceId: firstInvoiceId,
                invoiceItemId: firstItem.id,
                amount: plan.adjustFirstItemKobo,
                reasonCode: 'scholarship',
                note: 'Seed demo scholarship',
                actorId: adminId,
              })
              console.log(`    ✅ Scholarship adjustment ${naira(plan.adjustFirstItemKobo)} on installment 1`)
              await refreshInvoiceTotals(school.id, firstInvoiceId)
            } else {
              console.log(`    ○ Scholarship adjustment already exists`)
            }
          }
        }
      }

      // Payments + receipts.
      for (const paymentPlan of plan.payments) {
        const invoiceId = invoiceIdByInstallment.get(paymentPlan.installment)
        if (!invoiceId) continue
        await payInvoice({
          schoolId: school.id,
          adminId,
          invoiceId,
          studentId: studentRow.id,
          structureName: structure.name,
          provider: paymentPlan.provider,
          providerRef: paymentPlan.providerRef,
          payerName: paymentPlan.payerName,
          amount: paymentPlan.amount,
          daysAgo: paymentPlan.daysAgo,
        })
      }
    }
  }

  console.log('\n🎉 Phase 7 fee demo data seeding complete!')
  console.log('👉 Log in as ada@greenfield.edu.ng / greenfield2026 and open /dashboard/setup/fees')
  console.log('👉 Or bola@hillcrest.edu.ng / hillcrest2026 for the Hillcrest demo')
}
