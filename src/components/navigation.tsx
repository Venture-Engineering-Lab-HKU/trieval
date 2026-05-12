'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { ArrowRight, LogOut, Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
import { isPublicAuthRoute, ROLE_HOME_ROUTE, type AppRole } from '@/lib/auth'
import { InlineLoader } from '@/components/page-loader'

const superAdminNavItems = [
  { href: '/admin/upload', label: 'Upload' },
  { href: '/admin/submissions', label: 'Submissions' },
  { href: '/admin/teams', label: 'Teams' },
  { href: '/admin/comparison-groups', label: 'Review Groups' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/judges', label: 'Judges' },
  { href: '/admin/human-assignments', label: 'Human Review' },
  { href: '/admin/analytics', label: 'Analytics' },
  { href: '/admin/settings/evaluation', label: 'Settings' },
  { href: '/admin/shortlist', label: 'Shortlist' },
] as const

const adminNavItems = [
  { href: '/team-admin', label: 'Dashboard' },
  { href: '/team-admin/members', label: 'My teams' },
  { href: '/team-admin/upload', label: 'Upload' },
  { href: '/team-admin/submissions', label: 'Submissions' },
  { href: '/team-admin/human-assignments', label: 'Human Review' },
  { href: '/team-admin/analytics', label: 'Analytics' },
] as const

const evaluatorNavItems = [
  { href: '/evaluator', label: 'Reviews' },
] as const

const entrepreneurNavItems = [
  { href: '/entrepreneur', label: 'Workspace' },
  { href: '/entrepreneur/submissions', label: 'Submissions' },
  { href: '/entrepreneur/analytics', label: 'Analytics' },
  { href: '/entrepreneur/settings', label: 'Settings' },
  { href: '/entrepreneur/new-request', label: 'New Submission' },
] as const

export function Navigation() {
  const router = useRouter()
  const pathname = usePathname()
  const { loading, user, profile, refreshProfile } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [switchingRole, setSwitchingRole] = useState(false)
  const publicRoute = isPublicAuthRoute(pathname)

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  if (publicRoute) {
    return null
  }

  const activeRole = profile?.role === 'super_admin'
    ? 'super_admin'
    : profile?.active_role || profile?.role

  // Infer the contextual role from the current URL so that multi-role users
  // always see the correct nav items regardless of which active_role is stored.
  const contextualRole: typeof activeRole = (() => {
    if (!profile) return activeRole
    if (profile.role === 'super_admin') return 'super_admin'
    if (pathname.startsWith('/admin')) return 'super_admin'
    if (pathname.startsWith('/team-admin') && (profile.roles.includes('admin') || profile.roles.includes('team_admin'))) return 'admin'
    if (pathname.startsWith('/evaluator') && profile.roles.includes('evaluator')) return 'evaluator'
    if (pathname.startsWith('/entrepreneur') && profile.roles.includes('entrepreneur')) return 'entrepreneur'
    return activeRole
  })()

  const navItems =
    contextualRole === 'super_admin'
      ? superAdminNavItems
      : contextualRole === 'admin' || contextualRole === 'team_admin'
        ? adminNavItems
        : contextualRole === 'evaluator'
          ? evaluatorNavItems
          : contextualRole === 'entrepreneur'
            ? entrepreneurNavItems
            : []


  const userLabel = user?.email || profile?.full_name || 'Account'

  const isActive = (href: string) => {
    if (href === '/team-admin' || href === '/entrepreneur' || href === '/evaluator' || href === '/admin') {
      return pathname === href
    }

    if (href === '/team-admin/members' && pathname.startsWith('/team-admin/teams/')) {
      return true
    }

    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
  }

  const handleRoleSwitch = async (nextRole: AppRole) => {
    if (!profile || nextRole === activeRole) return
    setSwitchingRole(true)
    try {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      const response = await fetch('/api/me/active-role', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ active_role: nextRole }),
      })
      if (!response.ok) throw new Error('Could not switch role')
      await refreshProfile()
      router.push(ROLE_HOME_ROUTE[nextRole])
    } finally {
      setSwitchingRole(false)
    }
  }

  return (
    <nav className="sticky top-0 z-40 border-b border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1720px] items-center justify-between gap-6 px-6 sm:px-8 lg:px-12">
        <div className="flex min-w-0 items-center gap-8">
          <Link href="/" prefetch={false} className="shrink-0 text-3xl font-black leading-none tracking-normal text-[#0e0f0c]">
            TriEval
          </Link>

          <div className="hidden min-w-0 items-center gap-2 overflow-x-auto lg:flex">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`whitespace-nowrap rounded-full px-5 py-3 text-sm font-black transition ${
                  isActive(item.href)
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
              {profile && profile.role !== 'super_admin' && profile.roles.length > 1 ? (
                <select
                  value={contextualRole}
                  onChange={(event) => void handleRoleSwitch(event.target.value as AppRole)}
                  disabled={switchingRole}
                  className="hidden h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c] shadow-[rgba(14,15,12,0.04)_0_8px_24px] md:block"
                  aria-label="Switch active role"
                >
                  {profile.roles.map((role) => (
                    <option key={role} value={role}>
                      {role === 'team_admin' || role === 'admin'
                        ? 'Team Admin'
                        : role.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                    </option>
                  ))}
                </select>
              ) : null}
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
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={`rounded-[18px] px-4 py-3 text-sm font-black transition ${
                    isActive(item.href)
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
