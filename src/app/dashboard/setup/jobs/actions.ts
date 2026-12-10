'use server'

import { db } from '@/db'
import { jobRuns, jobs } from '@/db/schema'
import { and, desc, eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'
import { runDueJobs } from '@/lib/jobs/scheduler'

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
