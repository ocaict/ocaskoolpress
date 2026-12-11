/**
 * Notifier abstraction — Phase 10/11.
 *
 * Every notification channel (email in Phase 10, WhatsApp in Phase 11) goes
 * through this interface so the job runners never touch a provider directly.
 *
 * Implementations:
 *   - NotifierBase: enforces per-school quiet hours + daily send cap, writes
 *     the notification_deliveries row (pending -> sent/failed), records
 *     delivery_attempts and message_credits. Subclasses implement doSend().
 *   - ResendProvider: sends email via Resend (Phase 11).
 *   - WhatsAppProvider: sends WhatsApp via Meta Cloud API (Phase 11).
 *   - CompositeNotifier: resolves the channel per guardian preference and
 *     delegates to the right provider with WhatsApp -> email fallback.
 *   - FakeNotifier: records would-be deliveries in memory (tests, offline).
 */
import { db } from '@/db'
import { schools, notificationDeliveries, deliveryAttempts, messageCredits } from '@/db/schema'
import { and, eq, gte, lte } from 'drizzle-orm'

export type NotifierSendArgs = {
  schoolId: string
  jobRunId: string | null
  recipientType: 'parent' | 'admin' | 'teacher' | 'bursar' | string
  recipientId: string
  channel: 'email' | 'whatsapp' | 'in_app' | string
  subject: string | null
  body: string
}

export interface Notifier {
  send(args: NotifierSendArgs): Promise<void>
}

/**
 * Base class for real providers. Handles quiet hours, daily send cap,
 * delivery-row lifecycle, attempt logging and credit metering.
 */
export abstract class NotifierBase implements Notifier {
  protected readonly schoolId: string
  protected readonly provider: string

  public quietHoursStart: number | null = null
  public quietHoursEnd: number | null = null
  public dailySendCap: number | null = null
  protected configLoaded = false
  protected constructor(schoolId: string, provider: string) {
    this.schoolId = schoolId
    this.provider = provider
  }

  /** Lazily load the school's quiet-hours and daily-cap config once. */
  protected async loadConfig(): Promise<void> {
    if (this.configLoaded) return
    this.configLoaded = true

    const [school] = await db
      .select({
        quietHoursStart: schools.quietHoursStart,
        quietHoursEnd: schools.quietHoursEnd,
        dailySendCap: schools.dailySendCap,
      })
      .from(schools)
      .where(eq(schools.id, this.schoolId))
      .limit(1)

    if (!school) return
    this.quietHoursStart = school.quietHoursStart ?? null
    this.quietHoursEnd = school.quietHoursEnd ?? null
    this.dailySendCap = school.dailySendCap ?? null
  }

  /** True if now falls inside the school's quiet-hours window (UTC hours). */
  public isInQuietHours(now: Date): boolean {
    if (this.quietHoursStart === null || this.quietHoursEnd === null) return false
    const hour = now.getUTCHours()
    if (this.quietHoursStart < this.quietHoursEnd) {
      return hour >= this.quietHoursStart && hour < this.quietHoursEnd
    }
    // Spans midnight: e.g. 22 -> 6 means quiet from 22:00 through 05:59.
    return hour >= this.quietHoursStart || hour < this.quietHoursEnd
  }

  /** True if the school has already sent dailySendCap messages today. */
  public async isOverDailyCap(now: Date): Promise<boolean> {
    if (this.dailySendCap === null || this.dailySendCap <= 0) return false

    const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000)

    const rows = await db
      .select({ id: notificationDeliveries.id })
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.schoolId, this.schoolId),
          eq(notificationDeliveries.status, 'sent'),
          gte(notificationDeliveries.createdAt, startOfDay),
          lte(notificationDeliveries.createdAt, endOfDay)
        )
      )

    return rows.length >= this.dailySendCap
  }

  /** Insert a pending delivery row. */
  protected async createDelivery(args: NotifierSendArgs) {
    const [delivery] = await db
      .insert(notificationDeliveries)
      .values({
        schoolId: args.schoolId,
        jobRunId: args.jobRunId,
        recipientType: args.recipientType,
        recipientId: args.recipientId,
        channel: args.channel,
        subject: args.subject,
        body: args.body,
        status: 'pending',
      })
      .returning({ id: notificationDeliveries.id })
    return delivery
  }

  /** Mark a delivery sent/failed and stamp sentAt. Optionally store the provider ref. */
  protected async markDelivery(
    deliveryId: string,
    status: 'sent' | 'failed',
    error?: string,
    providerRef?: string | null
  ) {
    await db
      .update(notificationDeliveries)
      .set({
        status,
        sentAt: new Date(),
        error: error ?? null,
        providerRef: providerRef ?? null,
      })
      .where(eq(notificationDeliveries.id, deliveryId))
  }

  /** Log a provider attempt. */
  protected async recordAttempt({
    deliveryId,
    channel,
    status,
    providerMessageId,
    error,
  }: {
    deliveryId: string
    channel: string
    status: 'sent' | 'failed'
    providerMessageId?: string | null
    error?: string
  }) {
    await db.insert(deliveryAttempts).values({
      deliveryId,
      channel,
      provider: this.provider,
      status,
      providerMessageId: providerMessageId ?? null,
      error: error ?? null,
    })
  }

  /** Increment this school's message-credit counter for the channel/month. */
  protected async incrementCredits(channel: string) {
    const now = new Date()
    const month = now.toISOString().slice(0, 7) // 'YYYY-MM'
    const [existing] = await db
      .select()
      .from(messageCredits)
      .where(
        and(
          eq(messageCredits.schoolId, this.schoolId),
          eq(messageCredits.month, month),
          eq(messageCredits.channel, channel)
        )
      )
      .limit(1)

    if (existing) {
      await db
        .update(messageCredits)
        .set({ sentCount: existing.sentCount + 1 })
        .where(eq(messageCredits.id, existing.id))
    } else {
      await db.insert(messageCredits).values({
        schoolId: this.schoolId,
        month,
        channel,
        sentCount: 1,
      })
    }
  }

  /** Provider-specific delivery. Returns the provider message id on success. */
  protected abstract doSend(args: NotifierSendArgs): Promise<string | null>

  async send(args: NotifierSendArgs): Promise<void> {
    const now = new Date()
    await this.loadConfig()

    if (this.isInQuietHours(now)) return
    if (await this.isOverDailyCap(now)) return

    const delivery = await this.createDelivery(args)

    try {
      const providerMessageId = await this.doSend(args)

      await this.markDelivery(delivery.id, 'sent', undefined, providerMessageId)
      await this.recordAttempt({
        deliveryId: delivery.id,
        channel: args.channel,
        status: 'sent',
        providerMessageId,
      })
      await this.incrementCredits(args.channel)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      await this.markDelivery(delivery.id, 'failed', message)
      await this.recordAttempt({
        deliveryId: delivery.id,
        channel: args.channel,
        status: 'failed',
        error: message,
      })
    }
  }
}

/**
 * In-memory fake for tests. Captures every would-be delivery so a test can
 * assert exactly-one semantics, no duplicates, and channel/recipient targeting.
 * Nothing is written to the database and nothing is actually sent.
 */
export class FakeNotifier implements Notifier {
  deliveries: NotifierSendArgs[] = []

  async send(args: NotifierSendArgs): Promise<void> {
    this.deliveries.push(args)
  }

  countFor(recipientId: string): number {
    return this.deliveries.filter((d) => d.recipientId === recipientId).length
  }

  lastFor(recipientId: string): NotifierSendArgs | undefined {
    return this.deliveries
      .slice()
      .reverse()
      .find((d) => d.recipientId === recipientId)
  }

  clear(): void {
    this.deliveries = []
  }
}
