'use client'

import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
import { ArrowRight, LogOut } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
import { isPublicAuthRoute } from '@/lib/auth'

export function Navigation() {
  const router = useRouter()
  const pathname = usePathname()
  const { loading, user, profile } = useAuth()

  if (isPublicAuthRoute(pathname)) {
    return null
  }

  const adminNavItems = [
    { href: '/upload', label: 'Upload' },
    { href: '/admin/comparison-groups', label: 'Comparisons' },
    { href: '/submissions', label: 'Submissions' },
    { href: '/admin/human-assignments', label: 'Human Assign' },
    { href: '/shortlist', label: 'Shortlist' },
    { href: '/analytics', label: 'Analytics' },
    { href: '/settings/evaluation', label: 'Settings' },
    { href: '/admin/judges', label: 'Judges' },
  ] as const

  const evaluatorNavItems = [
    { href: '/evaluator', label: 'Evaluator Home' },
  ] as const

  const entrepreneurNavItems = [
    { href: '/entrepreneur', label: 'Entrepreneur Home' },
    { href: '/entrepreneur/new-request', label: 'New Request' },
    { href: '/entrepreneur/submissions', label: 'My Submissions' },
  ] as const

  const navItems =
    profile?.role === 'admin'
      ? adminNavItems
      : profile?.role === 'evaluator'
        ? evaluatorNavItems
        : profile?.role === 'entrepreneur'
          ? entrepreneurNavItems
          : []

  const userLabel = profile?.full_name || user?.email || 'User'

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`)

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
  }

  return (
    <nav className="sticky top-0 z-40 border-b border-[rgba(14,15,12,0.12)] bg-[#fbfcf8]/92 backdrop-blur-xl">
      <div className="mx-auto w-full max-w-[1500px] px-4 sm:px-6">
        <div className="flex min-h-20 items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-5">
            <Link href="/" className="flex min-w-0 items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-[#9fe870] text-base font-black text-[#163300]">
                T
              </div>
              <div className="min-w-0">
                <div className="trieval-display text-2xl leading-none">TriEval</div>
                <div className="mt-0.5 hidden text-xs font-semibold text-[#454745] sm:block">
                  Evaluation workspace
                </div>
              </div>
              <Badge variant="secondary" className="hidden text-[11px] md:inline-flex">
                Demo
              </Badge>
            </Link>

            <div className="hidden min-w-0 items-center gap-1 overflow-x-auto lg:flex">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-all hover:scale-[1.03] ${
                    isActive(item.href)
                      ? 'bg-[#0e0f0c] text-white'
                      : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {loading ? (
              <span className="text-sm font-semibold text-[#454745]">Loading...</span>
            ) : user ? (
              <>
                <Badge variant="outline" className="hidden md:inline-flex capitalize">
                  {profile?.role || 'role-pending'}
                </Badge>
                <span className="hidden max-w-[220px] truncate text-sm font-semibold text-[#454745] xl:inline">
                  {userLabel}
                </span>
                <Button variant="outline" size="sm" onClick={handleSignOut}>
                  <LogOut className="size-4" />
                  <span className="hidden sm:inline">Logout</span>
                </Button>
              </>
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
      </div>
    </nav>
  )
}
