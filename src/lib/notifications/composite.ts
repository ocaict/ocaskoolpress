/**
 * CompositeNotifier — Phase 11.
 *
 * Resolves the channel(s) to use for a recipient based on their
 * guardian_preferences (email | whatsapp | both | off + WhatsApp opt-in),
 * then delegates to the WhatsApp and/or Resend provider with this fallback
 * rule:
 *
 *   WhatsApp fails -> email -> in-app notice (the delivery row itself).
 *
 * Exactly one message per recipient per job run is guaranteed by the
 * Phase 10 job handlers (dedup by recipientId), so the composite never
 * sends twice for the same recipient in one run.
 */
import { db } from '@/db'
import { guardianPreferences } from '@/db/schema'
import { eq } from 'drizzle-orm'

import { Notifier, type NotifierSendArgs } from '@/lib/notifier'
import { ResendProvider } from './resend'
import { WhatsAppProvider } from './whatsapp'

/**
 * Pure channel-resolution rules. Exported for unit testing without a DB.
 */
export type GuardianPreference = {
  channel: string
  whatsappOptIn: boolean | null
  phone: string | null
} | null

/** True when the guardian should receive WhatsApp for this alert. */
export function wantsWhatsAppChannel(pref: GuardianPreference): boolean {
  if (!pref) return false
  return (
    (pref.channel === 'whatsapp' || pref.channel === 'both') &&
    pref.whatsappOptIn === true &&
    !!pref.phone
  )
}

/** True when the guardian should receive email for this alert. */
export function wantsEmailChannel(pref: GuardianPreference): boolean {
  if (!pref) return false
  return pref.channel === 'email' || pref.channel === 'both'
}

/** The ordered channel list to try for a guardian: WhatsApp first, then email. */
export function resolveChannels(pref: GuardianPreference): ('whatsapp' | 'email')[] {
  const channels: ('whatsapp' | 'email')[] = []
  if (wantsWhatsAppChannel(pref)) channels.push('whatsapp')
  if (wantsEmailChannel(pref)) channels.push('email')
  return channels
}

export class CompositeNotifier implements Notifier {
  private resend: ResendProvider
  private whatsapp: WhatsAppProvider

  constructor(private readonly schoolId: string) {
    this.resend = new ResendProvider(schoolId)
    this.whatsapp = new WhatsAppProvider(schoolId)
  }

  async send(args: NotifierSendArgs): Promise<void> {
    const preference = await this.loadPreference(args.recipientId)

    // Off: nothing to send (in-app notice is the delivery row itself).
    if (preference?.channel === 'off') return

    const channels = resolveChannels(preference)

    // WhatsApp first, then email fallback.
    if (channels.includes('whatsapp')) {
      try {
        await this.whatsapp.send({ ...args, channel: 'whatsapp' })
        return // WhatsApp succeeded; do not also email
      } catch {
        // WhatsApp provider already recorded the failed attempt; fall
        // through to email so the parent still gets the notice.
      }
    }

    if (channels.includes('email')) {
      await this.resend.send({ ...args, channel: 'email' })
      return
    }

    // WhatsApp wanted but not opted-in / no phone, and no email: nothing sent.
    // The delivery row is created by whichever provider runs; if neither runs
    // there is no row — the job log shows the run executed.
  }

  /** Load the guardian's channel preference + phone. */
  private async loadPreference(guardianId: string) {
    const [pref] = await db
      .select({
        channel: guardianPreferences.channel,
        whatsappOptIn: guardianPreferences.whatsappOptIn,
        phone: guardianPreferences.phone,
      })
      .from(guardianPreferences)
      .where(eq(guardianPreferences.guardianId, guardianId))
      .limit(1)

    return pref ?? null
  }
}

export { ResendProvider, WhatsAppProvider }
