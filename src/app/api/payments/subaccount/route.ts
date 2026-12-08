import { NextResponse } from 'next/server'

import { db } from '@/db'
import { schools } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import { getPaymentProvider } from '@/lib/payments'

export async function POST(request: Request) {
  try {
    const { tenant } = await requireAdminTenant()

    const body = await request.json()
    const {
      businessName,
      bankCode,
      accountNumber,
      primaryContactEmail,
      primaryContactName,
      primaryContactPhone,
      percentageCharge,
    } = body

    if (!businessName || !bankCode || !accountNumber || !primaryContactEmail || !primaryContactName || !primaryContactPhone) {
      return NextResponse.json(
        { error: 'Missing required fields: businessName, bankCode, accountNumber, primaryContactEmail, primaryContactName, primaryContactPhone' },
        { status: 400 }
      )
    }

    const provider = getPaymentProvider()
    const result = await provider.createSubaccount({
      businessName,
      bankCode,
      accountNumber,
      primaryContactEmail,
      primaryContactName,
      primaryContactPhone,
      percentageCharge: percentageCharge ?? 0,
    })

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 500 })
    }

    // Store subaccount code on the school
    await db
      .update(schools)
      .set({
        paystackSubaccountCode: result.subaccountCode,
        updatedAt: new Date(),
      })
      .where(eq(schools.id, tenant.id))

    return NextResponse.json({
      ok: true,
      subaccountCode: result.subaccountCode,
    })
  } catch (error) {
    console.error('Subaccount creation error:', error)
    return NextResponse.json(
      { error: 'Failed to create subaccount' },
      { status: 500 }
    )
  }
}

export async function GET() {
  try {
    await requireAdminTenant()

    // Fetch Nigerian banks from Paystack
    const { fetchNigerianBanks } = await import('@/lib/payments/banks')
    const banks = await fetchNigerianBanks()
    return NextResponse.json({ banks })
  } catch (error) {
    console.error('Bank list error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch bank list' },
      { status: 500 }
    )
  }
}