'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'

import { brand } from '@/brand'
import { Wordmark } from '@/components/brand/wordmark'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/field'
import { cn } from '@/lib/utils'

import { joinSchoolAction, initialJoinSchoolState, type JoinSchoolState } from './actions'

export function JoinSchoolForm() {
  const [state, formAction, pending] = useActionState(joinSchoolAction, initialJoinSchoolState)
  const [role, setRole] = useState<'parent' | 'student'>('parent')

  const errors = { ...state.errors }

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
            Join your school
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
            Create your account
          </h1>
          <p className="mt-2 max-w-md text-[13px] leading-relaxed text-muted">
            Sign up as a parent or student at your existing school. An admin can
            link you to your child&rsquo;s records afterwards.
          </p>
        </div>

        <form action={formAction} className="mt-7 space-y-4">
          {state.message ? (
            <p
              role="alert"
              className="mt-5 rounded-xl border border-danger/25 bg-danger/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-danger"
            >
              {state.message}
            </p>
          ) : null}

          <div className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
            <Field label="Full name" htmlFor="name">
              <Input
                id="name"
                name="name"
                defaultValue={state.values.name ?? ''}
                placeholder="Chinedu Okonkwo"
                autoComplete="name"
              />
              {errors.name ? <ErrorText>{errors.name}</ErrorText> : null}
            </Field>

            <Field label="Email address" htmlFor="email">
              <Input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                defaultValue={state.values.email ?? ''}
                placeholder="chinedu@greenfield.edu.ng"
                autoComplete="email"
              />
              {errors.email ? <ErrorText>{errors.email}</ErrorText> : null}
            </Field>

            <Field label="Password" htmlFor="password" hint="At least 8 characters.">
              <Input
                id="password"
                name="password"
                type="password"
                placeholder="••••••••"
                autoComplete="new-password"
              />
            </Field>

            <Field label="I am a" htmlFor="role">
              <Select
                id="role"
                name="role"
                defaultValue={role}
                onChange={(e) => setRole(e.target.value as 'parent' | 'student')}
              >
                <option value="parent">Parent / guardian</option>
                <option value="student">Student</option>
              </Select>
              {errors.role ? <ErrorText>{errors.role}</ErrorText> : null}
            </Field>

            {role === 'parent' && (
              <Field label="Phone number" htmlFor="phone" hint="Used to link you to your child(ren).">
                <Input
                  id="phone"
                  name="phone"
                  defaultValue={state.values.phone ?? ''}
                  placeholder="08031234567"
                  autoComplete="tel"
                />
                {errors.phone ? <ErrorText>{errors.phone}</ErrorText> : null}
              </Field>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={pending}
            className="min-w-[180px] w-full sm:w-auto"
          >
            {pending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating account
              </>
            ) : (
              'Create account'
            )}
          </Button>

          <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
            Already have an account? <Link href="/login" className="text-primary underline">Sign in</Link>.
          </p>
        </form>
      </div>
    </div>
  )
}

function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-[12px] font-medium text-danger">
      {children}
    </p>
  )
}
