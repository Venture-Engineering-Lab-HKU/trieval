'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { AuthProvider } from '@/components/auth-provider'
import { Navigation } from '@/components/navigation'
import { ServiceWorkerCleanup } from '@/components/service-worker-cleanup'
import { Toaster } from '@/components/ui/sonner'
import { cn } from '@/lib/utils'

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const isLandingPage = pathname === '/'

  return (
    <AuthProvider>
      <ServiceWorkerCleanup />
      {!isLandingPage ? <Navigation /> : null}
      <main className={cn('min-h-screen', !isLandingPage && 'bg-[#fbfcf8]')}>{children}</main>
      <Toaster />
    </AuthProvider>
  )
}
