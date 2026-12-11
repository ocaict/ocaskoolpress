import { NextResponse } from 'next/server'

import { db } from '@/db'
import { jobRuns, jobs, schools } from '@/db/schema'
import { and, desc, eq, sql } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'

/**
 * GET /api/jobs/dead-letter
 *
 * Lists job runs that have exhausted their retries (status = failed and
 * attempts >= max_attempts) — the dead-letter queue. Admin-only, scoped to
 * the caller's school.
 */
export async function GET() {
  const { tenant } = await requireAdminTenant()

  const deadLetters = await db
    .select({
      id: jobRuns.id,
      jobId: jobRuns.jobId,
      jobName: jobs.name,
      jobType: jobs.type,
      schoolId: jobRuns.schoolId,
      status: jobRuns.status,
      attempts: jobRuns.attempts,
      maxAttempts: jobRuns.maxAttempts,
      lastError: jobRuns.lastError,
      startedAt: jobRuns.startedAt,
      completedAt: jobRuns.completedAt,
      createdAt: jobRuns.createdAt,
    })
    .from(jobRuns)
    .innerJoin(jobs, eq(jobs.id, jobRuns.jobId))
    .innerJoin(schools, eq(schools.id, jobRuns.schoolId))
    .where(
      and(
        eq(jobRuns.schoolId, tenant.id),
        eq(jobRuns.status, 'failed'),
        sql`${jobRuns.attempts} >= ${jobRuns.maxAttempts}`
      )
    )
    .orderBy(desc(jobRuns.createdAt))
    .limit(50)

  return NextResponse.json({ deadLetters })
}
