/**
 * The one place a school-scoped query is allowed to be built.
 *
 * Rule: no route, page or server action passes `schoolId` into a query as a
 * value it took from the caller. It takes a `Tenant` from `requireUserTenant()`
 * and filters through here, so a bug can only ever narrow a result — never
 * widen it to another school's rows.
 */
import { count, eq, type SQL } from 'drizzle-orm'
import type { AnyPgColumn, AnyPgTable } from 'drizzle-orm/pg-core'

import { db } from '@/db'
import { users } from '@/db/schema'
import type { Tenant } from '@/lib/tenant'

/** Table shape every school-owned table satisfies. */
type SchoolOwnedTable = AnyPgTable & { schoolId: AnyPgColumn }

/** `where` clause for reads, updates and deletes. */
export function inSchool(table: SchoolOwnedTable, tenant: Tenant): SQL {
  return eq(table.schoolId, tenant.id)
}

/**
 * Insert values, with the school stamped on by the server. A value coming from
 * a form may not set `schoolId`; this overrides it regardless.
 *
 * The constraint is `object` rather than `{ schoolId?: string }`: a constraint
 * whose properties are all optional is a "weak type", and TypeScript then
 * refuses literals that share no key with it — which is every insert payload.
 */
export function ownedBySchool<T extends object>(tenant: Tenant, values: T): T & { schoolId: string } {
  return { ...values, schoolId: tenant.id }
}

/** Staff accounts belonging to one school. The first scoped query in the app. */
export async function listSchoolUsers(tenant: Tenant) {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
    })
    .from(users)
    .where(inSchool(users, tenant))
    .orderBy(users.name)
}

/** Count only — used on the dashboard, where the list is not needed yet. */
export async function countSchoolUsers(tenant: Tenant): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(users)
    .where(inSchool(users, tenant))

  return Number(row?.total ?? 0)
}
