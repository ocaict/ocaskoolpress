'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LifeBuoy, Settings2 } from 'lucide-react'

import { brand } from '@/brand'
import { Wordmark } from '@/components/brand/wordmark'
import { cn } from '@/lib/utils'

import { navSections } from './nav'

export function Sidebar({
  schoolName,
  schoolSlug,
  role,
  termLabel,
}: {
  schoolName: string
  schoolSlug: string
  role: string
  /** e.g. "2025/2026 · Term 2", or null before the school adds a term. */
  termLabel: string | null
}) {
  const pathname = usePathname()
  const canConfigure = role === 'admin' || role === 'super_admin'

  return (
    <aside className="hidden bg-ink lg:flex lg:h-dvh lg:flex-col lg:sticky lg:top-0">
      <div className="px-5 pb-5 pt-6">
        <Wordmark tone="light" size="md" />
        <p className="mt-1.5 text-[11px] text-white/40">{brand.tagline}</p>
      </div>

      {/* School context. Becomes a switcher for group accounts (Phase 21). */}
      <div className="mx-3 mb-4 rounded-xl bg-white/[0.06] px-3 py-2.5">
        <p className="text-[10px] uppercase tracking-wider text-white/40">School</p>
        <p className="mt-0.5 truncate text-[13px] font-medium text-white">{schoolName}</p>
        <p className="truncate font-mono text-[10px] text-white/40">/s/{schoolSlug}</p>
        <p className="mt-0.5 text-[11px] text-white/45">
          {termLabel ?? 'No current term'}
        </p>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {navSections.map((section, index) => (
          <div key={section.title ?? `section-${index}`}>
            {section.title ? (
              <p className="px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-white/30">
                {section.title}
              </p>
            ) : null}

            <ul className="space-y-0.5">
              {section.items
                .filter((item) => {
                  if (!item.roles) return true
                  return item.roles.includes(role as any)
                })
                .map((item) => {
                const Icon = item.icon

                if (item.soon) {
                  return (
                    <li key={item.href}>
                      <span
                        aria-disabled
                        className="flex cursor-not-allowed items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-white/35"
                      >
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                        {item.label}
                      </span>
                    </li>
                  )
                }

                const active = pathname === item.href || pathname.startsWith(`${item.href}/`)

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition',
                        active
                          ? 'bg-white/10 font-medium text-white'
                          : 'text-white/65 hover:bg-white/5 hover:text-white'
                      )}
                    >
                      {active ? (
                        <span className="absolute inset-y-2 -left-3 w-[3px] rounded-r-full bg-accent" />
                      ) : null}
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 px-3 py-3">
        {canConfigure ? (
          <Link
            href="/dashboard/setup"
            aria-current={pathname.startsWith('/dashboard/setup') ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition',
              pathname.startsWith('/dashboard/setup')
                ? 'bg-white/10 font-medium text-white'
                : 'text-white/65 hover:bg-white/5 hover:text-white'
            )}
          >
            <Settings2 className="h-4 w-4" strokeWidth={1.8} />
            School setup
          </Link>
        ) : (
          <span className="flex cursor-not-allowed items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-white/35">
            <Settings2 className="h-4 w-4" strokeWidth={1.8} />
            School setup
          </span>
        )}
        <a
          href={`mailto:${brand.supportEmail}`}
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-white/65 transition hover:bg-white/5 hover:text-white"
        >
          <LifeBuoy className="h-4 w-4" strokeWidth={1.8} />
          Help &amp; support
        </a>
      </div>
    </aside>
  )
}
