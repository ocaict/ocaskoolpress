import { Wordmark } from '@/components/brand/wordmark'
import { Badge } from '@/components/ui/card'

import { UserMenu } from './user-menu'

export function Topbar({
  userName,
  email,
  role,
}: {
  userName: string
  email: string
  role: string
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur">
      <div className="flex h-16 items-center justify-between gap-3 px-4 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="lg:hidden">
            <Wordmark size="sm" />
          </div>
          <div className="hidden items-center gap-2 lg:flex">
            <h1 className="text-[15px] font-semibold text-ink">Dashboard</h1>
            <Badge tone="soon">Phase 0 shell</Badge>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium text-muted sm:inline-flex">
            2026/2027 &middot; Term 1
          </span>

          <UserMenu name={userName} email={email} role={role} />
        </div>
      </div>
    </header>
  )
}
