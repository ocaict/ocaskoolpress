import { describe, it, expect } from 'vitest'

// Cron matching is evaluated in local time; pin the zone for deterministic tests.
process.env.TZ = 'UTC'

import { nextRunAfter } from './scheduler'
import { FakeNotifier } from '@/lib/notifier'

describe('Phase 10 — FakeNotifier (offline test double)', () => {
  it('records every would-be delivery', async () => {
    const notifier = new FakeNotifier()

    await notifier.send({
      schoolId: 's1',
      jobRunId: 'run1',
      recipientType: 'parent',
      recipientId: 'p1',
      channel: 'email',
      subject: 'Absence alert',
      body: 'Your child was absent.',
    })
    await notifier.send({
      schoolId: 's1',
      jobRunId: 'run1',
      recipientType: 'parent',
      recipientId: 'p2',
      channel: 'email',
      subject: 'Absence alert',
      body: 'Your child was absent.',
    })

    expect(notifier.deliveries.length).toBe(2)
    expect(notifier.countFor('p1')).toBe(1)
    expect(notifier.countFor('p2')).toBe(1)
    expect(notifier.countFor('nobody')).toBe(0)

    const last = notifier.lastFor('p1')
    expect(last?.recipientId).toBe('p1')
    expect(last?.body).toBe('Your child was absent.')

    notifier.clear()
    expect(notifier.deliveries.length).toBe(0)
  })
})

describe('Phase 10 — cron schedule parser', () => {
  it('computes the next run after a given time for a daily cron', () => {
    const after = new Date(Date.UTC(2026, 0, 1, 7, 0, 0)) // 07:00 UTC
    const next = nextRunAfter('0 8 * * *', after)
    expect(next.getUTCHours()).toBe(8)
    expect(next.getUTCMinutes()).toBe(0)
  })

  it('computes the next run after a weekly monday cron', () => {
    const after = new Date(Date.UTC(2026, 0, 2, 8, 0, 0)) // Friday 2026-01-02
    const next = nextRunAfter('0 9 * * 1', after)
    expect(next.getUTCDay()).toBe(1) // Monday
    expect(next.getUTCHours()).toBe(9)
  })

  it('supports step values', () => {
    const after = new Date(Date.UTC(2026, 0, 1, 0, 0, 0))
    const next = nextRunAfter('*/15 * * * *', after)
    expect(next.getUTCMinutes() % 15).toBe(0)
  })
})

describe('Phase 10 — dead-letter definition', () => {
  it('identifies a run as dead-lettered when failed and retries exhausted', () => {
    const isDeadLetter = (status: string, attempts: number, maxAttempts: number) =>
      status === 'failed' && attempts >= maxAttempts

    expect(isDeadLetter('failed', 3, 3)).toBe(true)
    expect(isDeadLetter('failed', 1, 3)).toBe(false)
    expect(isDeadLetter('success', 3, 3)).toBe(false)
    expect(isDeadLetter('failed', 0, 3)).toBe(false)
  })
})
