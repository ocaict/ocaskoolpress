/**
 * Paystack payment provider — Phase 8.
 *
 * Uses the Paystack REST API. Requires PAYSTACK_SECRET_KEY env var.
 */
import crypto from 'node:crypto'

import type {
  PaymentProvider,
  InitializePaymentParams,
  InitializePaymentResult,
  VerifyPaymentResult,
  CreateSubaccountParams,
  CreateSubaccountResult,
} from './provider'

const PAYSTACK_BASE_URL = 'https://api.paystack.co'

export class PaystackPaymentProvider implements PaymentProvider {
  readonly name = 'paystack'

  private secretKey: string

  constructor(secretKey: string) {
    this.secretKey = secretKey
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const res = await fetch(`${PAYSTACK_BASE_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    })

    if (!res.ok) {
      const body = await res.text()
      throw new Error(`Paystack API error ${res.status}: ${body}`)
    }

    return res.json() as Promise<T>
  }

  async initializePayment(params: InitializePaymentParams): Promise<InitializePaymentResult> {
    try {
      const body: Record<string, unknown> = {
        amount: params.amount,
        email: params.email,
        reference: params.reference,
        callback_url: params.callbackUrl,
        metadata: params.metadata ?? {},
      }

      if (params.subaccountCode) {
        body.subaccount = params.subaccountCode
        body.bearer = 'subaccount'
        if (params.platformCharge) {
          body.transaction_charge = params.platformCharge
        }
      }

      const res = await this.request<{
        status: boolean
        message: string
        data: { authorization_url: string; access_code: string; reference: string }
      }>('/transaction/initialize', {
        method: 'POST',
        body: JSON.stringify(body),
      })

      if (!res.status) {
        return { ok: false, error: res.message }
      }

      return {
        ok: true,
        authorizationUrl: res.data.authorization_url,
        accessCode: res.data.access_code,
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  async verifyPayment(reference: string): Promise<VerifyPaymentResult> {
    try {
      const res = await this.request<{
        status: boolean
        message: string
        data: {
          id: number
          status: string
          reference: string
          amount: number
          customer: { email: string }
          metadata: Record<string, unknown>
        }
      }>(`/transaction/verify/${encodeURIComponent(reference)}`)

      if (!res.status) {
        return { ok: false, status: 'failed', error: res.message }
      }

      const tx = res.data
      const statusMap: Record<string, VerifyPaymentResult['status']> = {
        success: 'success',
        failed: 'failed',
        abandoned: 'abandoned',
        pending: 'pending',
      }

      return {
        ok: tx.status === 'success',
        status: statusMap[tx.status] ?? 'pending',
        amount: tx.amount,
        email: tx.customer.email,
        reference: tx.reference,
        transactionId: String(tx.id),
        raw: tx as unknown as Record<string, unknown>,
      }
    } catch (error) {
      return {
        ok: false,
        status: 'failed',
        error: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  async createSubaccount(params: CreateSubaccountParams): Promise<CreateSubaccountResult> {
    try {
      const res = await this.request<{
        status: boolean
        message: string
        data: { subaccount_code: string }
      }>('/subaccount', {
        method: 'POST',
        body: JSON.stringify({
          business_name: params.businessName,
          bank_code: params.bankCode,
          account_number: params.accountNumber,
          percentage_charge: params.percentageCharge ?? 0,
          primary_contact_email: params.primaryContactEmail,
          primary_contact_name: params.primaryContactName,
          primary_contact_phone: params.primaryContactPhone,
        }),
      })

      if (!res.status) {
        return { ok: false, error: res.message }
      }

      return { ok: true, subaccountCode: res.data.subaccount_code }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Unknown error' }
    }
  }

  verifyWebhookSignature(payload: string, signature: string): boolean {
    const secret = process.env.PAYSTACK_WEBHOOK_SECRET ?? process.env.PAYSTACK_SECRET_KEY
    if (!secret) return false

    const hash = crypto
      .createHmac('sha512', secret)
      .update(payload)
      .digest('hex')

    return hash === signature
  }
}