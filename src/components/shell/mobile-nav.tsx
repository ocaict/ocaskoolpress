'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

import { mobileNavItems } from './nav'

export function MobileNav({
  role,
}: {
  role: string
}) {
  const pathname = usePathname()

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="grid grid-cols-5">
        {mobileNavItems
          .filter((item) => {
            if (!item.roles) return true
            return item.roles.includes(role as any)
          })
          .map((item) => {
          const Icon = item.icon
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`)

          if (item.soon) {
            return (
              <li key={item.href}>
                <span
                  aria-disabled
                  className="flex cursor-not-allowed flex-col items-center gap-1 py-2.5 text-[10px] text-muted/50"
                >
                  <Icon className="h-5 w-5" strokeWidth={1.8} />
                  {item.label}
                </span>
              </li>
            )
          }

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center gap-1 py-2.5 text-[10px] transition',
                  active ? 'font-medium text-primary' : 'text-muted'
                )}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
