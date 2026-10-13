'use client'

import Link from 'next/link'
import { ArrowRight, FileText, Layers3 } from 'lucide-react'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { ROLE_HOME_ROUTE } from '@/lib/auth'

export default function HomePage() {
  const { loading, user, profile } = useAuth()
  const dashboardHref = profile?.role === 'super_admin'
    ? ROLE_HOME_ROUTE.super_admin
    : profile?.active_role
      ? ROLE_HOME_ROUTE[profile.active_role]
      : profile?.role
        ? ROLE_HOME_ROUTE[profile.role]
        : null

  if (loading) {
    return <PageLoader label="Opening TriEval" />
  }

  const signedIn = Boolean(user && dashboardHref)

  return (
    <section
      aria-labelledby="landing-title"
      className="trieval-landing grid min-h-[100svh] min-w-0 bg-background text-foreground xl:grid-cols-[minmax(0,58%)_minmax(0,42%)]"
    >
      <div className="flex min-w-0 flex-col px-6 py-6 sm:px-10 xl:px-14 2xl:px-20">
        <header>
          <Link href="/" className="inline-block text-3xl font-bold leading-none tracking-tight">
            TriEval
          </Link>
        </header>

        <div className="flex flex-1 items-center py-14 sm:py-16 xl:py-20">
          <div className="w-full min-w-0 max-w-[var(--width-reading)]">
            <h1 id="landing-title" className="trieval-display text-[clamp(2.5rem,7vw,8rem)]">
              <span className="block">Every score.</span>{' '}
              <span className="block">Backed by</span>{' '}
              <span className="block">evidence.</span>
            </h1>

            <p className="mt-7 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg 2xl:text-xl">
              Evaluate documents, images, and video with your rubric.
              Bring automated and human reviews together.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="max-w-full whitespace-normal rounded-full text-foreground motion-safe:transition-transform motion-safe:hover:scale-105 motion-safe:active:scale-95">
                <Link href={signedIn && dashboardHref ? dashboardHref : '/auth/signup'}>
                  {signedIn ? 'Open workspace' : 'Start an evaluation'}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </Button>
              {!signedIn && (
                <Button asChild variant="outline" size="lg" className="rounded-full">
                  <Link href="/auth/login">Sign in</Link>
                </Button>
              )}
            </div>

            <ol aria-label="Evaluation workflow" className="mt-10 flex max-w-xl items-center justify-between gap-3 border-t border-border pt-6 text-sm font-medium sm:mt-12 sm:justify-start sm:gap-8 sm:text-base">
              {['Upload', 'Review', 'Decide'].map((step, index) => (
                <li key={step} className="flex items-center gap-3 sm:gap-8">
                  {index > 0 && <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <aside aria-label="Example evaluation report" className="flex min-w-0 items-center justify-center overflow-hidden bg-foreground px-8 py-20 sm:px-16 sm:py-24 xl:px-12 2xl:px-20">
        <EvaluationReportPreview />
      </aside>
    </section>
  )
}

function EvaluationReportPreview() {
  return (
    <div className="relative isolate w-full min-w-0 max-w-[var(--width-form)]">
      <Card className="relative min-h-[30rem] w-full min-w-0 gap-0 border-0 py-0 sm:min-h-[35rem]">
        <CardHeader className="gap-3 p-6 pb-8 sm:p-10 sm:pb-10">
          <p className="text-sm text-muted-foreground">Example evaluation</p>
          <h2 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
            From score to source
          </h2>
        </CardHeader>

        <CardContent className="px-6 pb-8 sm:px-10">
          <dl className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-t border-border pt-8">
            <dt className="text-sm font-medium text-muted-foreground sm:text-base">Evidence quality</dt>
            <dd className="text-4xl font-semibold tracking-tight tabular-nums text-foreground sm:text-5xl">
              8.7 <span className="text-base font-normal text-muted-foreground">/ 10</span>
            </dd>
          </dl>

          <blockquote className="mt-8 border-l-2 border-primary pl-4 text-lg leading-relaxed text-muted-foreground sm:mt-10 sm:text-xl">
            “A clear problem, backed by customer research.”
          </blockquote>

          <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
            <FileText aria-hidden="true" className="size-5 shrink-0 text-foreground" />
            Submission · Page 4
          </p>
        </CardContent>

        <CardFooter className="mt-auto px-6 pb-6 sm:px-10 sm:pb-10">
          <p className="flex w-full items-center gap-3 border-t border-border pt-6 text-sm font-medium text-foreground sm:text-base">
            <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary">
              <Layers3 aria-hidden="true" className="size-5" />
            </span>
            Ready for review
          </p>
        </CardFooter>
      </Card>
    </div>
  )
}
