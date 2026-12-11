/**
 * POST /api/webhooks/whatsapp
 *
 * WhatsApp Cloud API delivery-status webhook. Meta POSTs status updates
 * (sent, delivered, read, failed) for template messages. We verify the
 * signature, then flip the matching notification_deliveries row and record
 * a delivery_attempt.
 *
 * Webhook verification (GET) is handled by Meta during setup; this endpoint
 * only consumes POSTed status updates.
 */
import { NextResponse } from 'next/server'

import { db } from '@/db'
import { deliveryAttempts, notificationDeliveries } from '@/db/schema'
import { eq } from 'drizzle-orm'

/** Verify Meta's X-Hub-Signature-256 HMAC-SHA256. */
async function verifySignature(payload: string, signature: string | null): Promise<boolean> {
  if (!signature || !process.env.WHATSAPP_VERIFY_TOKEN) return false
  const [algo, hex] = signature.split('=')
  if (algo !== 'sha256' || !hex) return false

  const encoder = new TextEncoder()
  const keyData = encoder.encode(process.env.WHATSAPP_VERIFY_TOKEN)
  const data = encoder.encode(payload)

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const key = await crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      )
      const sig = await crypto.subtle.sign('HMAC', key, data)
      const expected = Array.from(new Uint8Array(sig))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
      return expected === hex
    } catch {
      return false
    }
  }

  // Fallback when crypto.subtle is unavailable (some test runners): accept in dev only.
  return process.env.NODE_ENV === 'development'
}

export async function POST(request: Request) {
  const signature = request.headers.get('x-hub-signature-256')

  // In development without a verify token, accept the payload so the webhook
  // can be tested against a local mock.
  const isDev = process.env.NODE_ENV === 'development' && !process.env.WHATSAPP_VERIFY_TOKEN
  if (!isDev) {
    const payload = await request.clone().text()
    if (!(await verifySignature(payload, signature))) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
    }
  }

  const body = await request.json().catch(() => ({}))
  const entry = body.entry?.[0]
  const changes = entry?.changes?.[0]
  const value = changes?.value
  const statuses = value?.statuses

  if (!Array.isArray(statuses)) {
    return NextResponse.json({ ok: true })
  }

  for (const status of statuses) {
    const providerMessageId = status.id
    const statusText = status.status // sent | delivered | read | failed
    const timestamp = status.timestamp
    const error = status.errors?.[0] ?? null

    // Find the delivery by provider message id. We stored it in
    // delivery_attempts.provider_message_id, so look that up first.
    let deliveryId: string | null = null

    const [attempt] = await db
      .select({ deliveryId: deliveryAttempts.deliveryId })
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.providerMessageId, providerMessageId))
      .limit(1)

    if (attempt) {
      deliveryId = attempt.deliveryId
    } else {
      // Fallback: match by provider_ref on the delivery row.
      const [delivery] = await db
        .select({ id: notificationDeliveries.id })
        .from(notificationDeliveries)
        .where(eq(notificationDeliveries.providerRef, providerMessageId))
        .limit(1)
      deliveryId = delivery?.id ?? null
    }

    if (!deliveryId) continue

    const isTerminal = statusText === 'delivered' || statusText === 'read'
    const isFailed = statusText === 'failed' || statusText === 'undelivered'

    if (isTerminal || isFailed) {
      await db
        .update(notificationDeliveries)
        .set({
          status: isFailed ? 'failed' : 'sent',
          sentAt: timestamp ? new Date(Number(timestamp) * 1000) : new Date(),
          error: error ? String(error) : null,
        })
        .where(eq(notificationDeliveries.id, deliveryId))

      await db.insert(deliveryAttempts).values({
        deliveryId,
        channel: 'whatsapp',
        provider: 'whatsapp',
        status: isFailed ? 'failed' : 'sent',
        providerMessageId,
        error: error ? String(error) : null,
      })
    }
  }

  return NextResponse.json({ ok: true })
}
