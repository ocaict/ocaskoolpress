import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Check } from 'lucide-react'

import { brand, pageTitle } from '@/brand'
import { Wordmark } from '@/components/brand/wordmark'
import { demoCredentials, ensureDemoSchool } from '@/db/dev-seed'
import { paletteVars } from '@/lib/colors'
import { getSession } from '@/lib/session'
import { getRequestedSlug, getTenant } from '@/lib/tenant'

import { LoginForm } from './login-form'

export const metadata: Metadata = {
  title: pageTitle('Sign in'),
}

// Reads the session cookie on every request; never prerendered.
export const dynamic = 'force-dynamic'

const proofPoints = [
  'Your students and parents imported from Excel in an afternoon',
  'Report cards with positions, printed from a phone',
  'Fees collected straight into your own bank account',
]

export default async function LoginPage() {
  const isDev = process.env.NODE_ENV !== 'production'

  // Bootstraps the local database with a demo school and admin. No-op in
  // production, and a no-op on every request after the first.
  if (isDev) await ensureDemoSchool()

  if (await getSession()) redirect('/dashboard')

  // `/s/<slug>/login` is the canonical link a school shares. An unknown slug
  // must not silently fall back to the generic sign-in page.
  const slug = await getRequestedSlug()
  const tenant = await getTenant()
  if (slug && !tenant) notFound()

  return (
    <div
      // A school-scoped login wears that school's colours.
      style={paletteVars(tenant?.colors)}
      className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]"
    >
      {/* Brand panel — desktop only. On phones the wordmark sits in the form header. */}
      <aside className="bg-ink bg-grid-ink relative hidden flex-col justify-between p-10 lg:flex xl:p-14">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-accent/10 blur-3xl"
        />

        <Wordmark tone="light" size="lg" />

        <div className="relative max-w-md">
          <p className="text-[13px] font-medium uppercase tracking-[0.18em] text-accent">
            School management
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-tight text-white xl:text-[44px]">
            {brand.tagline}
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-white/65">
            {brand.description}
          </p>

          <ul className="mt-8 space-y-3">
            {proofPoints.map((point) => (
              <li key={point} className="flex items-start gap-3 text-sm text-white/80">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/20">
                  <Check className="h-3 w-3 text-accent" strokeWidth={3} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/40">
          Built for Nigerian schools &middot; {brand.currency} &middot; Paystack
        </p>
      </aside>

      <main className="flex flex-col justify-center px-5 py-10 sm:px-8 lg:px-12">
        <div className="mx-auto w-full max-w-[400px]">
          <div className="lg:hidden">
            <Wordmark size="md" />
          </div>

          <div className="mt-10 lg:mt-0">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Sign in to {tenant ? tenant.name : 'your school'}
            </h2>
            <p className="mt-1.5 text-sm text-muted">
              Use the email your school registered with.
            </p>
          </div>

          <LoginForm />

          {isDev ? (
            <div className="mt-6 rounded-xl border border-dashed border-line bg-surface px-3.5 py-3">
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted">
                Demo school
              </p>
              <p className="mt-1 font-mono text-[11px] leading-relaxed text-ink/80">
                {demoCredentials.email}
                <br />
                {demoCredentials.password}
              </p>
            </div>
          ) : null}

          <p className="mt-8 text-center text-xs leading-relaxed text-muted">
            New school?{' '}
            <a className="font-medium text-primary hover:underline" href="/signup">
              Create your school
            </a>
          </p>
        </div>
      </main>
    </div>
  )
}
