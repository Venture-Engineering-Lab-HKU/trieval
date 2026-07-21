'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { ArrowRight, LogOut, Menu, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import { isPublicAuthRoute } from '@/lib/auth'
import { authFetch } from '@/lib/api-client'
import { InlineLoader } from '@/components/layout/page-loader'

type NavItem = {
  href: string
  label: string
  group: 'work' | 'configure' | 'admin'
}

const superAdminNavItems: readonly NavItem[] = [
  { href: '/admin/new-submission', label: 'New Submission', group: 'admin' },
  { href: '/admin/submissions', label: 'Submissions', group: 'admin' },
  { href: '/admin/teams', label: 'Teams', group: 'admin' },
  { href: '/admin/comparison-groups', label: 'Review Groups', group: 'admin' },
  { href: '/admin/users', label: 'Users', group: 'admin' },
  { href: '/admin/judges', label: 'Judges', group: 'admin' },
  { href: '/admin/human-assignments', label: 'Human Review', group: 'admin' },
  { href: '/admin/analytics', label: 'Analytics', group: 'admin' },
  { href: '/admin/quality-lab', label: 'Quality Lab', group: 'admin' },
  { href: '/admin/gemini-pdf-lab', label: 'Gemini Lab', group: 'admin' },
  { href: '/admin/settings/evaluation', label: 'Settings', group: 'admin' },
  { href: '/admin/shortlist', label: 'Shortlist', group: 'admin' },
]

const workUserNavItems: readonly NavItem[] = [
  { href: '/user', label: 'Workspace', group: 'work' },
  { href: '/user/submissions', label: 'Submissions', group: 'work' },
  { href: '/user/teams', label: 'Teams', group: 'work' },
  { href: '/user/reviews', label: 'My reviews', group: 'work' },
]

const configureUserNavItems: readonly NavItem[] = [
  { href: '/user/evaluation-profiles', label: 'Templates', group: 'configure' },
  { href: '/user/settings', label: 'Settings', group: 'configure' },
]

const humanReviewNavItem: NavItem = {
  href: '/user/human-review',
  label: 'Review requests',
  group: 'work',
}

type CapabilityPayload = {
  cohorts?: unknown[]
  data?: unknown[]
}

export function Navigation() {
  const router = useRouter()
  const pathname = usePathname()
  const { loading, user, profile } = useAuth()
  const userId = user?.id ?? null
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [showHumanReview, setShowHumanReview] = useState(false)
  const publicRoute = isPublicAuthRoute(pathname)

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  const isAdminUser = Boolean(
    profile?.role === 'super_admin' || profile?.role === 'admin' || profile?.roles.includes('super_admin')
  )

  useEffect(() => {
    if (loading || !userId || !profile || isAdminUser) {
      setShowHumanReview(false)
      return
    }

    let mounted = true

    const loadCapabilities = async () => {
      try {
        const [cohortsRes, requestsRes] = await Promise.all([
          authFetch('/api/cohorts?status=active'),
          authFetch('/api/human-assignment-requests?status=pending'),
        ])
        const [cohortsPayload, requestsPayload] = await Promise.all([
          cohortsRes.ok ? cohortsRes.json().catch(() => ({} as CapabilityPayload)) : ({} as CapabilityPayload),
          requestsRes.ok ? requestsRes.json().catch(() => ({} as CapabilityPayload)) : ({} as CapabilityPayload),
        ])
        const managedTeams = Array.isArray(cohortsPayload.cohorts) ? cohortsPayload.cohorts.length : 0
        const pendingRequests = Array.isArray(requestsPayload.data) ? requestsPayload.data.length : 0
        if (mounted) setShowHumanReview(managedTeams > 0 || pendingRequests > 0)
      } catch {
        if (mounted) setShowHumanReview(false)
      }
    }

    void loadCapabilities()

    return () => {
      mounted = false
    }
  }, [isAdminUser, loading, profile, userId])

  const userNavItems = useMemo(() => {
    const workItems = showHumanReview
      ? [...workUserNavItems, humanReviewNavItem]
      : [...workUserNavItems]
    return [...workItems, ...configureUserNavItems]
  }, [showHumanReview])

  const navItems =
    isAdminUser
      ? superAdminNavItems
      : profile
        ? userNavItems
        : []
  const mobileNavGroups = isAdminUser
    ? [{ label: 'Administration', items: navItems }]
    : [
        { label: 'Work', items: navItems.filter((item) => item.group === 'work') },
        { label: 'Configure', items: navItems.filter((item) => item.group === 'configure') },
      ]

  if (publicRoute) {
    return null
  }

  const userLabel = user?.email || profile?.full_name || 'Account'

  const isActive = (href: string) => {
    if (href === '/user/teams' && pathname.startsWith('/user/teams/')) {
      return true
    }

    if (href === '/user' || href === '/user/reviews' || href === '/admin') {
      return pathname === href
    }

    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
  }

  const prefetchRoute = (href: string) => {
    router.prefetch(href)
  }

  return (
    <nav className="sticky top-0 z-40 border-b border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1720px] items-center justify-between gap-6 px-6 sm:px-8 lg:px-12">
        <div className="flex min-w-0 items-center gap-8">
          <Link
            href="/"
            prefetch={false}
            onMouseEnter={() => prefetchRoute('/')}
            onFocus={() => prefetchRoute('/')}
            className="shrink-0 text-3xl font-black leading-none tracking-normal text-[#0e0f0c]"
          >
            TriEval
          </Link>

          <div className="hidden min-w-0 items-center gap-1.5 overflow-x-auto xl:flex" aria-label="Primary navigation">
            {navItems.map((item, index) => (
              <Fragment key={item.href}>
                {!isAdminUser && index > 0 && navItems[index - 1]?.group !== item.group ? (
                  <span className="mx-1 h-7 w-px shrink-0 bg-[rgba(14,15,12,0.12)]" aria-hidden="true" />
                ) : null}
                <Link
                  href={item.href}
                  prefetch={false}
                  onMouseEnter={() => prefetchRoute(item.href)}
                  onFocus={() => prefetchRoute(item.href)}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={`whitespace-nowrap rounded-[14px] px-4 py-3 text-sm font-black transition ${isActive(item.href)
                    ? 'bg-[#0e0f0c] text-white shadow-[rgba(14,15,12,0.12)_0_10px_30px]'
                    : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                    }`}
                >
                  {item.label}
                </Link>
              </Fragment>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {navItems.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="xl:hidden"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
            >
              {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </Button>
          ) : null}
          {loading ? (
            <InlineLoader />
          ) : user ? (
            <div className="flex items-center gap-3">
              {!isAdminUser ? (
                <Button asChild className="hidden xl:inline-flex">
                  <Link href="/user/new-submission">
                    <Plus className="size-4" />
                    New submission
                  </Link>
                </Button>
              ) : null}
              <div className="hidden max-w-[260px] items-center rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 py-2.5 text-sm font-black text-[#0e0f0c] shadow-[rgba(14,15,12,0.04)_0_8px_24px] 2xl:flex">
                <span className="truncate">{userLabel}</span>
              </div>
              <Button variant="outline" size="sm" className="min-h-10" onClick={handleSignOut} aria-label="Log out">
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Log out</span>
              </Button>
            </div>
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/auth/login">
                  Login
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/auth/signup">
                  Create account
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
      {mobileMenuOpen && navItems.length > 0 ? (
        <div id="mobile-navigation" className="border-t border-[rgba(14,15,12,0.10)] bg-white px-6 py-4 shadow-[rgba(14,15,12,0.08)_0_16px_40px] xl:hidden">
          <div className="mx-auto w-full max-w-[1720px] space-y-4">
            {!isAdminUser ? (
              <Button asChild className="w-full">
                <Link href="/user/new-submission">
                  <Plus className="size-4" />
                  New submission
                </Link>
              </Button>
            ) : null}
            {mobileNavGroups.map((group) => (
              <div key={group.label}>
                <div className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-[#71756f]">
                  {group.label}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={false}
                      onTouchStart={() => prefetchRoute(item.href)}
                      onFocus={() => prefetchRoute(item.href)}
                      aria-current={isActive(item.href) ? 'page' : undefined}
                      className={`rounded-[18px] px-4 py-3 text-sm font-black transition ${isActive(item.href)
                        ? 'bg-[#0e0f0c] text-white'
                        : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                        }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {user ? (
              <div className="rounded-[20px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] px-4 py-3">
                <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Signed in as</div>
                <div className="mt-1 truncate text-sm font-black text-[#0e0f0c]">{userLabel}</div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </nav>
  )
}
