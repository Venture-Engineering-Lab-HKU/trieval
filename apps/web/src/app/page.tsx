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

  if (loading) return <PageLoader label="Opening TriEval" />
  const signedIn = Boolean(user && dashboardHref)

  return (
    <section aria-labelledby="landing-title" className="trieval-landing min-h-[100svh] bg-background px-6 py-7 text-foreground sm:px-10 lg:px-12">
      <header><Link href="/" className="text-xl font-black tracking-[-0.04em]">TriEval</Link></header>
      <div className="mx-auto grid min-h-[calc(100svh-5rem)] max-w-[90rem] items-center gap-12 py-12 lg:grid-cols-[minmax(0,0.54fr)_minmax(28rem,0.46fr)] lg:gap-16">
        <div className="min-w-0">
          <h1 id="landing-title" className="trieval-display text-[clamp(3.6rem,7.2vw,7.8rem)]">
            Every score.<br />Backed by<br />evidence.
          </h1>
          <p className="mt-7 max-w-xl text-base leading-7 text-foreground sm:text-lg">Evaluate documents, images, and video with your rubric. Bring automated and human reviews together.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild className="h-12 rounded-[0.55rem] px-5">
              <Link href={signedIn && dashboardHref ? dashboardHref : '/auth/signup'}>{signedIn ? 'Open workspace' : 'Start an evaluation'}<ArrowRight className="size-4" /></Link>
            </Button>
            {!signedIn ? <Button asChild variant="outline" className="h-12 rounded-[0.55rem] px-5"><Link href="/auth/login">Sign in</Link></Button> : null}
          </div>
          <ol aria-label="Evaluation workflow" className="mt-10 flex max-w-md items-center gap-5 border-t border-border pt-5 text-xs font-bold">
            {['Upload', 'Review', 'Decide'].map((step, index) => <li key={step} className="flex items-center gap-5">{index > 0 ? <ArrowRight className="size-3 text-muted-foreground" /> : null}{step}</li>)}
          </ol>
        </div>
        <aside aria-label="Example evaluation" className="min-w-0">
          <p className="mb-3 text-xs text-muted-foreground">Example evaluation</p>
          <h2 className="mb-5 text-2xl font-black tracking-[-0.04em]">From score to source</h2>
          <EvidencePreview />
        </aside>
      </div>
    </section>
  )
}
