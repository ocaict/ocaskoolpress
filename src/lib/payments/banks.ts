/**
 * Fetch the list of Nigerian banks from Paystack.
 * Falls back to a static list when PAYSTACK_SECRET_KEY is not set (dev mode).
 */
export type Bank = { name: string; code: string }

const STATIC_BANKS: Bank[] = [
  { name: 'GTBank', code: '058' },
  { name: 'Access Bank', code: '044' },
  { name: 'Zenith Bank', code: '057' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'United Bank for Africa (UBA)', code: '033' },
  { name: 'Union Bank of Nigeria', code: '032' },
  { name: 'Wema Bank', code: '035' },
  { name: 'Sterling Bank', code: '232' },
  { name: 'Fidelity Bank', code: '070' },
  { name: 'Ecobank Nigeria', code: '050' },
  { name: 'Stanbic IBTC Bank', code: '221' },
  { name: 'Polaris Bank', code: '076' },
  { name: 'Keystone Bank', code: '082' },
  { name: 'Providus Bank', code: '101' },
  { name: 'Heritage Bank', code: '030' },
  { name: 'Jaiz Bank', code: '301' },
  { name: 'SunTrust Bank', code: '100' },
  { name: 'Citibank Nigeria', code: '023' },
  { name: 'Standard Chartered Bank', code: '068' },
  { name: 'FCMB', code: '214' },
]

export async function fetchNigerianBanks(): Promise<Bank[]> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY
  if (!secretKey) {
    return STATIC_BANKS
  }

  try {
    const res = await fetch('https://api.paystack.co/bank', {
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    })

    if (!res.ok) {
      return STATIC_BANKS
    }

    const data = await res.json()
    return data.data ?? STATIC_BANKS
  } catch {
    return STATIC_BANKS
  }
}