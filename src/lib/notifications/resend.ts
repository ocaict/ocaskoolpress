/**
 * Resend email provider — Phase 11.
 *
 * Sends transactional email via Resend. Requires RESEND_API_KEY,
 * RESEND_FROM_EMAIL and RESEND_FROM_NAME. Falls back gracefully: if the
 * env vars are missing the send is recorded as failed with a clear error
 * so jobs never crash the scheduler.
 */
import { db } from '@/db'
import { users } from '@/db/schema'
import { eq } from 'drizzle-orm'

import { NotifierBase, type NotifierSendArgs } from '@/lib/notifier'

const RESEND_API_URL = 'https://api.resend.com/emails'

export class ResendProvider extends NotifierBase {
  constructor(schoolId: string) {
    super(schoolId, 'resend')
  }

  protected async doSend(args: NotifierSendArgs): Promise<string | null> {
    const apiKey = process.env.RESEND_API_KEY
    const fromEmail = process.env.RESEND_FROM_EMAIL
    const fromName = process.env.RESEND_FROM_NAME

    if (!apiKey || !fromEmail) {
      throw new Error('Resend is not configured (RESEND_API_KEY / RESEND_FROM_EMAIL)')
    }

    const recipient = await this.recipientEmail(args.recipientId)
    if (!recipient) {
      throw new Error(`No email address for recipient ${args.recipientId}`)
    }

    const subject = args.subject ?? '(no subject)'
    const body = args.body ?? ''

    const res = await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
        to: [recipient],
        subject,
        html: `<p>${body.replace(/\n/g, '<br>')}</p>`,
        text: body,
      }),
    })

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`Resend error ${res.status}: ${text}`)
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string }
    return data.id ?? null
  }

  /** Resolve the recipient's email from the users table. */
  private async recipientEmail(recipientId: string): Promise<string | null> {
    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, recipientId))
      .limit(1)

    return user?.email ?? null
  }
}
