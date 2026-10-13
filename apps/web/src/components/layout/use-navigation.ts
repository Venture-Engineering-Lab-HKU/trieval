'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from './auth-provider'
import { navigationModel, isPlatformNavigationActor, isPublicShellRoute } from '@/lib/workspace/navigation/model'
import { navigationClient } from '@/lib/workspace/navigation/browser-client'
import type { NavigationClient } from '@/lib/workspace/navigation/client'

const RAIL_STORAGE_KEY = 'trieval:sidebar-collapsed'

export function useNavigation(client: NavigationClient = navigationClient) {
  const pathname = usePathname()
  const router = useRouter()
  const { loading, user, profile, profileError, refreshProfile } = useAuth()
  const userId = user?.id || null
  const [menuOpen, setMenuOpen] = useState(false)
  const [capability, setCapability] = useState<{ userId: string | null; visible: boolean; unavailable: boolean }>({ userId: null, visible: false, unavailable: false })
  const [capabilityRevision, setCapabilityRevision] = useState(0)
  const publicRoute = isPublicShellRoute(pathname)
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

  useEffect(() => {
    if (publicRoute || loading || !userId || !profile || platform) {
      setCapability({ userId, visible: false, unavailable: false })
      return
    }
    let mounted = true
    setCapability({ userId, visible: false, unavailable: false })
    void client.readReviewCapability().then(value => {
      if (mounted) setCapability({ ...value, userId })
    }).catch(() => {
      if (mounted) setCapability({ userId, visible: false, unavailable: true })
    })
    return () => { mounted = false }
  }, [client, publicRoute, loading, userId, profile, platform, capabilityRevision])

  // Folded/expanded desktop sidebar is a per-browser convenience only.
  const [railCollapsed, setRailCollapsedState] = useState(false)
  useEffect(() => {
    try { setRailCollapsedState(window.localStorage.getItem(RAIL_STORAGE_KEY) === '1') } catch { /* storage unavailable */ }
  }, [])
  const setRailCollapsed = useCallback((value: boolean) => {
    setRailCollapsedState(value)
    try { window.localStorage.setItem(RAIL_STORAGE_KEY, value ? '1' : '0') } catch { /* storage unavailable */ }
  }, [])

  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const handleSignOut = async () => {
    await client.signOut()
    router.replace('/')
  }

  return {
    model: navigationModel(pathname, { userId, profile }, capability.userId === userId && capability.visible),
    loading,
    signedIn: Boolean(user),
    userLabel: user?.email || profile?.full_name || 'Account',
    profileError,
    refreshProfile,
    capabilityUnavailable: capability.userId === userId && capability.unavailable,
    retryCapabilities: () => setCapabilityRevision(value => value + 1),
    menuOpen,
    setMenuOpen,
    railCollapsed,
    setRailCollapsed,
    closeMenu,
    handleSignOut,
    prefetchRoute: (href: string) => router.prefetch(href),
  }
}

export type NavigationController = ReturnType<typeof useNavigation>
