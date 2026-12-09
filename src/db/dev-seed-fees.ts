import { eq, and } from 'drizzle-orm'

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
} from '@/db/schema'
import { auth } from '@/lib/auth'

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

// Students and parents so invoices and payments can be tested end to end.
const peopleBySchool: Record<
  string,
  {
    students: Array<{ name: string; email: string; arm?: string }>
    parents: Array<{ name: string; email: string; phone: string }>
  }
> = {
  greenfield: {
    students: [
      { name: 'Chinedu Okonkwo', email: 'chinedu@greenfield.edu.ng' },
      { name: 'Amaka Eze', email: 'amaka@greenfield.edu.ng' },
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

const termSession = '2025/2026'
const classArmNames: Record<string, string> = { greenfield: 'JSS1', hillcrest: 'SS1' }

async function seedFees() {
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
      await db.update(users).set({ schoolId: school.id, role: 'admin' }).where(eq(users.email, fixture.admin.email))
      console.log(`  ✅ Created admin: ${fixture.admin.email}`)
    } else {
      await db.update(users).set({ schoolId: school.id, role: 'admin' }).where(eq(users.email, fixture.admin.email))
      console.log(`  ✅ Admin already exists: ${fixture.admin.email}`)
    }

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
    }

    // 5. Create academic term
    const [existingTerm] = await db.select().from(academicTerms).where(eq(academicTerms.schoolId, school.id)).limit(1)
    if (!existingTerm) {
      const [createdTerm] = await db.insert(academicTerms).values({ schoolId: school.id, session: termSession, termNumber: 1, startsOn: '2025-09-01T00:00:00.000Z', endsOn: '2026-07-31T00:00:00.000Z', isCurrent: true }).returning()
      console.log(`  ✅ Created academic term: ${termSession} T1`)
    } else {
      console.log(`  ○ Academic term already exists`)
    }

    // 6. Create fee heads
    const headsToCreate = feeHeadsBySchool[fixture.slug] || []
    for (const head of headsToCreate) {
      const [existingHead] = await db.select().from(feeHeads).where(and(eq(feeHeads.schoolId, school.id), eq(feeHeads.name, head.name))).limit(1)
      if (!existingHead) {
        await db.insert(feeHeads).values({ schoolId: school.id, name: head.name, description: head.description, isActive: true })
        console.log(`  ✅ Created fee head: ${head.name}`)
      } else {
        console.log(`  ○ Fee head already exists: ${head.name}`)
      }
    }

    // 7. Create fee structure + items
    const term = await db.select().from(academicTerms).where(and(eq(academicTerms.schoolId, school.id))).limit(1)
    const termId = term[0]?.id

    if (termId && headsToCreate.length > 0) {
      const structureName = `${armName} - ${termSession} T1`

      const [existingStructure] = await db.select().from(feeStructures).where(and(eq(feeStructures.schoolId, school.id), eq(feeStructures.name, structureName))).limit(1)
      if (!existingStructure) {
        const [createdStructure] = await db.insert(feeStructures).values({ schoolId: school.id, name: structureName, classArmId: armId, academicTermId: termId, isActive: true }).returning()

        // Create fee structure items
        for (const head of headsToCreate) {
          const [feeHead] = await db.select().from(feeHeads).where(and(eq(feeHeads.schoolId, school.id), eq(feeHeads.name, head.name))).limit(1)
          if (feeHead) {
            await db.insert(feeStructureItems).values({ schoolId: school.id, feeStructureId: createdStructure.id, feeHeadId: feeHead.id, amount: head.amountKobo, isActive: true })
            console.log(`  ✅ Added ${head.name} to structure: ₦${(head.amountKobo / 100).toLocaleString('en-NG')}`)
          }
        }
        console.log(`  ✅ Created fee structure: ${structureName}`)
      } else {
        console.log(`  ○ Fee structure already exists`)
      }
    }

    // 8. Students and parents, so the fees page has something to invoice
    for (const student of peopleBySchool[fixture.slug]?.students ?? []) {
      const studentArmId = student.arm === 'JSS2' ? secondArmId : armId

      await db
        .insert(users)
        .values({
          name: student.name,
          email: student.email,
          schoolId: school.id,
          role: 'student',
          isActive: true,
          classArmId: studentArmId,
        })
        .onConflictDoNothing({ target: users.email })

      // Keep existing rows in step with the seed too.
      await db
        .update(users)
        .set({ classArmId: studentArmId })
        .where(and(eq(users.email, student.email), eq(users.role, 'student')))

      console.log(`  ✅ Student: ${student.name}`)
    }

    for (const parent of peopleBySchool[fixture.slug]?.parents ?? []) {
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
      console.log(`  ✅ Parent: ${parent.name}`)
    }
  }

  console.log('\n🎉 Phase 7 fee data seeding complete!')
  console.log('👉 Go to /s/:slug/setup/fees to test the UI')
  process.exit(0)
}

// Run
seedFees().catch((e) => {
  console.error('❌ Seeding failed:', e)
  process.exit(1)
})