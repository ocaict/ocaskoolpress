import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'

import { pageTitle } from '@/brand'
import { Badge, Card } from '@/components/ui/card'
import { currentTerm, setupCounts } from '@/lib/academics'
import { formatDay } from '@/lib/format'
import { requireAdminTenant } from '@/lib/tenant'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: pageTitle('School setup'),
}

export default async function SetupOverviewPage() {
  const { tenant } = await requireAdminTenant()
  const [counts, term] = await Promise.all([setupCounts(tenant), currentTerm(tenant)])

  const steps = [
    {
      done: Boolean(term),
      title: 'Set the current term',
      body: term
        ? `${term.session}, term ${term.termNumber} — ${formatDay(term.startsOn)} to ${formatDay(term.endsOn)}`
        : 'Three terms a year. Everything you record later is filed under one of them.',
      href: '/dashboard/setup/terms',
      action: term ? 'Change' : 'Add a term',
    },
    {
      done: counts.classes > 0 && counts.arms > 0,
      title: 'Add classes and arms',
      body:
        counts.classes > 0
          ? `${counts.classes} classes, ${counts.arms} arms`
          : 'JSS1 to SS3, and the A / B / Science arms inside each one.',
      href: '/dashboard/setup/classes',
      action: 'Set up classes',
    },
    {
      done: counts.subjects > 0,
      title: 'Add your subjects',
      body:
        counts.subjects > 0
          ? `${counts.subjects} subjects on offer`
          : 'The subjects your school teaches, with short codes for report cards.',
      href: '/dashboard/setup/subjects',
      action: 'Add subjects',
    },
    {
      done: counts.assignments > 0,
      title: 'Assign teachers to subjects',
      body:
        counts.assignments > 0
          ? `${counts.assignments} subject assignments`
          : 'Who teaches what, in which arm. This is what lets a teacher enter marks.',
      href: '/dashboard/setup/subjects',
      action: 'Assign',
    },
    {
      done: counts.terms > 0,
      title: 'Check the grading scheme',
      body: 'CA1 / CA2 / Exam weights and the A1–F9 bands your report cards will print.',
      href: '/dashboard/setup/grading',
      action: 'Review',
    },
  ]

  const completed = steps.filter((step) => step.done).length

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
              Setup progress
            </p>
            <p className="mt-1 text-[15px] font-semibold text-ink">
              {completed} of {steps.length} steps done
            </p>
          </div>
          <Badge tone={completed === steps.length ? 'live' : 'accent'}>
            {completed === steps.length ? 'Ready for students' : 'Keep going'}
          </Badge>
        </div>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.07]">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${Math.round((completed / steps.length) * 100)}%` }}
          />
        </div>
      </Card>

      <ul className="space-y-2">
        {steps.map((step) => (
          <li key={step.title}>
            <Link
              href={step.href}
              className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card transition hover:border-ink/25"
            >
              <span
                className={cn(
                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                  step.done ? 'bg-success/15 text-success' : 'border border-line text-muted'
                )}
              >
                {step.done ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium text-ink">{step.title}</span>
                <span className="mt-0.5 block text-[12px] leading-relaxed text-muted">
                  {step.body}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-primary">
                {step.action}
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
