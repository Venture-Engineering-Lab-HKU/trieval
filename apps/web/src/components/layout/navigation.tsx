'use client'

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { ArrowRight, ClipboardCheck, FileText, Home, LogOut, Menu, MoreHorizontal, Plus, X } from 'lucide-react'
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
  { href: '/admin/providers', label: 'Provider Control', group: 'admin' },
  { href: '/admin/providers/limits', label: 'Provider Limits', group: 'admin' },
  { href: '/admin/judges', label: 'Judges', group: 'admin' },
  { href: '/admin/human-assignments', label: 'Human Review', group: 'admin' },
  { href: '/admin/analytics', label: 'Analytics', group: 'admin' },
  { href: '/admin/experiments', label: 'Experiments', group: 'admin' },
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

  useEffect(() => {
    if (!mobileMenuOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [mobileMenuOpen])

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
  const showUserBottomNav = Boolean(
    user &&
    profile &&
    !isAdminUser &&
    pathname.startsWith('/user') &&
    pathname !== '/user/new-submission'
  )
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
  const submissionsBottomActive = isActive('/user/submissions') || pathname.startsWith('/user/team-submissions')
  const reviewsBottomActive = pathname === '/user/reviews' || pathname.startsWith('/user/reviews/')
  const moreBottomActive = [
    '/user/teams',
    '/user/evaluation-profiles',
    '/user/settings',
    '/user/human-review',
  ].some((href) => pathname === href || pathname.startsWith(`${href}/`))

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
  }

  const prefetchRoute = (href: string) => {
    router.prefetch(href)
  }

  return (
    <>
      <nav className="sticky top-0 z-40 border-b border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]/95 backdrop-blur-xl">
        <div className="mx-auto flex min-h-16 w-full max-w-[1720px] items-center justify-between gap-4 px-4 sm:min-h-[72px] sm:px-8 lg:px-12">
        <div className="flex min-w-0 items-center gap-8">
          <Link
            href="/"
            prefetch={false}
            onMouseEnter={() => prefetchRoute('/')}
            onFocus={() => prefetchRoute('/')}
            className="shrink-0 text-2xl font-black leading-none tracking-normal text-[#0e0f0c] sm:text-3xl"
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

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {navItems.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden size-11 md:inline-flex xl:hidden"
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
            <div className="hidden items-center gap-3 xl:flex">
              {!isAdminUser ? (
                <Button asChild>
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
      </nav>
      {mobileMenuOpen && navItems.length > 0 ? (
        <>
          <button
            type="button"
            className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] top-16 z-40 bg-[#0e0f0c]/25 backdrop-blur-[2px] sm:bottom-0 sm:top-[72px] xl:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
          />
          <div id="mobile-navigation" role="dialog" aria-modal="true" aria-label="Navigation menu" className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 max-h-[78dvh] overflow-y-auto rounded-t-[28px] border-t border-[rgba(14,15,12,0.10)] bg-white px-4 py-5 shadow-[rgba(14,15,12,0.16)_0_24px_70px] sm:bottom-0 sm:left-auto sm:top-[72px] sm:max-h-none sm:w-[420px] sm:rounded-none sm:border-l sm:px-6 xl:hidden">
            <div className="mx-auto flex min-h-full w-full max-w-[1720px] flex-col">
              <div className="space-y-5">
                {!isAdminUser ? (
                  <Button asChild className="hidden h-12 w-full text-base sm:inline-flex">
                    <Link href="/user/new-submission">
                      <Plus className="size-5" />
                      New submission
                    </Link>
                  </Button>
                ) : null}
                {mobileNavGroups.map((group) => (
                  <div key={group.label}>
                    <div className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-[#71756f]">
                      {group.label}
                    </div>
                    <div className="grid gap-2">
                      {group.items.map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          prefetch={false}
                          onTouchStart={() => prefetchRoute(item.href)}
                          onFocus={() => prefetchRoute(item.href)}
                          aria-current={isActive(item.href) ? 'page' : undefined}
                          className={`${['/user', '/user/submissions', '/user/reviews'].includes(item.href) ? 'hidden sm:flex' : 'flex'} min-h-12 items-center rounded-[18px] px-4 py-3 text-base font-black transition ${isActive(item.href)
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
              </div>

              {user ? (
                <div className="mt-auto space-y-3 border-t border-[rgba(14,15,12,0.10)] pt-5">
                  <div className="rounded-[20px] bg-[#fbfcf8] px-4 py-3">
                    <div className="text-xs font-black uppercase tracking-wide text-[#71756f]">Signed in as</div>
                    <div className="mt-1 truncate text-sm font-black text-[#0e0f0c]">{userLabel}</div>
                  </div>
                  <Button variant="outline" className="h-12 w-full" onClick={handleSignOut}>
                    <LogOut className="size-4" />
                    Log out
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      {showUserBottomNav ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[rgba(14,15,12,0.10)] bg-white/95 px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[rgba(14,15,12,0.12)_0_-12px_34px] backdrop-blur-xl md:hidden">
          <div className="mx-auto grid max-w-md grid-cols-5 items-end gap-1">
            <MobileBottomLink href="/user" label="Home" active={isActive('/user')} icon={<Home className="size-5" />} />
            <MobileBottomLink href="/user/submissions" label="Submissions" active={submissionsBottomActive} icon={<FileText className="size-5" />} />
            <Link
              href="/user/new-submission"
              aria-label="New submission"
              className="mx-auto -mt-5 grid size-14 place-items-center rounded-full border-4 border-white bg-[#9fe870] text-[#163300] shadow-[rgba(22,51,0,0.22)_0_10px_28px]"
            >
              <Plus className="size-6" />
            </Link>
            <MobileBottomLink href="/user/reviews" label="Reviews" active={reviewsBottomActive} icon={<ClipboardCheck className="size-5" />} />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close more navigation' : 'Open more navigation'}
              aria-expanded={mobileMenuOpen}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-[14px] text-[10px] font-black ${mobileMenuOpen || moreBottomActive ? 'bg-[#e2f6d5] text-[#163300]' : 'text-[#545752]'}`}
            >
              {mobileMenuOpen ? <X className="size-5" /> : <MoreHorizontal className="size-5" />}
              More
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}

function MobileBottomLink({
  href,
  label,
  active,
  icon,
}: {
  href: string
  label: string
  active: boolean
  icon: ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-[14px] text-[10px] font-black ${active ? 'bg-[#e2f6d5] text-[#163300]' : 'text-[#545752]'}`}
    >
      {icon}
      {label}
    </Link>
  )
}
