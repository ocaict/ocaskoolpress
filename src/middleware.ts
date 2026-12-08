import { NextResponse, type NextRequest } from 'next/server'

import { RESERVED_SLUGS, SLUG_PATTERN } from '@/lib/slug'

/**
 * Tenant resolution, in one place.
 *
 * A school's URL is `/s/<slug>/...`. This middleware strips the prefix and
 * rewrites to the real route, passing the slug downstream in a header. Routes
 * never parse the path themselves, and the header is deleted from the incoming
 * request first so a client cannot inject one.
 *
 * It deliberately does not touch the database: middleware runs on the edge
 * before a request is bound to a runtime, and an unknown slug is better handled
 * where the query lives. `/s/not-a-school/dashboard` resolves to a tenant on
 * the header, fails the lookup, and 404s in the page.
 *
 * Host-based tenancy (`greenfield.ocaskoolpress.com`) slots in here later as a
 * second source for the same header.
 */
export const TENANT_HEADER = 'x-ocas-school-slug'

export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers)
  // Never trust a client-supplied tenant.
  headers.delete(TENANT_HEADER)

  const url = request.nextUrl.clone()
  const match = url.pathname.match(/^\/s\/([^/]+)(\/.*)?$/)

  if (!match) {
    return NextResponse.next({ request: { headers } })
  }

  const slug = decodeURIComponent(match[1]).toLowerCase()

  if (!SLUG_PATTERN.test(slug) || RESERVED_SLUGS.has(slug)) {
    return NextResponse.rewrite(new URL('/school-not-found', request.url))
  }

  headers.set(TENANT_HEADER, slug)
  url.pathname = match[2] || '/'

  return NextResponse.rewrite(url, { request: { headers } })
}

export const config = {
  // Everything except static assets. Auth API routes are included so they see
  // the same tenant header when a school-scoped endpoint needs it.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webp|woff2?)$).*)'],
}
