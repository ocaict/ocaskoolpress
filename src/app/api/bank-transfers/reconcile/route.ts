import { NextResponse } from 'next/server'

import { runReconciliation } from '@/lib/payments/reconcile'
import { requireAdminTenant } from '@/lib/tenant'

/**
 * POST /api/bank-transfers/reconcile
 *
 * Manually trigger reconciliation of pending bank transfers to invoices.
 * Admin-only.
 *
 * Returns a summary of how many payments were updated per school.
 */
export async function POST() {
  const { tenant } = await requireAdminTenant()

  try {
    const summary = await runReconciliation()

    return NextResponse.json({
      ok: true,
      updated: summary[tenant.id] ?? 0,
      summary,
    })
  } catch (error) {
    console.error('Reconciliation error:', error)
    return NextResponse.json(
      { error: 'Reconciliation failed' },
      { status: 500 }
    )
  }
}
