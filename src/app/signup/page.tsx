import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'

import { brand, pageTitle } from '@/brand'
import { Wordmark } from '@/components/brand/wordmark'
import { getSession } from '@/lib/session'
import { getTenant } from '@/lib/tenant'

import { SignupForm } from './signup-form'
import { JoinSchoolForm } from './join-school-form'

export const metadata: Metadata = {
  title: pageTitle('Create your school'),
}

export const dynamic = 'force-dynamic'

export default async function SignupPage() {
  // One school per account for now; the group-account phase revisits this.
  if (await getSession()) redirect('/dashboard')

  // If the request came through /s/<slug>/, we're in a school-scoped context:
  // offer parent/student signup instead of new-school creation.
  const tenant = await getTenant()
  if (tenant) {
    return (
      <div className="min-h-dvh bg-paper">
        <div className="mx-auto w-full max-w-[640px] px-5 py-10 sm:px-8">
          <div className="flex items-center justify-between">
            <Wordmark size="md" />
            <Link
              href={`/s/${tenant.slug}/login`}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Sign in
            </Link>
          </div>

          <div className="mt-8">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              Join {tenant.name}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
              Create your account
            </h1>
            <p className="mt-2 max-w-md text-[13px] leading-relaxed text-muted">
              Sign up as a parent or student at {tenant.name}. An admin can link
              you to your child&rsquo;s records afterwards.
            </p>
          </div>

          <JoinSchoolForm />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-paper">
      <div className="mx-auto w-full max-w-[640px] px-5 py-10 sm:px-8">
        <div className="flex items-center justify-between">
          <Wordmark size="md" />
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Sign in
          </Link>
        </div>

        <div className="mt-8">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
            Set up your school
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
            Create your school on {brand.name}
          </h1>
          <p className="mt-2 max-w-md text-[13px] leading-relaxed text-muted">
            Three short steps. You become the school&apos;s first administrator, and you
            can invite staff afterwards.
          </p>
        </div>

        <SignupForm />
      </div>
    </div>
  )
}
