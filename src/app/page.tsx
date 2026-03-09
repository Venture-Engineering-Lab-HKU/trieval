'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { AnimatedGridPattern } from '@/components/ui/animated-grid-pattern'
import { ROLE_HOME_ROUTE } from '@/lib/auth'
import { cn } from '@/lib/utils'

export default function HomePage() {
  const router = useRouter()
  const { loading, user, profile } = useAuth()

  useEffect(() => {
    if (loading) return
    if (user && profile?.role) {
      router.replace(ROLE_HOME_ROUTE[profile.role])
      return
    }
  }, [loading, profile?.role, router, user])

  if (loading || user) {
    return (
      <section className="flex min-h-screen items-center justify-center bg-gradient-to-b from-gray-50 to-white">
        <p className="text-sm text-[#024950]">Loading...</p>
      </section>
    )
  }

  return (
    <section className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-gray-50 to-white text-[#003135]">
      <AnimatedGridPattern
        numSquares={70}
        maxOpacity={0.22}
        duration={3}
        repeatDelay={1}
        className={cn(
          'fill-[#AFDDE5]/25 stroke-[#AFDDE5]/40',
          '[mask-image:radial-gradient(900px_circle_at_center,white,transparent)]'
        )}
      />

      <div className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center gap-6 px-6 text-center">
        <p className="inline-flex items-center rounded-full border border-[#AFDDE5] bg-white/80 px-4 py-1 text-xs font-medium uppercase tracking-[0.16em] text-[#024950]">
          MVP Prototype
        </p>

        <h1 className="max-w-3xl text-balance text-4xl font-bold tracking-tight sm:text-5xl md:text-6xl">
          VC Deck Evaluator
        </h1>

        <p className="max-w-3xl text-balance text-2xl font-semibold tracking-tight text-[#024950] sm:text-3xl">
          Unified pitch evaluation with AI and human experts
        </p>

        <p className="max-w-2xl text-pretty text-base text-[#024950]/85 sm:text-lg">
          Run submissions, assign evaluators, and review outcomes across admin, evaluator, and entrepreneur
          workflows from one platform.
        </p>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/auth/signup"
            className="inline-flex items-center gap-2 rounded-md bg-[#024950] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#003135]"
          >
            Get Started
            <ArrowRight className="h-4 w-4" />
          </Link>

          <Link
            href="/auth/login"
            className="inline-flex items-center rounded-md border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-[#003135] transition hover:bg-gray-50"
          >
            Sign In
          </Link>
        </div>
      </div>
    </section>
  )
}
