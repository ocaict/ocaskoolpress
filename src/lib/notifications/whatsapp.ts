/**
 * WhatsApp provider — Phase 11.
 *
 * Sends template-based messages via the Meta WhatsApp Cloud API. Requires
 * WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID. Resolves the recipient's
 * E.164 phone number from guardian_preferences.phone.
 *
 * Only template messages are sent (no free-form outside the 24-hour
 * customer-service window). If the env vars are missing or the recipient
 * has no phone, the send is recorded as failed with a clear error.
 */
import { db } from '@/db'
import { guardianPreferences, whatsappTemplates } from '@/db/schema'
import { eq } from 'drizzle-orm'

import { NotifierBase, type NotifierSendArgs } from '@/lib/notifier'

const WHATSAPP_API_URL =
  'https://graph.facebook.com/v19.0/{phone_number_id}/messages'

export class WhatsAppProvider extends NotifierBase {
  constructor(schoolId: string) {
    super(schoolId, 'whatsapp')
  }

  protected async doSend(args: NotifierSendArgs): Promise<string | null> {
    const token = process.env.WHATSAPP_TOKEN
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID

    if (!token || !phoneNumberId) {
      throw new Error(
        'WhatsApp is not configured (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID)'
      )
    }

    const phone = await this.recipientPhone(args.recipientId)
    if (!phone) {
      throw new Error(`No WhatsApp phone number for recipient ${args.recipientId}`)
    }

    // Resolve an approved template for this school. Match on the subject
    // hint (e.g. "Absence alert" -> absence_alert), else any approved one.
    const templateName = this.guessTemplateName(args.subject)
    const templates = await db
      .select()
      .from(whatsappTemplates)
      .where(eq(whatsappTemplates.schoolId, this.schoolId))
    const byName =
      templateName &&
      templates.find((t) => t.name === templateName && t.status === 'approved')
    const fallback = templates.find((t) => t.status === 'approved')
    const useTemplate = byName ?? fallback

    if (!useTemplate) {
      throw new Error(`No approved WhatsApp template for school ${this.schoolId}`)
    }

    const url = WHATSAPP_API_URL.replace('{phone_number_id}', phoneNumberId)

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'template',
        template: {
          name: useTemplate.name,
          language: { code: useTemplate.language },
          components: useTemplate.components ?? [],
        },
      }),
    })

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`WhatsApp error ${res.status}: ${text}`)
    }

    const data = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>
    }
    return data.messages?.[0]?.id ?? null
  }

  /** Heuristic template name from the email subject, e.g. "Absence alert" -> absence_alert. */
  private guessTemplateName(subject: string | null): string | null {
    if (!subject) return null
    return subject
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
  }

  /** Resolve the recipient's E.164 phone from guardian_preferences. */
  private async recipientPhone(recipientId: string): Promise<string | null> {
    const [pref] = await db
      .select({ phone: guardianPreferences.phone })
      .from(guardianPreferences)
      .where(eq(guardianPreferences.guardianId, recipientId))
      .limit(1)

    return pref?.phone ?? null
  }
}
