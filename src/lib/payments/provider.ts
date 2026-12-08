/**
 * PaymentProvider interface — Phase 8.
 *
 * All money-moving code goes through this interface. The fake provider
 * is used in dev/test (no keys, no network). The Paystack provider
 * is used in production.
 */
export interface PaymentProvider {
  /** Provider name (e.g. "paystack", "fake"). */
  readonly name: string

  /** Initialize a payment and return a redirect URL. */
  initializePayment(params: InitializePaymentParams): Promise<InitializePaymentResult>

  /** Verify a payment by reference. */
  verifyPayment(reference: string): Promise<VerifyPaymentResult>

  /** Create a subaccount for a school's settlement account. */
  createSubaccount(params: CreateSubaccountParams): Promise<CreateSubaccountResult>

  /** Verify webhook signature. */
  verifyWebhookSignature(payload: string, signature: string): boolean
}

export type InitializePaymentParams = {
  /** Amount in kobo (smallest unit of NGN). */
  amount: number
  /** Unique payment reference. */
  reference: string
  /** Customer email. */
  email: string
  /** Callback URL after payment. */
  callbackUrl: string
  /** Subaccount code for split payment. */
  subaccountCode?: string
  /** Platform charge in kobo (default 0 for v1). */
  platformCharge?: number
  /** Metadata to attach to the payment. */
  metadata?: Record<string, unknown>
}

export type InitializePaymentResult = {
  ok: boolean
  /** Redirect URL for the customer. */
  authorizationUrl?: string
  /** Access code for inline checkout. */
  accessCode?: string
  /** Error message if failed. */
  error?: string
}

export type VerifyPaymentResult = {
  ok: boolean
  /** Payment status: success, failed, abandoned, etc. */
  status: 'success' | 'failed' | 'abandoned' | 'pending'
  /** Amount in kobo. */
  amount?: number
  /** Customer email. */
  email?: string
  /** Payment reference. */
  reference?: string
  /** Transaction ID from provider. */
  transactionId?: string
  /** Raw provider response. */
  raw?: Record<string, unknown>
  /** Error message if failed. */
  error?: string
}

export type CreateSubaccountParams = {
  /** Business name. */
  businessName: string
  /** Settlement bank code (e.g. "058" for GTBank). */
  bankCode: string
  /** Account number. */
  accountNumber: string
  /** Percentage charge (default 0 for v1). */
  percentageCharge?: number
  /** Primary contact email. */
  primaryContactEmail: string
  /** Primary contact name. */
  primaryContactName: string
  /** Primary contact phone. */
  primaryContactPhone: string
}

export type CreateSubaccountResult = {
  ok: boolean
  /** Subaccount code. */
  subaccountCode?: string
  /** Error message if failed. */
  error?: string
}