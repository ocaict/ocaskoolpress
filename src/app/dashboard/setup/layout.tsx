import type { Metadata } from 'next'

import { pageTitle } from '@/brand'
import { requireAdminTenant } from '@/lib/tenant'

import { SetupTabs } from './setup-tabs'

export const metadata: Metadata = {
  title: pageTitle('School setup'),
}

export const dynamic = 'force-dynamic'

/**
 * Admin-only container for Phase 1. The role check is repeated here rather than
 * trusted from the dashboard layout, because a layout guard protects rendering
 * — the server actions are endpoints in their own right and check separately.
 */
export default async function SetupLayout({ children }: { children: React.ReactNode }) {
  const { tenant } = await requireAdminTenant()

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">School setup</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
          The structure of {tenant.name}: terms, classes, subjects and how marks become
          grades. Everything here is used by attendance, exams, report cards and fees.
        </p>
      </div>

      <SetupTabs />

      {children}
    </div>
  )
}
