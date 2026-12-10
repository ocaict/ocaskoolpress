import { NextResponse } from 'next/server'

import { db } from '@/db'
import { jobRuns, jobs } from '@/db/schema'
import { and, desc, eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'

/**
 * GET /api/jobs/runs?jobId=...
 *
 * List job run history for a specific job. Admin-only.
 */
export async function GET(request: Request) {
  const { tenant } = await requireAdminTenant()

  const { searchParams } = new URL(request.url)
  const jobId = searchParams.get('jobId')

  if (!jobId) {
    return NextResponse.json(
      { error: 'Missing jobId parameter' },
      { status: 400 }
    )
  }

  // Verify the job belongs to this school
  const [job] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(
      eq(jobs.id, jobId),
      eq(jobs.schoolId, tenant.id)
    ))
    .limit(1)

  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  const runs = await db
    .select({
      id: jobRuns.id,
      status: jobRuns.status,
      attempts: jobRuns.attempts,
      maxAttempts: jobRuns.maxAttempts,
      lastError: jobRuns.lastError,
      startedAt: jobRuns.startedAt,
      completedAt: jobRuns.completedAt,
      createdAt: jobRuns.createdAt,
    })
    .from(jobRuns)
    .where(eq(jobRuns.jobId, jobId))
    .orderBy(desc(jobRuns.createdAt))
    .limit(50)

  return NextResponse.json({ runs })
}
