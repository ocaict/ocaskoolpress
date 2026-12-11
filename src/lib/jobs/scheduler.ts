/**
 * Job scheduler — Phase 10.
 *
 * Runs jobs that are due (nextRunAt <= now and isActive = true), creates a
 * job_runs row for each execution, executes the job handler based on type,
 * and updates the job's nextRunAt from its cron expression.
 *
 * Called by:
 *   - POST /api/cron/jobs (external cron trigger, e.g. Vercel Cron)
 *   - POST /api/jobs/run?jobId=... (manual trigger from UI)
 */
import { db } from '@/db'
import { jobRuns, jobs } from '@/db/schema'
import { and, desc, eq, gte, lt } from 'drizzle-orm'
import { CompositeNotifier } from '@/lib/notifications'
import { runAbsenceDigest } from './absenceDigest'
import { runFeeReminder } from './feeReminder'
import { runResultsPublished } from './resultsPublished'
import { runWeeklyBursarSummary } from './weeklyBursarSummary'

type JobHandler = (
  schoolId: string,
  jobId: string,
  notifier: CompositeNotifier
) => Promise<void>

const HANDLERS: Record<string, JobHandler> = {
  absence_digest: runAbsenceDigest,
  fee_reminder: runFeeReminder,
  weekly_bursar_summary: runWeeklyBursarSummary,
  results_published: runResultsPublished,
}

/** Very small 5-field cron parser: minute hour day month weekday.
 * Supports star, slash-N, single numbers, comma lists, ranges.
 */
function matchesCron(cron: string, date: Date): boolean {
  const fields = cron.trim().split(/\s+/)
  if (fields.length !== 5) return false

  const [min, hour, day, month, weekday] = fields
  const d = new Date(date)

  return (
    matchesField(min, d.getMinutes(), 0, 59) &&
    matchesField(hour, d.getHours(), 0, 23) &&
    matchesField(day, d.getDate(), 1, 31) &&
    matchesField(month, d.getMonth() + 1, 1, 12) &&
    matchesField(weekday, d.getDay(), 0, 6)
  )
}

function matchesField(field: string, value: number, min: number, max: number): boolean {
  if (field === '*') return true

  // Every N: */N
  const stepMatch = field.match(/^\*/)
  if (field.startsWith('*/')) {
    const step = parseInt(field.slice(2), 10)
    return value % step === 0
  }

  // Comma list: 1,2,3
  if (field.includes(',')) {
    return field.split(',').some((f) => matchesField(f.trim(), value, min, max))
  }

  // Range: 1-5
  if (field.includes('-')) {
    const [start, end] = field.split('-').map((f) => parseInt(f.trim(), 10))
    return value >= start && value <= end
  }

  // Single number
  const n = parseInt(field, 10)
  return !isNaN(n) && value === n
}

/** Add minutes to a date. */
function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000)
}

/** Parse cron and compute next run time after `after`. */
export function nextRunAfter(cron: string, after: Date): Date {
  const fields = cron.trim().split(/\s+/)
  const step = parseInt(fields[0].replace('*/', '') || '1', 10) || 1

  let candidate = new Date(after.getTime())
  candidate.setSeconds(0, 0)

  // Try up to 7 days ahead
  for (let i = 0; i < 7 * 24 * 60; i += step) {
    candidate = new Date(after.getTime() + i * 60 * 1000)
    candidate.setSeconds(0, 0)
    if (matchesCron(cron, candidate)) {
      return candidate
    }
  }

  // Fallback: 24 hours from now
  return new Date(after.getTime() + 24 * 60 * 60 * 1000)
}

/** Run all due jobs across all schools. Returns total jobs run. */
export async function runDueJobs(): Promise<number> {
  const now = new Date()

  const dueJobs = await db
    .select({
      id: jobs.id,
      schoolId: jobs.schoolId,
      name: jobs.name,
      type: jobs.type,
      cron: jobs.cron,
    })
    .from(jobs)
    .where(and(
      eq(jobs.isActive, true),
      lt(jobs.nextRunAt, now)
    ))

  let total = 0

  for (const job of dueJobs) {
    const handler = HANDLERS[job.type]
    if (!handler) {
      console.error(`No handler for job type: ${job.type}`)
      continue
    }

    // Create job run row
    const [run] = await db
      .insert(jobRuns)
      .values({
        jobId: job.id,
        schoolId: job.schoolId,
        status: 'running',
        startedAt: new Date(),
      })
      .returning({ id: jobRuns.id })

    try {
      await handler(job.schoolId, job.id, new CompositeNotifier(job.schoolId))

      await db
        .update(jobRuns)
        .set({ status: 'success', completedAt: new Date() })
        .where(eq(jobRuns.id, run.id))

      // Schedule next run
      const nextRun = nextRunAfter(job.cron, new Date())
      await db
        .update(jobs)
        .set({ lastRunAt: new Date(), nextRunAt: nextRun })
        .where(eq(jobs.id, job.id))

      total++
    } catch (error) {
      const attempts = (await db
        .select({ attempts: jobRuns.attempts })
        .from(jobRuns)
        .where(eq(jobRuns.id, run.id))
        .limit(1))[0]?.attempts ?? 0

      const newAttempts = attempts + 1
      const maxAttempts = 3

      if (newAttempts >= maxAttempts) {
        await db
          .update(jobRuns)
          .set({
            status: 'failed',
            completedAt: new Date(),
            lastError: error instanceof Error ? error.message : String(error),
            attempts: newAttempts,
          })
          .where(eq(jobRuns.id, run.id))
      } else {
        await db
          .update(jobRuns)
          .set({
            attempts: newAttempts,
            lastError: error instanceof Error ? error.message : String(error),
          })
          .where(eq(jobRuns.id, run.id))
      }

      console.error(`Job ${job.name} (${job.id}) failed:`, error)
    }
  }

  return total
}
