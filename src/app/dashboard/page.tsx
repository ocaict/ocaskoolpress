import type { Metadata } from 'next'
import {
  ArrowUpRight,
  CalendarCheck2,
  CreditCard,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

import { brand, pageTitle } from '@/brand'
import { Badge, Card, CardHeader } from '@/components/ui/card'
import { formatNaira, formatNumber, formatPercent } from '@/lib/format'
import { countSchoolUsers } from '@/lib/repository'
import { requireUserTenant } from '@/lib/tenant'
import { getFeeSummary } from '@/app/dashboard/setup/fees/actions'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: pageTitle('Dashboard'),
}

/**
 * Students and attendance are still sample figures, waiting on Phases 3 and 4.
 * The fee cards are live: they read the invoices and receipts for this school.
 */
const placeholderStats: {
  label: string
  value: string
  detail: string
  icon: LucideIcon
  trend?: string
}[] = [
  {
    label: 'Students enrolled',
    value: formatNumber(412),
    detail: '18 joined this term',
    icon: Users,
    trend: '+4.6%',
  },
  {
    label: 'Present today',
    value: formatPercent(94),
    detail: `${formatNumber(387)} of ${formatNumber(412)} marked`,
    icon: CalendarCheck2,
  },
]

const progress = [
  { label: 'Fees collected', value: 62, tone: 'success' as const },
  { label: 'Attendance recorded', value: 94, tone: 'primary' as const },
  { label: 'Results entered', value: 41, tone: 'accent' as const },
]

const nextUp = [
  {
    phase: 'Phase 3',
    title: 'Import your students',
    body: 'CSV or Excel, with column mapping and a reviewable error list.',
  },
  {
    phase: 'Phase 4',
    title: 'Take the morning register',
    body: 'A class in under 30 seconds, on the phone in your hand.',
  },
  {
    phase: 'Phase 6',
    title: 'Publish report cards',
    body: 'Positions, grades and your principal\u2019s signature in one click.',
  },
  {
    phase: 'Phase 7',
    title: 'Bill fees and print receipts',
    body: 'Cash, transfer or Paystack, with a live balance per student.',
  },
]

export default async function DashboardPage() {
  const { user, tenant } = await requireUserTenant()
  const [staffCount, fees] = await Promise.all([countSchoolUsers(tenant), getFeeSummary(tenant)])
  const firstName = user.name.split(' ')[0] || 'there'
  const collectedPercent =
    fees.billed > 0 ? Math.round((fees.paid / fees.billed) * 100) : 0
  const stats: {
    label: string
    value: string
    detail: string
    icon: LucideIcon
    trend?: string
  }[] = [
    ...placeholderStats,
    {
      label: 'Fees collected',
      value: formatNaira(fees.paid, { compact: true }),
      detail: `${collectedPercent}% of ${formatNaira(fees.billed, { compact: true })} billed`,
      icon: Wallet,
    },
    {
      label: 'Outstanding',
      value: formatNaira(fees.outstanding, { compact: true }),
      detail: `${formatNumber(fees.defaulters)} invoice${fees.defaulters === 1 ? '' : 's'} owing`,
      icon: CreditCard,
    },
  ]
  const today = new Intl.DateTimeFormat('en-NG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: brand.timezone,
  }).format(new Date())

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] text-muted">{today}</p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-tight text-ink lg:text-2xl">
            Welcome back, {firstName}
          </h1>
        </div>
        <Badge tone="accent" className="mb-1">
          Sample data &middot; no records yet
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  {stat.label}
                </span>
                <Icon className="h-4 w-4 text-muted/70" strokeWidth={1.8} />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight text-ink lg:text-[26px]">
                {stat.value}
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                {stat.trend ? (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-success">
                    <ArrowUpRight className="h-3 w-3" />
                    {stat.trend}
                  </span>
                ) : null}
                <span className="text-[11px] text-muted">{stat.detail}</span>
              </div>
            </Card>
          )
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <Card>
          <CardHeader title="This term at a glance" subtitle="Term 1 &middot; 2026/2027" />
          <div className="space-y-4 p-5">
            {progress.map((row) => (
              <div key={row.label}>
                <div className="flex items-baseline justify-between">
                  <span className="text-[13px] text-ink">{row.label}</span>
                  <span className="text-[13px] font-medium text-ink">{row.value}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.07]">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      row.tone === 'success' && 'bg-success',
                      row.tone === 'primary' && 'bg-primary',
                      row.tone === 'accent' && 'bg-accent'
                    )}
                    style={{ width: `${row.value}%` }}
                  />
                </div>
              </div>
            ))}

            <p className="pt-1 text-[11px] leading-relaxed text-muted">
              These figures are placeholders. Attendance and fee modules arrive in Phases
              4 and 7.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Next up" subtitle="From the build plan" />
          <ul className="divide-y divide-line">
            {nextUp.map((item) => (
              <li key={item.title} className="flex gap-3 px-5 py-3.5">
                <Badge tone="soon" className="mt-0.5 shrink-0">
                  {item.phase}
                </Badge>
                <div>
                  <p className="text-[13px] font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line pb-4">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
              Signed in to
            </p>
            <p className="mt-0.5 text-[13px] font-medium text-ink">{tenant.name}</p>
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
              School link
            </p>
            <p className="mt-0.5 font-mono text-[12px] text-ink">
              /s/{tenant.slug}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted">
              Staff accounts
            </p>
            <p className="mt-0.5 text-[13px] font-medium text-ink">
              {formatNumber(staffCount)} in this school
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] font-medium text-ink">
              You are looking at the Phase 0 shell
            </p>
            <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-muted">
              Branding, typography, navigation and layout are live. Sign-in, students,
              attendance, results and fees arrive in the phases listed in{' '}
              <code className="rounded bg-ink/[0.06] px-1 py-0.5 text-[11px]">
                IMPLEMENTATION_PLAN.md
              </code>
              . Brand name, domain and colours live in one file:{' '}
              <code className="rounded bg-ink/[0.06] px-1 py-0.5 text-[11px]">
                src/brand.ts
              </code>
              .
            </p>
          </div>
          <a
            href={`mailto:${brand.supportEmail}`}
            className="shrink-0 text-[13px] font-medium text-primary hover:underline"
          >
            {brand.supportEmail}
          </a>
        </div>
      </div>
    </div>
  )
}
