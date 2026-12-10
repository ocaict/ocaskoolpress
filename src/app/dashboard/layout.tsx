import { redirect } from 'next/navigation'

import { MobileNav } from '@/components/shell/mobile-nav'
import { Sidebar } from '@/components/shell/sidebar'
import { Topbar } from '@/components/shell/topbar'
import { brand } from '@/brand'
import { currentTerm } from '@/lib/academics'
import { paletteVars } from '@/lib/colors'
import { requireUserTenant } from '@/lib/tenant'

// Every dashboard page is per-user; nothing here is prerenderable.
export const dynamic = 'force-dynamic'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Resolves `/s/:slug` (or the session's school) and fails closed: no session
  // redirects to sign-in, a school the user does not belong to 404s.
  const { user, tenant } = await requireUserTenant()
  const term = await currentTerm(tenant)

  // Deactivated staff keep their session row only until it expires; bounce them
  // now rather than letting them read the shell.
  if (user.isActive === false) redirect('/login?error=deactivated')

  // Parents and students belong in the parent/student portal, not the admin
  // dashboard. The dashboard exposes school-wide aggregates that must not be
  // visible to parents or pupils.
  if (user.role === 'parent') redirect('/parent/students')
  if (user.role === 'student') redirect('/login?error=student-portal-coming-soon')

  // Teachers land on their own dashboard showing only their arms/subjects.
  if (user.role === 'teacher') redirect('/dashboard/teacher')

  return (
    <div
      // The school's own palette, applied once for the whole shell.
      style={paletteVars(tenant.colors)}
      className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]"
    >
      <Sidebar
        schoolName={tenant.name}
        schoolSlug={tenant.slug}
        role={user.role ?? 'admin'}
        termLabel={term ? `${term.session} \u00b7 Term ${term.termNumber}` : null}
      />
      <div className="flex min-h-dvh flex-col">
        <Topbar userName={user.name} email={user.email} role={user.role ?? 'admin'} />
        <main className="flex-1 px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-7">{children}</main>
      </div>
      <MobileNav role={user.role ?? 'admin'} />
      <p className="sr-only">{brand.name}</p>
    </div>
  )
}
