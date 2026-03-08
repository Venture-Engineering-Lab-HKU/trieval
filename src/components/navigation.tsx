'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Badge } from '@/components/ui/badge'

export function Navigation() {
  const pathname = usePathname()

  const navItems = [
    { href: '/upload', label: 'Upload Deck' },
    { href: '/submissions', label: 'Submissions' },
    { href: '/shortlist', label: 'Shortlist' },
    { href: '/analytics', label: 'Analytics' },
    { href: '/settings/evaluation', label: 'Settings' },
    { href: '/admin/judges', label: 'Judge Admin' },
  ]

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
        </div>
      </div>
    </nav>
  )
}
