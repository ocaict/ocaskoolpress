import { describe, it, expect } from 'vitest'

import {
  wantsWhatsAppChannel,
  wantsEmailChannel,
  resolveChannels,
} from './composite'
import { NotifierBase, type NotifierSendArgs } from '@/lib/notifier'

describe('Phase 11 — channel preference resolution', () => {
  const pref = (overrides: Partial<{
    channel: string
    whatsappOptIn: boolean | null
    phone: string | null
  }> = {}) =>
    ({
      channel: 'email',
      whatsappOptIn: false,
      phone: null,
      ...overrides,
    } as const)

  it('email-only guardian gets email, no whatsapp', () => {
    expect(resolveChannels(pref({ channel: 'email' }))).toEqual(['email'])
  })

  it('whatsapp-only + opted-in + phone gets whatsapp, no email', () => {
    expect(
      resolveChannels(pref({ channel: 'whatsapp', whatsappOptIn: true, phone: '+2348031234567' }))
    ).toEqual(['whatsapp'])
  })

  it('both gets whatsapp first, then email', () => {
    expect(
      resolveChannels(pref({ channel: 'both', whatsappOptIn: true, phone: '+2348031234567' }))
    ).toEqual(['whatsapp', 'email'])
  })

  it('off gets nothing', () => {
    expect(resolveChannels(pref({ channel: 'off' }))).toEqual([])
  })

  it('whatsapp without opt-in gets nothing (whatsapp-only preference)', () => {
    expect(
      resolveChannels(pref({ channel: 'whatsapp', whatsappOptIn: false, phone: '+2348031234567' }))
    ).toEqual([])
  })

  it('whatsapp with opt-in but no phone gets nothing (whatsapp-only preference)', () => {
    expect(
      resolveChannels(pref({ channel: 'whatsapp', whatsappOptIn: true, phone: null }))
    ).toEqual([])
  })

  it('no preference (null) gets nothing', () => {
    expect(resolveChannels(null as any)).toEqual([])
  })

  it('wantsWhatsAppChannel requires opt-in and phone', () => {
    expect(wantsWhatsAppChannel(pref({ channel: 'whatsapp', whatsappOptIn: true, phone: '+2348031234567' }))).toBe(true)
    expect(wantsWhatsAppChannel(pref({ channel: 'whatsapp', whatsappOptIn: false, phone: '+2348031234567' }))).toBe(false)
    expect(wantsWhatsAppChannel(pref({ channel: 'whatsapp', whatsappOptIn: true, phone: null }))).toBe(false)
  })

  it('wantsEmailChannel true for email and both', () => {
    expect(wantsEmailChannel(pref({ channel: 'email' }))).toBe(true)
    expect(wantsEmailChannel(pref({ channel: 'both' }))).toBe(true)
    expect(wantsEmailChannel(pref({ channel: 'whatsapp' }))).toBe(false)
    expect(wantsEmailChannel(pref({ channel: 'off' }))).toBe(false)
  })
})

/** Concrete NotifierBase subclass for testing quiet-hours logic. */
class TestNotifier extends NotifierBase {
  constructor() {
    super('school-test', 'resend')
  }
  protected async doSend(_args: NotifierSendArgs): Promise<string | null> {
    return 'msg-123'
  }
  setConfig(start: number | null, end: number | null, cap: number | null) {
    this.quietHoursStart = start
    this.quietHoursEnd = end
    this.dailySendCap = cap
    this.configLoaded = true
  }
}

describe('Phase 11 — notifier quiet hours & daily cap', () => {
  it('no quiet hours configured -> never blocked', () => {
    const n = new TestNotifier()
    n.setConfig(null, null, null)
    expect(n.isInQuietHours(new Date(Date.UTC(2026, 0, 1, 3, 0, 0)))).toBe(false)
    expect(n.isInQuietHours(new Date(Date.UTC(2026, 0, 1, 15, 0, 0)))).toBe(false)
  })

  it('quiet hours 22-06 blocks overnight sends', () => {
    const n = new TestNotifier()
    n.setConfig(22, 6, null)
    expect(n.isInQuietHours(new Date(Date.UTC(2026, 0, 1, 23, 0, 0)))).toBe(true)
    expect(n.isInQuietHours(new Date(Date.UTC(2026, 0, 1, 3, 0, 0)))).toBe(true)
    expect(n.isInQuietHours(new Date(Date.UTC(2026, 0, 1, 6, 0, 0)))).toBe(false)
    expect(n.isInQuietHours(new Date(Date.UTC(2026, 0, 1, 21, 0, 0)))).toBe(false)
  })

  it('daily cap disabled when null or zero', () => {
    const n = new TestNotifier()
    n.setConfig(null, null, null)
    expect(n.dailySendCap).toBeNull()
    n.setConfig(null, null, 0)
    expect(n.dailySendCap).toBe(0)
  })
})


