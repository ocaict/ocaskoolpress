/**
 * Fake payment provider for dev/test — no keys, no network.
 *
 * Always returns success. Used when PAYSTACK_SECRET_KEY is not set.
 */
import type {
  PaymentProvider,
  InitializePaymentParams,
  InitializePaymentResult,
  VerifyPaymentResult,
  CreateSubaccountParams,
  CreateSubaccountResult,
} from './provider'

export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake'

  async initializePayment(params: InitializePaymentParams): Promise<InitializePaymentResult> {
    return {
      ok: true,
      authorizationUrl: `http://localhost:3000/payments/fake-callback?reference=${params.reference}`,
      accessCode: `fake_access_${params.reference}`,
    }
  }

  async verifyPayment(reference: string): Promise<VerifyPaymentResult> {
    return {
      ok: true,
      status: 'success',
      amount: 0,
      reference,
      transactionId: `fake_txn_${reference}`,
      raw: { fake: true },
    }
  }

  async createSubaccount(params: CreateSubaccountParams): Promise<CreateSubaccountResult> {
    return {
      ok: true,
      subaccountCode: `fake_subaccount_${params.businessName.toLowerCase().replace(/\s+/g, '_')}`,
    }
  }

  verifyWebhookSignature(_payload: string, _signature: string): boolean {
    return true
  }
}