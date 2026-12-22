'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from './auth-provider'
import { navigationModel, isPlatformNavigationActor } from '@/lib/workspace/navigation/model'
import { navigationClient } from '@/lib/workspace/navigation/browser-client'
import type { NavigationClient } from '@/lib/workspace/navigation/client'
import { toast } from 'sonner'

export function useNavigation(client: NavigationClient = navigationClient) {
  const pathname = usePathname()
  const router = useRouter()
  const { loading, user, profile, profileError, refreshProfile } = useAuth()
  const userId = user?.id || null
  const [menuOpen, setMenuOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const platform = isPlatformNavigationActor(profile)

  useEffect(() => { setMenuOpen(false) }, [pathname, userId, platform])

  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 1280px)')
    const closeAtDesktop = () => { if (desktop.matches) setMenuOpen(false) }
    closeAtDesktop()
    desktop.addEventListener('change', closeAtDesktop)
    return () => desktop.removeEventListener('change', closeAtDesktop)
  }, [menuOpen])

  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await client.signOut()
      setMenuOpen(false)
      router.replace('/')
    } catch {
      toast.error('Log out failed. Please try again.')
      setSigningOut(false)
    }
  }

  return {
    model: navigationModel(pathname, { userId, profile }),
    loading,
    signedIn: Boolean(user),
    signingOut,
    userLabel: user?.email || profile?.full_name || 'Account',
    userName: profile?.full_name?.trim() || 'Account',
    profileError,
    refreshProfile,
    menuOpen,
    setMenuOpen,
    closeMenu,
    handleSignOut,
    prefetchRoute: (href: string) => router.prefetch(href),
  }
}

export type NavigationController = ReturnType<typeof useNavigation>
