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
  /** Roles that may see this item. Omit = visible to all signed-in roles. */
  roles?: ('admin' | 'super_admin' | 'teacher' | 'parent' | 'bursar')[]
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
    title: 'School',
    items: [
      { label: 'Students', href: '/dashboard/setup/students', icon: Users },
      { label: 'Attendance', href: '/dashboard/attendance', icon: CalendarCheck2 },
      { label: 'Staff Attendance', href: '/dashboard/attendance/staff', icon: CalendarCheck2 },
      { label: 'Exams & marks', href: '/dashboard/setup/exams', icon: ClipboardList },
      { label: 'Fees & invoices', href: '/dashboard/setup/fees', icon: ClipboardList },
      { label: 'My Dashboard', href: '/dashboard/teacher', icon: ClipboardList, roles: ['teacher'] },
    ],
  },
  {
    title: 'Coming in v1',
    items: [
      { label: 'Report cards', href: '/results', icon: FileCheck2, soon: true },
      { label: 'Notices', href: '/notices', icon: Bell, soon: true },
      { label: 'Messages', href: '/messages', icon: MessageSquare, soon: true },
    ],
  },
]

export const mobileNavItems: NavItem[] = [
  { label: 'Home', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Students', href: '/dashboard/setup/students', icon: Users },
  { label: 'Attendance', href: '/dashboard/attendance', icon: CalendarCheck2 },
  { label: 'Fees', href: '/dashboard/setup/fees', icon: ClipboardList },
  { label: 'My Dashboard', href: '/dashboard/teacher', icon: ClipboardList, roles: ['teacher'] },
  { label: 'Messages', href: '/messages', icon: MessageSquare, soon: true },
]
