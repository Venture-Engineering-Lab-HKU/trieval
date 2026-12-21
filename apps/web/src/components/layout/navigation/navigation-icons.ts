import {
  BarChart3,
  Beaker,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Gauge,
  Home,
  Inbox,
  LayoutGrid,
  PanelsTopLeft,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { NavigationItem } from '@/lib/workspace/navigation/model'

const navigationIcons: Record<string, LucideIcon> = {
  '/user': LayoutGrid,
  '/user/submissions': FileText,
  '/user/teams': Users,
  '/user/reviews': ClipboardList,
  '/user/human-review': Inbox,
  '/user/evaluation-profiles': PanelsTopLeft,
  '/user/settings': Settings,
  '/admin/submissions': FileText,
  '/admin/teams': Users,
  '/admin/human-assignments': Inbox,
  '/admin/users': ShieldCheck,
  '/admin/comparison-groups': ClipboardCheck,
  '/admin/analytics': BarChart3,
  '/admin/shortlist': Star,
  '/admin/judges': Users,
  '/admin/settings/evaluation': SlidersHorizontal,
  '/admin/experiments': Beaker,
  '/admin/quality-lab/fact-judges': Gauge,
  '/admin/gemini-pdf-lab': Beaker,
}

export const bottomNavigationIcons = {
  '/user': Home,
  '/user/submissions': FileText,
  '/user/reviews': ClipboardCheck,
}

export function navigationIconFor(href: string): LucideIcon {
  return navigationIcons[href] || Home
}

export function navigationItemLabel(item: NavigationItem) {
  return item.href === '/user/settings' ? 'Settings' : item.label
}

export function accountInitials(value: string) {
  const local = value.split('@')[0] || 'Account'
  const parts = local.split(/[._\-\s]+/).filter(Boolean)
  return parts.slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'A'
}
