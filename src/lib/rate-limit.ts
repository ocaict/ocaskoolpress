/**
 * Rate limiting, backed by the application database.
 *
 * The counter is a single row per key, bumped with one atomic `INSERT … ON
 * CONFLICT … RETURNING`. That is what makes it correct across instances: two
 * servers racing on the same key cannot both read a stale count, because the
 * increment and the read are the same statement. It also survives restarts and
 * deploys, which the previous in-memory map did not.
 *
 * Costs one write per limited action. That is acceptable for signup and slug
 * checks; do not reach for this on every page view.
 *
 * The window resets in the database against `now()`, so clocks on separate
 * instances cannot disagree about when a window ends.
 */
import { sql } from 'drizzle-orm'

import { db, ensureMigrations } from '@/db'

export type LimitResult = {
  ok: boolean
  remaining: number
  /** How long until the window resets, for `Retry-After` and the message. */
  retryAfterMs: number
}

/** How often expired rows are swept, as 1 in N calls. */
const SWEEP_ONE_IN = 50

let callsSinceSweep = 0

type Row = { count: number | string; reset_at: string | Date }

function toResult(count: number, resetAt: number, limit: number, windowMs: number): LimitResult {
  const ok = count <= limit
  return {
    ok,
    remaining: Math.max(0, limit - count),
    // Clamp: a request that lands a hair before the reset can compute zero or
    // slightly negative, and callers must never print "-1 minutes".
    retryAfterMs: ok ? 0 : Math.max(1000, resetAt - Date.now() || windowMs),
  }
}

export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<LimitResult> {
  await ensureMigrations()

  try {
    const result = await db.execute(sql`
      insert into rate_limits (key, count, reset_at)
      values (${key}, 1, now() + ${windowMs}::int * interval '1 millisecond')
      on conflict (key) do update set
        count = case
          when rate_limits.reset_at <= now() then 1
          else rate_limits.count + 1
        end,
        reset_at = case
          when rate_limits.reset_at <= now() then excluded.reset_at
          else rate_limits.reset_at
        end
      returning count, reset_at
    `)

    const rows = (result as unknown as { rows?: Row[] }).rows ?? (result as unknown as Row[])
    const row = rows[0]
    if (!row) throw new Error('rate limit statement returned no row')

    const count = typeof row.count === 'string' ? Number(row.count) : row.count
    const resetAt = new Date(row.reset_at).getTime()

    callsSinceSweep += 1
    if (callsSinceSweep >= SWEEP_ONE_IN) {
      callsSinceSweep = 0
      // Fire and forget: expired counters are garbage, not correctness.
      void db
        .execute(sql`delete from rate_limits where reset_at < now()`)
        .catch((error: unknown) => console.error('[rate-limit] sweep failed', error))
    }

    return toResult(count, resetAt, limit, windowMs)
  } catch (error) {
    // Fail open. If the database is unreachable the action this is protecting
    // is about to fail anyway, and refusing every signup would turn a database
    // blip into an outage. The miss is logged loudly rather than hidden.
    console.error('[rate-limit] could not record attempt for', key, error)
    return { ok: true, remaining: limit, retryAfterMs: 0 }
  }
}

/**
 * The caller's address, as best we can tell.
 *
 * Behind Cloudflare this is `cf-connecting-ip` and it is trustworthy; on
 * another host `x-forwarded-for` is only trustworthy if a proxy sets it. A
 * spoofable value means a spoofable limit, so this must be paired with edge
 * rate limiting rather than relied on alone.
 */
export function clientKey(requestHeaders: Headers): string {
  const direct = requestHeaders.get('cf-connecting-ip')
  if (direct) return direct.trim()

  const realIp = requestHeaders.get('x-real-ip')
  if (realIp) return realIp.trim()

  const forwarded = requestHeaders.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }

  return 'unknown'
}

export function describeWait(ms: number): string {
  const minutes = Math.ceil(ms / 60_000)
  return minutes <= 1 ? 'a minute' : `${minutes} minutes`
}
