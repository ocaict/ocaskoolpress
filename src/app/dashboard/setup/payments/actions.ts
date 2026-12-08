'use server'

import { db } from '@/db'
import { schools } from '@/db/schema'
import { eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import type { Tenant } from '@/lib/tenant'
import type { SetupState } from '@/app/dashboard/setup/setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const succeeded = (previous: SetupState): SetupState => ({
  errors: {},
  ok: true,
  done: previous.done + 1,
})

const failed = (previous: SetupState, errors: Record<string, string>, message?: string): SetupState => ({
  errors,
  message,
  done: previous.done,
})

export async function createSubaccountAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const businessName = read(formData, 'businessName').trim()
  const bankCode = read(formData, 'bankCode').trim()
  const accountNumber = read(formData, 'accountNumber').trim()
  const primaryContactEmail = read(formData, 'primaryContactEmail').trim()
  const primaryContactName = read(formData, 'primaryContactName').trim()
  const primaryContactPhone = read(formData, 'primaryContactPhone').trim()

  const errors: Record<string, string> = {}

  if (businessName.length < 2) errors.businessName = 'Enter a business name.'
  if (!bankCode) errors.bankCode = 'Select a bank.'
  if (!/^\d{10}$/.test(accountNumber)) errors.accountNumber = 'Enter a valid 10-digit account number.'
  if (!primaryContactEmail.includes('@')) errors.primaryContactEmail = 'Enter a valid email.'
  if (primaryContactName.length < 2) errors.primaryContactName = 'Enter a contact name.'
  if (primaryContactPhone.length < 10) errors.primaryContactPhone = 'Enter a valid phone number.'

  if (Object.keys(errors).length > 0) {
    return failed(previous, errors)
  }

  try {
    const res = await fetch(
      `${process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'}/api/payments/subaccount`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          bankCode,
          accountNumber,
          primaryContactEmail,
          primaryContactName,
          primaryContactPhone,
        }),
      }
    )

    const data = await res.json()

    if (!res.ok) {
      return failed(previous, {}, data.error ?? 'Failed to create subaccount.')
    }

    return succeeded(previous)
  } catch (error) {
    console.error('Subaccount creation error:', error)
    return failed(previous, {}, 'Failed to create subaccount. Please try again.')
  }
}

export async function getSubaccountStatus(tenant: Tenant): Promise<{
  configured: boolean
  subaccountCode: string | null
}> {
  return {
    configured: !!tenant.paystackSubaccountCode,
    subaccountCode: tenant.paystackSubaccountCode,
  }
}