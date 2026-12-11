'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

const tabs = [
  { href: '/dashboard/setup', label: 'Overview' },
  { href: '/dashboard/setup/terms', label: 'Terms' },
  { href: '/dashboard/setup/classes', label: 'Classes & arms' },
  { href: '/dashboard/setup/subjects', label: 'Subjects' },
  { href: '/dashboard/setup/grading', label: 'Grading' },
  { href: '/dashboard/setup/exams', label: 'Exams' },
  { href: '/dashboard/setup/teachers', label: 'Teachers' },
  { href: '/dashboard/setup/students', label: 'Students' },
  { href: '/dashboard/setup/parents', label: 'Parents' },
  { href: '/dashboard/setup/fees', label: 'Fees' },
  { href: '/dashboard/setup/payments', label: 'Payments' },
  { href: '/dashboard/setup/settings', label: 'Settings' },
  { href: '/dashboard/setup/notifications', label: 'Notifications' },
]

export function SetupTabs() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="School setup"
      className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1 shadow-card"
    >
      {tabs.map((tab) => {
        // Nested pages, e.g. an exam's mark sheet, keep their tab lit.
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'shrink-0 rounded-lg px-3 py-2 text-[12px] font-medium transition',
              active ? 'bg-ink text-white' : 'text-ink/70 hover:bg-ink/5 hover:text-ink'
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}