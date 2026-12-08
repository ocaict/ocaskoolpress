import {
  Bell,
  CalendarCheck2,
  ClipboardList,
  FileCheck2,
  LayoutDashboard,
  MessageSquare,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  label: string
  href: string
  icon: LucideIcon
  /** Not built yet. Rendered as a non-interactive row, never a broken link. */
  soon?: boolean
}

export type NavSection = {
  title?: string
  items: NavItem[]
}

/**
 * Every route that exists must be live; everything else is listed as `soon`
 * and rendered as text so the demo never shows a dead link or a 404.
 */
export const navSections: NavSection[] = [
  {
    items: [{ label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'Coming in v1',
    items: [
      { label: 'Students', href: '/students', icon: Users, soon: true },
      { label: 'Attendance', href: '/attendance', icon: CalendarCheck2, soon: true },
      { label: 'Exams & marks', href: '/exams', icon: ClipboardList, soon: true },
      { label: 'Report cards', href: '/results', icon: FileCheck2, soon: true },
      { label: 'Fees & invoices', href: '/fees', icon: ClipboardList, soon: true },
      { label: 'Notices', href: '/notices', icon: Bell, soon: true },
      { label: 'Messages', href: '/messages', icon: MessageSquare, soon: true },
    ],
  },
]

export const mobileNavItems: NavItem[] = [
  { label: 'Home', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Students', href: '/students', icon: Users, soon: true },
  { label: 'Attendance', href: '/attendance', icon: CalendarCheck2, soon: true },
  { label: 'Fees', href: '/fees', icon: ClipboardList, soon: true },
  { label: 'Messages', href: '/messages', icon: MessageSquare, soon: true },
]
