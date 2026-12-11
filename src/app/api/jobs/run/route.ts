import { NextResponse } from 'next/server'

import { db } from '@/db'
import { jobRuns, jobs } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { CompositeNotifier } from '@/lib/notifications'
import { requireAdminTenant } from '@/lib/tenant'

const HANDLERS: Record<string, (jobId: string) => Promise<void>> = {}

async function loadHandlers(schoolId: string) {
  const { runAbsenceDigest } = await import('@/lib/jobs/absenceDigest')
  const { runFeeReminder } = await import('@/lib/jobs/feeReminder')
  const { runWeeklyBursarSummary } = await import('@/lib/jobs/weeklyBursarSummary')
  const { runResultsPublished } = await import('@/lib/jobs/resultsPublished')
  const { nextRunAfter } = await import('@/lib/jobs/scheduler')

  const notifier = new CompositeNotifier(schoolId)

  HANDLERS.absence_digest = (jobId) =>
    runAbsenceDigest(schoolId, jobId, notifier)
  HANDLERS.fee_reminder = (jobId) =>
    runFeeReminder(schoolId, jobId, notifier)
  HANDLERS.weekly_bursar_summary = (jobId) =>
    runWeeklyBursarSummary(schoolId, jobId, notifier)
  HANDLERS.results_published = (jobId) =>
    runResultsPublished(schoolId, jobId, notifier)

  return { nextRunAfter }
}

/**
 * POST /api/jobs/run?jobId=...
 *
 * Manually trigger a specific job immediately. Admin-only.
 */
export async function POST(request: Request) {
  const { tenant } = await requireAdminTenant()

  const { searchParams } = new URL(request.url)
  const jobId = searchParams.get('jobId')

  if (!jobId) {
    return NextResponse.json(
      { error: 'Missing jobId parameter' },
      { status: 400 }
    )
  }

  // Verify the job exists and belongs to this school
  const [job] = await db
    .select({ id: jobs.id, name: jobs.name, type: jobs.type, cron: jobs.cron })
    .from(jobs)
    .where(and(
      eq(jobs.id, jobId),
      eq(jobs.schoolId, tenant.id)
    ))
    .limit(1)

  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  const { nextRunAfter } = await loadHandlers(tenant.id)
  const handler = HANDLERS[job.type]

  if (!handler) {
    return NextResponse.json({ error: 'No handler for job type' }, { status: 400 })
  }

  // Create a job run row
  const [run] = await db
    .insert(jobRuns)
    .values({
      jobId: job.id,
      schoolId: tenant.id,
      status: 'running',
      startedAt: new Date(),
    })
    .returning({ id: jobRuns.id })

  try {
    await handler(job.id)

    await db
      .update(jobRuns)
      .set({ status: 'success', completedAt: new Date() })
      .where(eq(jobRuns.id, run.id))

    // Update job's lastRunAt and nextRunAt
    const nextRun = nextRunAfter(job.cron, new Date())
    await db
      .update(jobs)
      .set({ lastRunAt: new Date(), nextRunAt: nextRun })
      .where(eq(jobs.id, job.id))

    return NextResponse.json({ ok: true, message: 'Job completed successfully' })
  } catch (error) {
    await db
      .update(jobRuns)
      .set({
        status: 'failed',
        completedAt: new Date(),
        lastError: error instanceof Error ? error.message : String(error),
      })
      .where(eq(jobRuns.id, run.id))

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Job failed' },
      { status: 500 }
    )
  }
}
