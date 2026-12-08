import { eq } from 'drizzle-orm'
import { NextResponse, type NextRequest } from 'next/server'

import { db, ensureMigrations } from '@/db'
import { schools } from '@/db/schema'
import { clientKey, rateLimit } from '@/lib/rate-limit'
import { validateSlug } from '@/lib/slug'

/**
 * Live availability check for the signup wizard. Slugs are public (they are in
 * every school's URL), so there is nothing to hide here.
 */
export async function GET(request: NextRequest) {
  // Typing a school name fires this once per pause; 40 a minute is generous
  // for a person and tight for a scraper.
  const limit = await rateLimit(`slug:${clientKey(request.headers)}`, 40, 60_000)
  if (!limit.ok) {
    return NextResponse.json(
      { available: false, slug: '', message: 'Slow down a moment.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(limit.retryAfterMs / 1000)) } }
    )
  }

  await ensureMigrations()

  const check = validateSlug(request.nextUrl.searchParams.get('slug') ?? '')
  if (!check.ok) {
    return NextResponse.json({ available: false, slug: '', message: check.message })
  }

  const [taken] = await db
    .select({ id: schools.id })
    .from(schools)
    .where(eq(schools.slug, check.slug))
    .limit(1)

  return NextResponse.json(
    taken
      ? { available: false, slug: check.slug, message: 'That address is already taken.' }
      : { available: true, slug: check.slug, message: 'Available.' }
  )
}
