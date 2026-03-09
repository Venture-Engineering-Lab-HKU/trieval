'use client'

import Link from 'next/link'
import { useRouter, usePathname } from 'next/navigation'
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
    { href: '/admin', label: 'Dashboard' },
    { href: '/upload', label: 'Upload Deck' },
    { href: '/submissions', label: 'Submissions' },
    { href: '/admin/human-assignments', label: 'Human Assign' },
    { href: '/shortlist', label: 'Shortlist' },
    { href: '/analytics', label: 'Analytics' },
    { href: '/settings/evaluation', label: 'Settings' },
    { href: '/admin/judges', label: 'Judge Admin' },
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

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.replace('/')
  }

  return (
    <nav className="border-b border-gray-200 bg-white shadow-sm">
      <div className="container mx-auto px-4">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center space-x-8">
            <Link href="/" className="flex items-center space-x-2">
              <div className="text-2xl font-bold" style={{ color: '#003135' }}>VCDeck</div>
              <Badge variant="outline" className="text-xs border-gray-300 text-gray-600">
                MVP Version
              </Badge>
            </Link>

            <div className="hidden md:flex space-x-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                    pathname === item.href
                      ? 'text-white'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  style={{
                    backgroundColor: pathname === item.href ? '#024950' : 'transparent'
                  }}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {loading ? (
              <span className="text-sm text-gray-500">Loading...</span>
            ) : user ? (
              <>
                <Badge variant="outline" className="hidden md:inline-flex">
                  {profile?.role || 'role-pending'}
                </Badge>
                <span className="hidden lg:inline text-sm text-gray-600 max-w-[220px] truncate">{userLabel}</span>
                <Button variant="outline" size="sm" onClick={handleSignOut}>
                  Logout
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
                  <Button size="sm" style={{ backgroundColor: '#024950' }}>
                    Sign Up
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
