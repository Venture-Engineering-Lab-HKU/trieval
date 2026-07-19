'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { ArrowRight, LogOut, Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/layout/auth-provider'
import { isPublicAuthRoute } from '@/lib/auth'
import { authFetch } from '@/lib/api-client'
import { InlineLoader } from '@/components/layout/page-loader'

const superAdminNavItems = [
  { href: '/admin/new-submission', label: 'New Submission' },
  { href: '/admin/submissions', label: 'Submissions' },
  { href: '/admin/teams', label: 'Teams' },
  { href: '/admin/comparison-groups', label: 'Review Groups' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/judges', label: 'Judges' },
  { href: '/admin/human-assignments', label: 'Human Review' },
  { href: '/admin/analytics', label: 'Analytics' },
  { href: '/admin/quality-lab', label: 'Quality Lab' },
  { href: '/admin/gemini-pdf-lab', label: 'Gemini Lab' },
  { href: '/admin/settings/evaluation', label: 'Settings' },
  { href: '/admin/shortlist', label: 'Shortlist' },
] as const

const baseUserNavItems = [
  { href: '/user', label: 'Workspace' },
  { href: '/user/new-submission', label: 'New Submission' },
  { href: '/user/submissions', label: 'Submissions' },
  { href: '/user/teams', label: 'Teams' },
  { href: '/user/reviews', label: 'Reviews' },
  { href: '/user/evaluation-profiles', label: 'Profiles' },
  { href: '/user/settings', label: 'Settings' },
] as const

const humanReviewNavItem = { href: '/user/human-review', label: 'Human Review' } as const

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
    if (!showHumanReview) return baseUserNavItems
    return [
      ...baseUserNavItems.slice(0, 4),
      humanReviewNavItem,
      ...baseUserNavItems.slice(4),
    ]
  }, [showHumanReview])

  const navItems =
    isAdminUser
      ? superAdminNavItems
      : profile
        ? userNavItems
        : []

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

          <div className="hidden min-w-0 items-center gap-2 overflow-x-auto lg:flex">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onMouseEnter={() => prefetchRoute(item.href)}
                onFocus={() => prefetchRoute(item.href)}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`whitespace-nowrap rounded-[14px] px-5 py-3 text-sm font-black transition ${isActive(item.href)
                  ? 'bg-[#0e0f0c] text-white shadow-[rgba(14,15,12,0.12)_0_10px_30px]'
                  : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {navItems.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </Button>
          ) : null}
          {loading ? (
            <InlineLoader />
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="hidden max-w-[340px] items-center rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-5 py-2.5 text-sm font-black text-[#0e0f0c] shadow-[rgba(14,15,12,0.04)_0_8px_24px] md:flex">
                <span className="truncate">{userLabel}</span>
              </div>
              <Button variant="outline" size="sm" onClick={handleSignOut} aria-label="Logout">
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            </div>
          ) : (
            <>
              <Link href="/auth/login">
                <Button variant="outline" size="sm">
                  Login
                </Button>
              </Link>
              <Link href="/auth/signup">
                <Button size="sm">
                  Sign Up
                  <ArrowRight className="size-4" />
                </Button>
              </Link>
            </>
          )}
        </div>
      </div>
      {mobileMenuOpen && navItems.length > 0 ? (
        <div className="border-t border-[rgba(14,15,12,0.10)] bg-white px-6 py-4 shadow-[rgba(14,15,12,0.08)_0_16px_40px] lg:hidden">
          <div className="mx-auto w-full max-w-[1720px] space-y-3">
            <div className="grid gap-2">
              {navItems.map((item) => (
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
