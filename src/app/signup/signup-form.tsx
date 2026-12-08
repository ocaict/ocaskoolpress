'use client'

import { useActionState, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, Loader2, X } from 'lucide-react'

import { brand } from '@/brand'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { PALETTE_PRESETS, paletteVars } from '@/lib/colors'
import { normalizeSlug, validateSlug } from '@/lib/slug'
import { cn } from '@/lib/utils'

import { signupAction } from './actions'
import { initialSignupState, type SignupValues } from './signup-state'

type SlugState = {
  checking: boolean
  available: boolean | null
  message: string
}

const STEPS = ['School', 'Colours', 'Administrator'] as const

const EMPTY: SignupValues = {
  schoolName: '',
  slug: '',
  primary: PALETTE_PRESETS[0].primary,
  accent: PALETTE_PRESETS[0].accent,
  adminName: '',
  adminEmail: '',
}

/**
 * The whole form is rendered on the server, including the steps a no-JS
 * visitor is not looking at yet — hidden panels still submit their inputs.
 * `stepped` only becomes true after hydration, so the first paint (and any
 * JavaScript-free submit) sees one long form with one button.
 */
export function SignupForm() {
  const [state, formAction, pending] = useActionState(signupAction, initialSignupState)

  const [values, setValues] = useState<SignupValues>(() => ({ ...EMPTY, ...state.values }))
  const [stepped, setStepped] = useState(false)
  const [step, setStep] = useState(0)
  const [slugEdited, setSlugEdited] = useState(Boolean(state.values.slug))
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({})
  const [slugState, setSlugState] = useState<SlugState>({
    checking: false,
    available: null,
    message: '',
  })

  useEffect(() => setStepped(true), [])

  // A failed no-JS submit can carry an error from a step the visitor is not on.
  useEffect(() => {
    if (state.errors.adminName || state.errors.adminEmail || state.errors.adminPassword) {
      setStep(2)
    } else if (state.errors.primary || state.errors.accent) {
      setStep(1)
    }
  }, [state.errors])

  const errors = { ...localErrors, ...state.errors }

  function set<K extends keyof SignupValues>(key: K, value: string) {
    setValues((current) => {
      const next = { ...current, [key]: value }
      // The address follows the school name until the school edits it.
      if (key === 'schoolName' && !slugEdited) {
        next.slug = normalizeSlug(value)
      }
      return next
    })

    setLocalErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  // Availability check: a convenience for people with JavaScript. The server
  // action re-checks uniqueness regardless, so no-JS visitors lose nothing but
  // an early warning.
  useEffect(() => {
    if (!stepped) return

    const slug = values.slug
    if (!slug) {
      setSlugState({ checking: false, available: null, message: '' })
      return
    }

    const local = validateSlug(slug)
    if (!local.ok) {
      setSlugState({ checking: false, available: false, message: local.message })
      return
    }

    setSlugState({ checking: true, available: null, message: 'Checking…' })
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/signup/check-slug?slug=${encodeURIComponent(slug)}`,
          { signal: controller.signal }
        )
        if (response.status === 429) {
          setSlugState({ checking: false, available: null, message: 'Slow down a moment.' })
          return
        }
        const data = (await response.json()) as { available: boolean; message: string }
        setSlugState({ checking: false, available: data.available, message: data.message })
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
        setSlugState({
          checking: false,
          available: null,
          message: 'Could not check that address.',
        })
      }
    }, 400)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [values.slug, stepped])

  const previewVars = useMemo(
    () => paletteVars({ primary: values.primary, accent: values.accent }),
    [values.primary, values.accent]
  )

  function next() {
    const found: Record<string, string> = {}

    if (step === 0) {
      if (values.schoolName.trim().length < 2) found.schoolName = 'Enter your school’s name.'
      const localSlug = validateSlug(values.slug)
      if (!localSlug.ok) found.slug = localSlug.message
      else if (slugState.available === false) found.slug = slugState.message
      else if (slugState.available === null) found.slug = 'Wait for the address check to finish.'
    }

    if (step === 2) {
      if (values.adminName.trim().length < 2) found.adminName = 'Enter your full name.'
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.adminEmail.trim()))
        found.adminEmail = 'Enter a valid email address.'
    }

    if (Object.keys(found).length > 0) {
      setLocalErrors(found)
      return
    }

    setLocalErrors({})
    setStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  const show = (index: number) => !stepped || step === index

  return (
    <form action={formAction} className="mt-7">
      {stepped ? (
        <ol className="flex items-center gap-2">
          {STEPS.map((label, index) => {
            const done = index < step
            const active = index === step
            return (
              <li key={label} className="flex flex-1 items-center gap-2">
                <span
                  aria-current={active ? 'step' : undefined}
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                    done && 'bg-primary text-primary-ink',
                    active && 'bg-ink text-white',
                    !done && !active && 'border border-line bg-surface text-muted'
                  )}
                >
                  {done ? <Check className="h-3 w-3" strokeWidth={3} /> : index + 1}
                </span>
                <span className={cn('text-[11px] font-medium', active ? 'text-ink' : 'text-muted')}>
                  {label}
                </span>
                {index < STEPS.length - 1 ? (
                  <span className="h-px flex-1 bg-line" aria-hidden />
                ) : null}
              </li>
            )
          })}
        </ol>
      ) : null}

      {state.message ? (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-danger/25 bg-danger/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-danger"
        >
          {state.message}
        </p>
      ) : null}

      <div className="mt-5 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6">
        {/* Step 1 — school */}
        <div className={cn('space-y-4', !show(0) && 'hidden')}>
          <p className="text-[13px] font-medium text-ink">Your school</p>

          <Field label="School name" htmlFor="schoolName">
            <Input
              id="schoolName"
              name="schoolName"
              value={values.schoolName}
              onChange={(event) => set('schoolName', event.target.value)}
              placeholder="Greenfield College"
              autoComplete="organization"
            />
          </Field>
          {errors.schoolName ? <ErrorText>{errors.schoolName}</ErrorText> : null}

          <Field
            label="School address"
            htmlFor="slug"
            hint="This becomes your school's link. It cannot be changed later without breaking links staff may have saved."
          >
            <div className="flex items-stretch">
              <span className="flex shrink-0 items-center rounded-l-xl border border-r-0 border-line bg-ink/[0.03] px-3 text-[12px] text-muted">
                /s/
              </span>
              <Input
                id="slug"
                name="slug"
                value={values.slug}
                onChange={(event) => {
                  setSlugEdited(true)
                  set('slug', normalizeSlug(event.target.value))
                }}
                placeholder="greenfield"
                className="rounded-l-none"
                spellCheck={false}
                autoCapitalize="none"
              />
            </div>
          </Field>
          {errors.slug ? <ErrorText>{errors.slug}</ErrorText> : null}
          <SlugHint state={slugState} />
        </div>

        {/* Step 2 — colours */}
        <div className={cn('space-y-5', !show(1) && 'hidden')}>
          <div>
            <p className="text-[13px] font-medium text-ink">Pick your colours</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Used on buttons, links and highlights in your school&apos;s portal.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PALETTE_PRESETS.map((preset) => {
              const selected =
                preset.primary === values.primary && preset.accent === values.accent
              return (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    set('primary', preset.primary)
                    set('accent', preset.accent)
                  }}
                  aria-pressed={selected}
                  className={cn(
                    'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition',
                    selected
                      ? 'border-ink/40 bg-ink/[0.03] ring-1 ring-ink/20'
                      : 'border-line hover:border-ink/25'
                  )}
                >
                  <span className="flex shrink-0">
                    <span
                      className="h-5 w-5 rounded-full border border-black/10"
                      style={{ background: preset.primary }}
                    />
                    <span
                      className="-ml-1.5 h-5 w-5 rounded-full border border-black/10"
                      style={{ background: preset.accent }}
                    />
                  </span>
                  <span className="truncate text-[11px] font-medium text-ink">{preset.name}</span>
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Primary" htmlFor="primary">
              <div className="flex items-center gap-2">
                <input
                  id="primary"
                  name="primary"
                  type="color"
                  value={values.primary}
                  onChange={(event) => set('primary', event.target.value)}
                  className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1"
                />
                <span className="font-mono text-[11px] uppercase text-muted">{values.primary}</span>
              </div>
            </Field>
            <Field label="Accent" htmlFor="accent">
              <div className="flex items-center gap-2">
                <input
                  id="accent"
                  name="accent"
                  type="color"
                  value={values.accent}
                  onChange={(event) => set('accent', event.target.value)}
                  className="h-10 w-12 cursor-pointer rounded-lg border border-line bg-surface p-1"
                />
                <span className="font-mono text-[11px] uppercase text-muted">{values.accent}</span>
              </div>
            </Field>
          </div>
          {errors.primary || errors.accent ? (
            <ErrorText>{errors.primary ?? errors.accent}</ErrorText>
          ) : null}

          <div style={previewVars} className="rounded-xl border border-line p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted">Preview</p>
                <p className="mt-0.5 text-[13px] font-medium text-ink">
                  {values.schoolName || 'Your school'}
                </p>
              </div>
              <span className="rounded-xl bg-primary px-3 py-2 text-[12px] font-medium text-primary-ink">
                Sign in
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className="h-1.5 w-10 rounded-full bg-primary" />
              <span className="h-1.5 w-6 rounded-full bg-accent" />
              <span className="h-1.5 w-16 rounded-full bg-ink/10" />
            </div>
          </div>
        </div>

        {/* Step 3 — administrator */}
        <div className={cn('space-y-4', !show(2) && 'hidden')}>
          <div>
            <p className="text-[13px] font-medium text-ink">Your administrator account</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              You will use this to sign in. Add teachers and bursars once you are in.
            </p>
          </div>

          <Field label="Full name" htmlFor="adminName">
            <Input
              id="adminName"
              name="adminName"
              value={values.adminName}
              onChange={(event) => set('adminName', event.target.value)}
              placeholder="Ada Okonkwo"
              autoComplete="name"
            />
          </Field>
          {errors.adminName ? <ErrorText>{errors.adminName}</ErrorText> : null}

          <Field label="Email address" htmlFor="adminEmail">
            <Input
              id="adminEmail"
              name="adminEmail"
              type="email"
              inputMode="email"
              value={values.adminEmail}
              onChange={(event) => set('adminEmail', event.target.value)}
              placeholder="ada@greenfield.edu.ng"
              autoComplete="email"
            />
          </Field>
          {errors.adminEmail ? <ErrorText>{errors.adminEmail}</ErrorText> : null}

          <Field label="Password" htmlFor="adminPassword" hint="At least 8 characters.">
            <Input
              id="adminPassword"
              name="adminPassword"
              type="password"
              placeholder="••••••••"
              autoComplete="new-password"
            />
          </Field>
          {errors.adminPassword ? <ErrorText>{errors.adminPassword}</ErrorText> : null}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        {stepped ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setStep((current) => Math.max(current - 1, 0))}
            disabled={step === 0 || pending}
          >
            Back
          </Button>
        ) : (
          <span />
        )}

        {stepped && step < STEPS.length - 1 ? (
          <Button type="button" size="lg" onClick={next} className="min-w-[132px]">
            Continue
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            type="submit"
            size="lg"
            disabled={pending}
            className="min-w-[180px]"
          >
            {pending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Creating school
              </>
            ) : (
              'Create my school'
            )}
          </Button>
        )}
      </div>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-muted">
        By creating a school you agree to keep your pupils&apos; records accurate and lawful.{' '}
        {brand.name} staff never read a school&apos;s data without written permission.
      </p>
    </form>
  )
}

function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-[12px] font-medium text-danger">
      {children}
    </p>
  )
}

function SlugHint({ state }: { state: SlugState }) {
  if (!state.message) return null

  const tone =
    state.available === true
      ? 'text-success'
      : state.available === false
        ? 'text-danger'
        : 'text-muted'

  return (
    <p className={cn('flex items-center gap-1.5 text-[11px] font-medium', tone)}>
      {state.checking ? (
        <Loader2 className="h-3 w-3 animate-spin" />
      ) : state.available === true ? (
        <Check className="h-3 w-3" strokeWidth={3} />
      ) : state.available === false ? (
        <X className="h-3 w-3" strokeWidth={3} />
      ) : null}
      {state.message}
    </p>
  )
}
