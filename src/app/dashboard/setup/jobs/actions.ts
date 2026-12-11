'use server'

import { db } from '@/db'
import { jobRuns, jobs } from '@/db/schema'
import { and, desc, eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'
import { runDueJobs, nextRunAfter } from '@/lib/jobs/scheduler'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const succeeded = (previous: SetupState): SetupState => ({
  errors: {},
  ok: true,
  done: previous.done + 1,
})

const failed = (previous: SetupState, errors: Record<string, string>, message?: string): SetupState => ({
  errors,
  message,
  done: previous.done,
})

export type JobRow = {
  id: string
  name: string
  type: string
  cron: string
  isActive: boolean
  lastRunAt: Date | null
  nextRunAt: Date | null
  createdAt: Date
}

export type JobRunRow = {
  id: string
  status: string
  attempts: number
  maxAttempts: number
  lastError: string | null
  startedAt: Date | null
  completedAt: Date | null
  createdAt: Date
}

const JOB_TYPES: { value: string; label: string; defaultCron: string }[] = [
  { value: 'absence_digest', label: 'Daily absence digest', defaultCron: '0 8 * * *' },
  { value: 'fee_reminder', label: 'Fee due-date reminders', defaultCron: '0 9 * * *' },
  { value: 'weekly_bursar_summary', label: 'Weekly bursar summary', defaultCron: '0 9 * * 1' },
  { value: 'results_published', label: 'Results published notice', defaultCron: '0 17 * * *' },
]

/** List all jobs for a school. */
export async function listJobs(tenant: Tenant): Promise<JobRow[]> {
  const rows = await db
    .select({
      id: jobs.id,
      name: jobs.name,
      type: jobs.type,
      cron: jobs.cron,
      isActive: jobs.isActive,
      lastRunAt: jobs.lastRunAt,
      nextRunAt: jobs.nextRunAt,
      createdAt: jobs.createdAt,
    })
    .from(jobs)
    .where(eq(jobs.schoolId, tenant.id))
    .orderBy(desc(jobs.createdAt))

  return rows
}

/** List dead-letter (failed, retries exhausted) job runs for this school. */
export async function getDeadLetters(tenant: Tenant) {
  return db
    .select({
      id: jobRuns.id,
      jobId: jobRuns.jobId,
      jobName: jobs.name,
      jobType: jobs.type,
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
    .where(
      and(
        eq(jobRuns.schoolId, tenant.id),
        eq(jobRuns.status, 'failed')
      )
    )
    .orderBy(desc(jobRuns.createdAt))
    .limit(50)
}

/** Create a new scheduled job for this school. */
export async function createJobAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const name = read(formData, 'name').trim()
  const type = read(formData, 'type').trim()
  const cron = read(formData, 'cron').trim()

  if (!name) {
    return failed(previous, { name: 'Job name is required.' })
  }
  if (!type) {
    return failed(previous, { type: 'Job type is required.' })
  }
  if (!cron) {
    return failed(previous, { cron: 'Cron schedule is required.' })
  }

  const known = JOB_TYPES.find((t) => t.value === type)
  if (!known) {
    return failed(previous, { type: 'Unknown job type.' })
  }

  let resolvedCron = cron
  let nextRunAt: Date | null = null
  try {
    nextRunAt = nextRunAfter(cron, new Date())
  } catch {
    // fall back to the raw cron; next run will be computed on first execution
  }

  await db
    .insert(jobs)
    .values({
      schoolId: tenant.id,
      name,
      type,
      cron: resolvedCron,
      isActive: true,
      nextRunAt,
    })

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    message: `Job "${name}" created.`,
  }
}

/** Toggle a job's active state. */
export async function toggleJobAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const jobId = read(formData, 'jobId')
  const isActive = read(formData, 'isActive') === 'true'

  if (!jobId) {
    return failed(previous, { jobId: 'Job ID is required.' })
  }

  await db
    .update(jobs)
    .set({ isActive })
    .where(and(eq(jobs.id, jobId), eq(jobs.schoolId, tenant.id)))

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    message: `Job ${isActive ? 'enabled' : 'disabled'}.`,
  }
}

/** Manually trigger a job run. */
export async function runJobNowAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const jobId = read(formData, 'jobId')

  if (!jobId) {
    return failed(previous, { jobId: 'Job ID is required.' })
  }

  // Verify the job exists and belongs to this school
  const [job] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.id, jobId), eq(jobs.schoolId, tenant.id)))
    .limit(1)

  if (!job) {
    return failed(previous, { jobId: 'Job not found.' })
  }

  // Call the API to run the job
  const res = await fetch(
    `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/api/jobs/run?jobId=${jobId}`,
    {
      method: 'POST',
    }
  )

  if (!res.ok) {
    const data = await res.json()
    return failed(previous, {}, data.error || 'Failed to run job.')
  }

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    message: 'Job started successfully.',
  }
}

/** Get job run history for a specific job. */
export async function getJobRunHistory(jobId: string): Promise<JobRunRow[]> {
  const rows = await db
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

  return rows
}

/** Run all due jobs across all schools. Admin-only. */
export async function runAllDueJobsAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  try {
    const count = await runDueJobs()
    return {
      errors: {},
      ok: true,
      done: previous.done + 1,
      message: count > 0 ? `Ran ${count} job(s).` : 'No due jobs.',
    }
  } catch (error) {
    return failed(previous, {}, 'Failed to run jobs.')
  }
}

export { JOB_TYPES }
