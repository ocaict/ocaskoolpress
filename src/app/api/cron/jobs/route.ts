import { NextResponse } from 'next/server'

import { runDueJobs } from '@/lib/jobs/scheduler'

/**
 * POST /api/cron/jobs
 *
 * Cron endpoint called by an external scheduler (Vercel Cron, Cloudflare
 * Workers, etc.) to run all due jobs across all schools.
 *
 * Requires a CRON_SECRET header for security.
 */
export async function POST(request: Request) {
  const secret = request.headers.get('x-cron-secret')

  if (!secret || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const count = await runDueJobs()
    return NextResponse.json({ ok: true, jobsRun: count })
  } catch (error) {
    console.error('Cron job error:', error)
    return NextResponse.json(
      { error: 'Cron job failed' },
      { status: 500 }
    )
  }
}
