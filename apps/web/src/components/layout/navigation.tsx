'use client'

import type { NavigationController } from './use-navigation'
import { DesktopSidebar } from './navigation/desktop-sidebar'
import { MobileNavigation } from './navigation/mobile-navigation'

// Compatibility adapter: AppShell and existing tests keep their stable imports
// while the desktop and mobile compositions have separate owners.
export function Navigation({ controller }: { controller: NavigationController }) {
  return <MobileNavigation controller={controller} />
}

export function NavigationRail({ controller, collapsed = false, onCollapsedChange }: {
  controller: NavigationController
  collapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
}) {
  return <DesktopSidebar controller={controller} collapsed={collapsed} onCollapsedChange={onCollapsedChange} />
}
