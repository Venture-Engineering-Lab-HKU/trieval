'use client'

import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { ArrowRight, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
import { isPublicAuthRoute } from '@/lib/auth'
import { InlineLoader } from '@/components/page-loader'

export function Navigation() {
  const router = useRouter()
  const pathname = usePathname()
  const { loading, user, profile } = useAuth()

  if (isPublicAuthRoute(pathname)) {
    return null
  }

  // ── Super Admin: full platform access + cohort management ──────────────────
  const superAdminNavItems = [
    { href: '/upload', label: 'Upload' },
    { href: '/submissions', label: 'Submissions' },
    { href: '/admin/teams', label: 'Teams' },              // NEW
    { href: '/admin/comparison-groups', label: 'Review Groups' },
    { href: '/admin/users', label: 'Users' },
    { href: '/admin/judges', label: 'Judges' },
    { href: '/admin/human-assignments', label: 'Human Review' },
    { href: '/analytics', label: 'Analytics' },
    { href: '/settings/evaluation', label: 'Settings' },
    { href: '/shortlist', label: 'Shortlist' },
  ] as const

  // ── Admin (Program Lead): cohort-scoped workspace ───────────────────────────
  const adminNavItems = [
    { href: '/team-admin', label: 'Dashboard' },
    { href: '/team-admin/members', label: 'My Team' },
    { href: '/team-admin/submissions', label: 'Submissions' },
    { href: '/team-admin/review-groups', label: 'Review Groups' },
    { href: '/team-admin/human-assignments', label: 'Human Review' },
    { href: '/team-admin/analytics', label: 'Analytics' },
    { href: '/team-admin/settings', label: 'Settings' },
    { href: '/team-admin/shortlist', label: 'Shortlist' },
  ] as const

  // ── Evaluator ────────────────────────────────────────────────────────────────
  const evaluatorNavItems = [
    { href: '/evaluator', label: 'Reviews' },
  ] as const

  // ── Entrepreneur ─────────────────────────────────────────────────────────────
  const entrepreneurNavItems = [
    { href: '/entrepreneur', label: 'Workspace' },
    { href: '/entrepreneur/submissions', label: 'Submissions' },
    { href: '/entrepreneur/analytics', label: 'Analytics' },
    { href: '/entrepreneur/settings', label: 'Settings' },
    { href: '/entrepreneur/new-request', label: 'New Submission' },
  ] as const

  const navItems =
    profile?.role === 'super_admin'
      ? superAdminNavItems
      : profile?.role === 'admin'
        ? adminNavItems
        : profile?.role === 'evaluator'
          ? evaluatorNavItems
          : profile?.role === 'entrepreneur'
            ? entrepreneurNavItems
            : []


  const userLabel = user?.email || profile?.full_name || 'Account'

  const isActive = (href: string) => {
    if (href === '/entrepreneur' || href === '/evaluator' || href === '/admin') {
      return pathname === href
    }

    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
  }

  return (
    <nav className="sticky top-0 z-40 border-b border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1720px] items-center justify-between gap-6 px-6 sm:px-8 lg:px-12">
        <div className="flex min-w-0 items-center gap-8">
          <Link href="/" className="shrink-0 text-3xl font-black leading-none tracking-normal text-[#0e0f0c]">
            TriEval
          </Link>

          <div className="hidden min-w-0 items-center gap-2 overflow-x-auto lg:flex">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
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
    </nav>
  )
}
