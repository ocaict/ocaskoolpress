'use server'

import { db } from '@/db'
import { notificationChannels } from '@/db/schema'
import { and, eq } from 'drizzle-orm'
import { requireAdminTenant } from '@/lib/tenant'
import type { SetupState } from '../setup-state'

const read = (formData: FormData, key: string): string => {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

const failed = (previous: SetupState, errors: Record<string, string>, message?: string): SetupState => ({
  errors,
  message,
  done: previous.done,
})

const configField = (formData: FormData, key: string): Record<string, unknown> | undefined => {
  const value = read(formData, key).trim()
  if (!value) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

/** Toggle a notification channel on/off for this school. */
export async function toggleChannelAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const provider = read(formData, 'provider')
  const isActive = read(formData, 'isActive') === 'true'

  if (!provider) {
    return failed(previous, { provider: 'Channel is required.' })
  }

  const [existing] = await db
    .select()
    .from(notificationChannels)
    .where(
      and(
        eq(notificationChannels.schoolId, tenant.id),
        eq(notificationChannels.provider, provider)
      )
    )
    .limit(1)

  if (!existing) {
    return failed(previous, { provider: 'Channel not configured.' })
  }

  await db
    .update(notificationChannels)
    .set({ isActive })
    .where(
      and(
        eq(notificationChannels.id, existing.id),
        eq(notificationChannels.schoolId, tenant.id)
      )
    )

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    message: `${provider} ${isActive ? 'enabled' : 'disabled'}.`,
  }
}

/** Save a channel's config (from email, phone number id, etc.). */
export async function saveChannelConfigAction(
  previous: SetupState,
  formData: FormData
): Promise<SetupState> {
  const { tenant } = await requireAdminTenant()

  const provider = read(formData, 'provider')
  const configJson = read(formData, 'config').trim()

  if (!provider) {
    return failed(previous, { provider: 'Channel is required.' })
  }

  let config: Record<string, unknown> = {}
  if (configJson) {
    try {
      config = JSON.parse(configJson)
    } catch {
      return failed(previous, { config: 'Invalid JSON.' })
    }
  }

  const [existing] = await db
    .select()
    .from(notificationChannels)
    .where(
      and(
        eq(notificationChannels.schoolId, tenant.id),
        eq(notificationChannels.provider, provider)
      )
    )
    .limit(1)

  if (!existing) {
    await db.insert(notificationChannels).values({
      schoolId: tenant.id,
      provider,
      isActive: false,
      config,
    })
  } else {
    await db
      .update(notificationChannels)
      .set({ config })
      .where(
        and(
          eq(notificationChannels.id, existing.id),
          eq(notificationChannels.schoolId, tenant.id)
        )
      )
  }

  return {
    errors: {},
    ok: true,
    done: previous.done + 1,
    message: `${provider} config saved.`,
  }
}
