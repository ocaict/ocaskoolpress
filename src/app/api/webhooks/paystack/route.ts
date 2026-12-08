import { NextResponse } from 'next/server'

import { db } from '@/db'
import { payments, webhookEvents, unmatchedPayments } from '@/db/schema'
import { eq, and } from 'drizzle-orm'
import { getPaymentProvider } from '@/lib/payments'

export async function POST(request: Request) {
  const rawBody = await request.text()
  const signature = request.headers.get('x-paystack-signature') ?? ''

  const provider = getPaymentProvider()

  // Verify signature
  if (!provider.verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let event: { event: string; data: Record<string, unknown> }
  try {
    event = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  // Store webhook event
  const [webhookEvent] = await db
    .insert(webhookEvents)
    .values({
      provider: 'paystack',
      eventType: event.event,
      payload: event as unknown as Record<string, unknown>,
      processed: false,
    })
    .returning({ id: webhookEvents.id })

  try {
    await handleEvent(event)

    // Mark as processed
    await db
      .update(webhookEvents)
      .set({ processed: true, processedAt: new Date() })
      .where(eq(webhookEvents.id, webhookEvent.id))
  } catch (error) {
    console.error('Webhook processing error:', error)
    // Don't return error to Paystack — we'll retry
  }

  return NextResponse.json({ received: true })
}

async function handleEvent(event: { event: string; data: Record<string, unknown> }) {
  switch (event.event) {
    case 'charge.success': {
      const data = event.data
      const reference = data.reference as string
      const amount = data.amount as number
      const metadata = data.metadata as Record<string, unknown> | undefined

      // Find payment by provider_ref (idempotent)
      const [payment] = await db
        .select()
        .from(payments)
        .where(eq(payments.providerRef, reference))
        .limit(1)

      if (payment) {
        // Update payment status
        await db
          .update(payments)
          .set({
            status: 'success',
            paidAmount: amount,
            paymentDate: new Date(),
            providerPayload: data,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id))
      } else {
        // Unmatched payment — store for manual allocation
        await db.insert(unmatchedPayments).values({
          schoolId: (metadata?.schoolId as string) ?? '',
          provider: 'paystack',
          providerRef: reference,
          amount,
          payload: data,
        })
      }
      break
    }

    case 'transfer.success': {
      // Handle transfer success (for subaccount settlements)
      console.log('Transfer success:', event.data)
      break
    }

    case 'refund.processed': {
      // Handle refund
      const data = event.data
      const reference = data.reference as string

      const [payment] = await db
        .select()
        .from(payments)
        .where(eq(payments.providerRef, reference))
        .limit(1)

      if (payment) {
        await db
          .update(payments)
          .set({
            status: 'reversed',
            providerPayload: data,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id))
      }
      break
    }

    default:
      console.log('Unhandled webhook event:', event.event)
  }
}