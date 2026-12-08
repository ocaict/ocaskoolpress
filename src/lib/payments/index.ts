/**
 * Payment provider factory — Phase 8.
 *
 * Returns the Paystack provider if PAYSTACK_SECRET_KEY is set,
 * otherwise returns the fake provider for dev/test.
 */
import { FakePaymentProvider } from './fake'
import { PaystackPaymentProvider } from './paystack'

export function getPaymentProvider() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY
  if (secretKey) {
    return new PaystackPaymentProvider(secretKey)
  }
  return new FakePaymentProvider()
}