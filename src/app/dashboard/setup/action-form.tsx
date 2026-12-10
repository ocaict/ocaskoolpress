'use client'

import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { initialSetupState, type SetupState } from './setup-state'

type ActionFormProps = {
  action: (state: SetupState, formData: FormData) => Promise<SetupState>
  children: React.ReactNode
  submitLabel: string
  pendingLabel?: string
  /** Human names for error keys, so "termNumber" reads as "Term". */
  labels?: Record<string, string>
  successText?: string
  /** Adding a row clears the form; editing an existing one keeps it. */
  resetOnSuccess?: boolean
  className?: string
  size?: 'sm' | 'md'
}

/**
 * A form bound to a setup server action.
 *
 * Rendered as a plain `<form action={...}>`, so it submits and shows its errors
 * with JavaScript switched off. Client-side state only adds the spinner and
 * clears the fields after a successful add.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel,
  labels,
  successText = 'Saved.',
  resetOnSuccess = true,
  className,
  size = 'md',
}: ActionFormProps) {
  const [state, formAction, pending] = useActionState(action, initialSetupState)
  const formRef = useRef<HTMLFormElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (state.done === 0) return
    if (resetOnSuccess) formRef.current?.reset()
    // If the action returned an authorization URL (e.g. Paystack checkout),
    // redirect the browser there instead of just refreshing.
    if (state.ok && state.authorizationUrl) {
      router.push(state.authorizationUrl)
      return
    }
    // The action wrote to the database; re-fetch the server-rendered lists so
    // the new row appears without a manual reload.
    router.refresh()
  }, [state.done, resetOnSuccess, router, state.ok, state.authorizationUrl])

  const errors = Object.entries(state.errors)

  return (
    <form ref={formRef} action={formAction} className={cn('space-y-4', className)}>
      {children}

      {errors.length > 0 ? (
        <ul
          role="alert"
          className="space-y-1 rounded-xl border border-danger/25 bg-danger/[0.06] px-3.5 py-2.5"
        >
          {errors.map(([key, message]) => (
            <li key={key} className="text-[12px] leading-relaxed text-danger">
              {labels?.[key] ? <strong className="font-medium">{labels[key]}: </strong> : null}
              {message}
            </li>
          ))}
        </ul>
      ) : null}

      {state.message ? (
        <p
          role="alert"
          className="rounded-xl border border-danger/25 bg-danger/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-danger"
        >
          {state.message}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" size={size} disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {pendingLabel ?? 'Saving'}
            </>
          ) : (
            submitLabel
          )}
        </Button>

        {state.ok && state.done > 0 ? (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-success">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
            {state.successMessage ?? successText}
          </span>
        ) : null}
      </div>
    </form>
  )
}
