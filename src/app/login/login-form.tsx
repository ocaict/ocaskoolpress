'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2 } from 'lucide-react'

import { brand } from '@/brand'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { authClient } from '@/lib/auth-client'

export function LoginForm() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    const form = new FormData(event.currentTarget)
    setLoading(true)
    setError(null)

    const { error: signInError } = await authClient.signIn.email({
      email: String(form.get('email') ?? '').trim(),
      password: String(form.get('password') ?? ''),
      rememberMe: form.get('remember') === 'on',
    })

    if (signInError) {
      setError(
        signInError.status === 403
          ? 'This account is deactivated. Ask your school admin.'
          : 'That email and password do not match. Check them and try again.'
      )
      setLoading(false)
      return
    }

    // refresh() so the dashboard layout re-reads the new session.
    router.replace('/dashboard')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-4">
      <Field label="Email address" htmlFor="email">
        <Input
          id="email"
          name="email"
          type="email"
          required
          placeholder="ada@greenfield.edu.ng"
          autoComplete="email"
          inputMode="email"
          autoFocus
        />
      </Field>

      <Field label="Password" htmlFor="password">
        <Input
          id="password"
          name="password"
          type="password"
          required
          placeholder={'\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'}
          autoComplete="current-password"
        />
      </Field>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/25 bg-danger/[0.06] px-3 py-2 text-[12px] leading-relaxed text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-between pt-1">
        <label className="flex items-center gap-2 text-[13px] text-ink/80">
          <input
            type="checkbox"
            name="remember"
            className="h-4 w-4 rounded border-line text-primary accent-primary"
          />
          Keep me signed in
        </label>
        <span
          aria-disabled
          title="Password reset arrives with email in the notifications phase"
          className="cursor-not-allowed text-[13px] text-muted/70"
        >
          Forgot password?
        </span>
      </div>

      <Button type="submit" size="lg" className="mt-2 w-full" disabled={loading}>
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Signing in
          </>
        ) : (
          <>
            Sign in
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>

      <p className="pt-2 text-center text-[11px] leading-relaxed text-muted/80">
        Signed-in access is scoped to one school. {brand.name} staff can never see a
        school&apos;s records without written permission.
      </p>
    </form>
  )
}
