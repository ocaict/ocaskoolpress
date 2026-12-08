import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, LinkIcon } from 'lucide-react'

import { brand, pageTitle } from '@/brand'
import { Wordmark } from '@/components/brand/wordmark'

export const metadata: Metadata = {
  title: pageTitle('School link not found'),
}

/**
 * Shown when a `/s/<slug>` URL is malformed or uses a reserved word. It is
 * deliberately not a 404 page: a proprietor who mistyped their own link needs
 * to be told the link is wrong, not that the product is broken.
 */
export default function SchoolNotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-[440px]">
        <Wordmark size="md" />

        <div className="mt-8 rounded-2xl border border-line bg-surface p-6 shadow-card">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/15">
            <LinkIcon className="h-4 w-4 text-ink/70" strokeWidth={1.8} />
          </span>

          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink">
            That school link is not valid
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            A school address looks like{' '}
            <code className="rounded bg-ink/[0.06] px-1 py-0.5 text-[12px] text-ink">
              {brand.domain}/s/your-school
            </code>
            . Check the link you were given, or ask your school office to send it again.
          </p>

          <Link
            href="/login"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-medium text-white transition hover:bg-primary-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Go to sign in
          </Link>
        </div>

        <p className="mt-6 text-center text-[11px] text-muted">
          {brand.name} &middot; {brand.spokenName}
        </p>
      </div>
    </div>
  )
}
