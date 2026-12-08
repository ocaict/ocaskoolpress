import { NextResponse } from 'next/server'

import { countSchoolUsers, listSchoolUsers } from '@/lib/repository'
import { requireUserTenant } from '@/lib/tenant'

/**
 * The tenancy probe.
 *
 * Built entirely from the tenant guard and the repository layer, so it is the
 * cheapest way to answer "can school B reach school A's data?" with a direct
 * HTTP call rather than by looking at the UI:
 *
 *   curl -b hillcrest.cookies /s/greenfield/...  → 404
 *   curl -b hillcrest.cookies /s/hillcrest/...   → hillcrest's rows only
 *
 * A cookie never carries the schoolId. The slug in the URL is checked against
 * the session's school and a mismatch is indistinguishable from "not found".
 */
export async function GET() {
  const { user, tenant } = await requireUserTenant()

  const [staff, staffCount] = await Promise.all([
    listSchoolUsers(tenant),
    countSchoolUsers(tenant),
  ])

  return NextResponse.json({
    school: { id: tenant.id, name: tenant.name, slug: tenant.slug },
    viewer: { id: user.id, role: user.role },
    staffCount,
    staff,
  })
}
