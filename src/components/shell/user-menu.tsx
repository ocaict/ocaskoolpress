'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, Loader2, LogOut } from 'lucide-react'

import { authClient } from '@/lib/auth-client'
import { cn } from '@/lib/utils'

export function UserMenu({
  name,
  email,
  role,
}: {
  name: string
  email: string
  role: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

  async function signOut() {
    setSigningOut(true)
    await authClient.signOut()
    // refresh() so the server layout re-runs and the guard sees no session.
    router.replace('/login')
    router.refresh()
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-2.5 transition hover:border-ink/25"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white">
          {initials || '?'}
        </span>
        <span className="hidden max-w-[140px] truncate text-[12px] font-medium text-ink sm:inline">
          {name}
        </span>
        <ChevronDown
          className={cn('h-3.5 w-3.5 text-muted transition', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <>
          {/* Click-away layer, keeps the menu from needing a document listener. */}
          <button
            type="button"
            aria-hidden
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-10 cursor-default"
          />
          <div
            role="menu"
            className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-surface shadow-lift"
          >
            <div className="border-b border-line px-3.5 py-3">
              <p className="truncate text-[13px] font-medium text-ink">{name}</p>
              <p className="truncate text-[11px] text-muted">{email}</p>
              <p className="mt-1 text-[10px] uppercase tracking-wider text-muted/80">
                {role.replace('_', ' ')}
              </p>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={signOut}
              disabled={signingOut}
              className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-[13px] text-ink transition hover:bg-ink/[0.04] disabled:opacity-60"
            >
              {signingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" strokeWidth={1.8} />
              )}
              Sign out
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
