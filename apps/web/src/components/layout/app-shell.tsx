'use client'

import { Button } from '@/components/ui/button'

import { useState, type ReactNode } from 'react'
import { AuthProvider } from '@/components/layout/auth-provider'
import { Navigation, NavigationRail } from '@/components/layout/navigation'
import { useNavigation } from '@/components/layout/use-navigation'
import { ServiceWorkerCleanup } from '@/components/layout/service-worker-cleanup'
import { Toaster } from '@/components/ui/sonner'
import { cn } from '@/lib/utils'

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ServiceWorkerCleanup />
      <ApplicationFrame>{children}</ApplicationFrame>
      <Toaster />
    </AuthProvider>
  )
}

function ApplicationFrame({ children }: { children: ReactNode }) {
  const controller = useNavigation()
  const { model } = controller
  const [navigationCollapsed, setNavigationCollapsed] = useState(false)
  return (
    <div className="trieval-app" data-context={model.context} data-bottom-nav={model.hasBottomNavigation} data-has-rail={model.items.length > 0} data-navigation-collapsed={navigationCollapsed}>
      <a href="#main-content" className="trieval-skip-link">Skip to content</a>
      <Navigation controller={controller} />
      <NavigationRail controller={controller} collapsed={navigationCollapsed} onCollapsedChange={setNavigationCollapsed} />
      <main id="main-content" tabIndex={-1} className={cn('trieval-app-main transition-[margin] duration-200 [transition-timing-function:ease]', model.items.length > 0 && (navigationCollapsed ? 'xl:ml-[var(--navigation-rail-collapsed-width)]' : 'xl:ml-[var(--navigation-rail-width)]'))}>{children}</main>
      {!model.publicRoute && controller.profileError ? <div role="status" className={cn('trieval-shell-notice transition-[margin] duration-200', model.items.length > 0 && (navigationCollapsed ? 'xl:ml-[var(--navigation-rail-collapsed-width)]' : 'xl:ml-[var(--navigation-rail-width)]'))}>Account navigation is unavailable. <Button variant="ghost" size="sm" className="inline-block h-auto min-w-0 whitespace-normal" type="button" onClick={() => { void controller.refreshProfile() }}>Retry profile</Button></div> : null}
    </div>
  )
}
