'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { EvidencePreview } from '@/components/marketing/evidence-preview'
import { Button } from '@/components/ui/button'
import { ROLE_HOME_ROUTE } from '@/lib/auth'

export default function HomePage() {
  const { loading, user, profile } = useAuth()
  const dashboardHref = profile?.role === 'super_admin'
    ? ROLE_HOME_ROUTE.super_admin
    : profile?.active_role
      ? ROLE_HOME_ROUTE[profile.active_role]
      : profile?.role ? ROLE_HOME_ROUTE[profile.role] : null

  if (loading) return <PageLoader variant="screen" label="Opening TriEval" />
  const signedIn = Boolean(user && dashboardHref)

  return (
    <section aria-labelledby="landing-title" className="trieval-landing relative min-h-[100svh] overflow-hidden bg-background text-foreground lg:grid lg:h-[100svh] lg:grid-cols-[minmax(0,1fr)_40rem]">
      <div className="relative z-10 flex min-w-0 flex-col px-6 py-7 sm:px-10 lg:px-0 lg:pb-11 lg:pl-14 lg:pt-9">
        <header><Link href="/" className="text-[1.875rem] font-black leading-none tracking-[-0.01em]">TriEval</Link></header>
        <div className="flex flex-1 flex-col justify-center py-12 lg:py-0">
          <h1 id="landing-title" className="trieval-display text-[clamp(3.6rem,9vw,7.25rem)] lg:text-[min(7.25rem,6.4vw,11.5svh)] lg:leading-[0.92] lg:tracking-[-0.055em]">
            Every score.<br />Backed by<br />evidence.
          </h1>
          <p className="mt-[1.875rem] max-w-[32.5rem] text-lg font-semibold leading-[1.875rem] text-muted-foreground lg:text-xl">Evaluate documents, images, and video with your rubric. Bring automated and human reviews together.</p>
          <div className="mt-[2.125rem] flex flex-wrap gap-3">
            <Button asChild className="h-14 rounded-[0.875rem] px-6 text-[1.0625rem] font-extrabold transition-transform hover:scale-[1.04]">
              <Link href={signedIn && dashboardHref ? dashboardHref : '/auth/signup'}>{signedIn ? 'Open workspace' : 'Start an evaluation'}<ArrowRight className="size-4" /></Link>
            </Button>
            {!signedIn ? <Button asChild variant="outline" className="h-14 rounded-[0.875rem] px-6 text-[1.0625rem] font-bold"><Link href="/auth/login">Sign in</Link></Button> : null}
          </div>
          <ol aria-label="Evaluation workflow" className="mt-[2.875rem] flex max-w-[32.5rem] items-center gap-[1.375rem] border-t border-foreground/10 pt-6 text-base font-bold">
            {['Upload', 'Review', 'Decide'].map((step, index) => <li key={step} className="flex items-center gap-[1.375rem]">{index > 0 ? <ArrowRight className="size-4 text-muted-foreground" /> : null}{step}</li>)}
          </ol>
        </div>
      </div>
      <aside aria-label="Example evaluation report" className="relative hidden min-w-0 lg:block">
        <div className="absolute left-6 top-[7.125rem]">
          <p className="text-sm font-bold text-muted-foreground">Example evaluation</p>
          <h2 className="mt-1 text-[1.625rem] font-black leading-[1.875rem] tracking-[-0.02em]">From score to source</h2>
        </div>
        <div className="absolute left-6 top-[12.625rem]"><EvidencePreview /></div>
      </aside>
    </section>
  )
}
