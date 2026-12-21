import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ProgressBar, ScorePill, ScoreRing } from '@/components/ui/score'
import { Skeleton } from '@/components/ui/skeleton'
import { PageFrame } from '@/components/layout/page-frame'
import { dashboardSourceLabels, type DashboardData, type DashboardRead, type DashboardReads, type DashboardSource, type TeamRow } from '@/lib/workspace/dashboard/dashboard-contracts'
import { dashboardScore, dashboardSubmissionDetail, greetingFor, teamNameFromReview, teamWindow, timeAgo, type summarizeDashboard } from '@/lib/workspace/dashboard/dashboard-model'
import { CopySubmitLinkButton } from '@/components/teams/workspace/copy-submit-link-button'
import type { TeamSpotlightRead } from '@/lib/workspace/dashboard/client/use-team-spotlight'
import { HomeBigStat, HomePanel, HomeRowLink, HomeSectionHeading, LeadingRow, NeedsRow, ScoreDeckCard } from './dashboard-cards'

// Home (owner-approved redesign, 21 December 2026): the team you manage that
// needs you most, one place to score a deck, what needs you, then your other
// teams and latest reports. Every number comes from a ready read; a read that
// is loading or failed says so instead of showing zero.

type Props = {
  data: DashboardData
  reads: DashboardReads
  stats: ReturnType<typeof summarizeDashboard>
  onRetrySource: (source: DashboardSource) => void
  /** First name for the greeting; empty while the account loads. */
  name: string
  /** Null until the browser has mounted, so the date never differs from the server's. */
  now: Date | null
  spotlightTeam: TeamRow | null
  spotlight: TeamSpotlightRead
  onRetrySpotlight: () => void
}

function Unavailable({ source, onRetry }: { source: DashboardSource; onRetry: (source: DashboardSource) => void }) {
  const label = dashboardSourceLabels[source]
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 py-3.5">
      <p className="text-sm font-semibold text-muted-foreground">Could not load {label.toLowerCase()}.</p>
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => onRetry(source)} aria-label={`Try again: ${label}`}>Try again</Button>
    </div>
  )
}

const loadingOrFailed = (read: DashboardRead<unknown>) => read.state === 'loading' || read.state === 'unavailable'

function SpotlightSkeleton({ team }: { team: TeamRow | null }) {
  return (
    <HomePanel className="flex flex-col gap-6 rounded-3xl p-7">
      <div role="status" aria-label="Loading your team" className="flex flex-col gap-6">
        <Skeleton className="h-6 w-40 rounded-full" />
        {team ? <h2 className="break-words text-[2rem] font-black leading-9 tracking-[-0.04em]">{team.name}</h2> : <Skeleton className="h-8 w-3/5" />}
        <div className="flex gap-10"><Skeleton className="h-11 w-20" /><Skeleton className="h-11 w-20" /><Skeleton className="h-11 w-20" /></div>
        <Skeleton className="h-1.5 w-full rounded-[2px]" />
        <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-full" />
        <Skeleton className="h-11 w-44" />
      </div>
    </HomePanel>
  )
}

function Spotlight({ team, spotlight, now, onRetry }: { team: TeamRow; spotlight: TeamSpotlightRead; now: Date; onRetry: () => void }) {
  const href = `/user/teams/${team.cohort_id}`
  if (spotlight.state === 'loading' || spotlight.state === 'idle') return <SpotlightSkeleton team={team} />

  const window = teamWindow(spotlight.state === 'ready' ? spotlight.value.cohort : team, now)
  const heading = (
    <>
      <div className="flex flex-wrap justify-between gap-2.5">
        <Badge variant={window.state === 'open' ? 'default' : 'neutral'} className="font-extrabold">{window.label}</Badge>
        <Badge variant="neutral" className="font-extrabold">You manage this team</Badge>
      </div>
      <h2 id="home-spotlight" className="break-words text-[2rem] font-black leading-9 tracking-[-0.04em]">{team.name}</h2>
    </>
  )

  if (spotlight.state === 'unavailable') {
    return (
      <HomePanel labelledBy="home-spotlight" className="flex flex-col gap-5.5 rounded-3xl p-7">
        {heading}
        <p role="alert" className="text-sm font-semibold text-muted-foreground">Could not load this team&apos;s leaderboard.</p>
        <div className="mt-auto flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-11 font-bold" onClick={onRetry}>Try again</Button>
          <Button asChild variant="outline" className="h-11 font-bold"><Link href={href}>Open team</Link></Button>
        </div>
      </HomePanel>
    )
  }

  const { cohort, leaderboard } = spotlight.value
  const scored = leaderboard.rows.length
  const decks = scored + leaderboard.notRanked.length
  const top = leaderboard.rows[0]?.panelScore ?? null
  const link = cohort.submit_token
    ? <CopySubmitLinkButton token={cohort.submit_token} />
    : <Button asChild variant="outline" className="h-11 font-bold"><Link href={href}>Set up the submit link</Link></Button>

  return (
    <HomePanel labelledBy="home-spotlight" className="flex flex-col gap-5.5 rounded-3xl p-7">
      {heading}
      {decks === 0 ? (
        <>
          <p className="text-[0.9375rem] font-semibold leading-6 text-muted-foreground">No decks yet. Send founders the submit link to get started.</p>
          <div className="mt-auto flex flex-wrap gap-2">{link}<Button asChild variant="outline" className="h-11 font-bold"><Link href={href}>Open team</Link></Button></div>
        </>
      ) : (
        <>
          <div className="overflow-hidden">
            <dl className="-ml-[1.4375rem] flex flex-wrap gap-y-4">
              <HomeBigStat value={decks} label={decks === 1 ? 'deck in' : 'decks in'} />
              <HomeBigStat value={scored} label="scored" />
              <HomeBigStat value={top === null ? '–' : top.toFixed(1)} label="top score" />
            </dl>
          </div>
          <ProgressBar value={scored} max={decks} label={`${scored} of ${decks} decks scored`} />
          {leaderboard.rows.length ? (
            <div>
              <p className="mb-1 text-xs font-bold text-muted-foreground">Leading now</p>
              <ol aria-label="Leading startups">
                {leaderboard.rows.slice(0, 3).map(row => <LeadingRow key={row.startupId} rank={row.rank} name={row.startup} score={<ScorePill score={row.panelScore} />} />)}
              </ol>
            </div>
          ) : null}
          <div className="mt-auto flex flex-wrap gap-2">
            <Button asChild className="h-11"><Link href={`${href}/leaderboard`}><ArrowRight className="size-4" />Open leaderboard</Link></Button>
            {link}
          </div>
        </>
      )}
    </HomePanel>
  )
}

function StartTeamCard() {
  return (
    <HomePanel labelledBy="home-spotlight" className="flex flex-col items-start gap-4 rounded-3xl p-7">
      <Badge variant="neutral" className="font-extrabold">Teams</Badge>
      <h2 id="home-spotlight" className="text-[2rem] font-black leading-9 tracking-[-0.04em]">Run a competition</h2>
      <p className="max-w-prose text-[0.9375rem] font-semibold leading-6 text-muted-foreground">Create a team and share one link. Founders send their decks, every deck is scored, and you get a leaderboard.</p>
      <Button asChild className="mt-auto h-11"><Link href="/user/teams/new">New team</Link></Button>
    </HomePanel>
  )
}

function NeedsYou({ data, reads, stats, spotlightTeam, spotlight, now, onRetrySource }: Pick<Props, 'data' | 'reads' | 'stats' | 'spotlightTeam' | 'spotlight' | 'onRetrySource'> & { now: Date }) {
  const open = (href: string, label = 'Open') => <Button asChild variant="outline" size="sm" className="h-9 px-4 font-bold"><Link href={href}>{label}</Link></Button>
  const rows: ReactNode[] = []
  const failed = data.submissions.filter(submission => submission.latest_status === 'failed')
  if (failed.length) rows.push(<NeedsRow key="failed" tone="danger" count={failed.length} title={failed.length === 1 ? 'Deck failed to score' : 'Decks failed to score'} detail={failed[0].title} action={open(`/user/submissions/${failed[0].submission_id}`)} />)
  if (spotlightTeam && spotlight.state === 'ready') {
    const teamFailed = spotlight.value.leaderboard.notRanked.filter(row => row.reason === 'failed')
    if (teamFailed.length) rows.push(<NeedsRow key="team-failed" tone="danger" count={teamFailed.length} title={teamFailed.length === 1 ? 'Deck failed in your team' : 'Decks failed in your team'} detail={teamFailed[0].startup} action={open(`/user/teams/${spotlightTeam.cohort_id}/leaderboard`)} />)
  }
  const openReviews = data.reviews.filter(review => review.status !== 'completed')
  if (stats.openReviews > 0) rows.push(<NeedsRow key="reviews" count={stats.openReviews} title={stats.openReviews === 1 ? 'Deck waiting for your score' : 'Decks waiting for your score'} detail={openReviews[0] ? teamNameFromReview(openReviews[0]) : 'You were asked to judge'} action={open('/user/reviews', 'Start')} />)
  if (data.pendingRequests.length) rows.push(<NeedsRow key="requests" count={data.pendingRequests.length} title={data.pendingRequests.length === 1 ? 'Review request waiting' : 'Review requests waiting'} detail="Someone asked for a human review" action={open('/user/human-review')} />)
  if (spotlightTeam && spotlight.state === 'ready') {
    const window = teamWindow(spotlight.value.cohort, now)
    const token = spotlight.value.cohort.submit_token
    if (window.daysLeft !== null && window.daysLeft <= 7) rows.push(<NeedsRow key="closing" count={window.daysLeft} title={window.daysLeft === 1 ? 'Day until submissions close' : 'Days until submissions close'} detail={spotlightTeam.name} action={token ? <CopySubmitLinkButton token={token} label="Copy link" size="sm" /> : open(`/user/teams/${spotlightTeam.cohort_id}`)} />)
  }
  const failedReads = (['submissions', 'reviews', 'pendingRequests'] as const).filter(source => reads[source].state === 'unavailable')
  const loading = (['submissions', 'reviews', 'pendingRequests'] as const).some(source => reads[source].state === 'loading')

  return (
    <HomePanel labelledBy="home-needs" className="px-5.5 pb-1.5 pt-5">
      <h2 id="home-needs" className="mb-0.5 text-base font-extrabold leading-5">Needs you</h2>
      {rows.length ? <ul>{rows}</ul> : null}
      {loading ? <div role="status" aria-label="Loading what needs you" className="space-y-3 py-3.5"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div> : null}
      {failedReads.map(source => <Unavailable key={source} source={source} onRetry={onRetrySource} />)}
      {!rows.length && !loading && !failedReads.length ? <p className="py-3.5 text-sm font-semibold text-muted-foreground">Nothing needs you right now.</p> : null}
    </HomePanel>
  )
}

function ListSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 border-b border-border py-4.5 last:border-b-0">
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-2.5 w-3/5" /></div>
          <Skeleton className="h-9 w-24" />
        </div>
      ))}
    </div>
  )
}

export function DashboardWorkspaceScreen({ data, reads, stats, onRetrySource, name, now, spotlightTeam, spotlight, onRetrySpotlight }: Props) {
  const teamsLoading = reads.managedTeams.state === 'loading'
  const otherManaged = data.managedTeams.filter(team => team.cohort_id !== spotlightTeam?.cohort_id)
  const managedIds = new Set(data.managedTeams.map(team => team.cohort_id))
  const joined = data.memberships.filter(team => !managedIds.has(team.team_id))
  const otherTeams = [
    ...otherManaged.map(team => ({ id: team.cohort_id, name: team.name, role: 'Manager' as const, window: now ? teamWindow(team, now) : null, people: team.member_count ?? null })),
    ...joined.map(team => ({ id: team.team_id, name: team.name, role: 'Member' as const, window: null, people: null })),
  ]
  const showOtherTeams = otherTeams.length > 0 || loadingOrFailed(reads.managedTeams) || loadingOrFailed(reads.memberships)

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header>
        {now ? <p className="text-[0.8125rem] font-bold leading-4 text-muted-foreground">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p> : <Skeleton className="h-4 w-36" />}
        <h1 className="mt-2.5 break-words text-[2rem] font-black leading-[1.08] tracking-[-0.04em] sm:text-[2.5rem]">{now ? `${greetingFor(now)}${name ? `, ${name}` : ''}` : 'Home'}</h1>
      </header>

      <div className="grid min-w-0 items-stretch gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        {teamsLoading || !now ? <SpotlightSkeleton team={null} />
          : reads.managedTeams.state === 'unavailable' ? <HomePanel className="rounded-3xl px-7 py-4"><Unavailable source="managedTeams" onRetry={onRetrySource} /></HomePanel>
          : spotlightTeam ? <Spotlight team={spotlightTeam} spotlight={spotlight} now={now} onRetry={onRetrySpotlight} />
          : <StartTeamCard />}
        <div className="grid min-w-0 content-start gap-5">
          <ScoreDeckCard />
          {now ? <NeedsYou data={data} reads={reads} stats={stats} spotlightTeam={spotlightTeam} spotlight={spotlight} now={now} onRetrySource={onRetrySource} /> : null}
        </div>
      </div>

      {showOtherTeams ? (
        <section aria-labelledby="home-teams" className="space-y-3.5">
          <HomeSectionHeading id="home-teams" title={spotlightTeam ? 'Your other teams' : 'Your teams'} href="/user/teams" linkLabel="All teams" />
          <HomePanel className="px-6 py-1.5">
            {reads.managedTeams.state === 'loading' || reads.memberships.state === 'loading' ? <ListSkeleton label="Loading your teams" rows={2} /> : null}
            {otherTeams.slice(0, 4).map(team => (
              <HomeRowLink key={`${team.role}:${team.id}`} href={`/user/teams/${team.id}`}
                title={<><span className="break-words">{team.name}</span><Badge variant={team.role === 'Manager' ? 'secondary' : 'neutral'} className="font-extrabold">{team.role}</Badge></>}
                middle={team.window ? team.window.label : undefined}
                right={team.people === null ? undefined : `${team.people} ${team.people === 1 ? 'person' : 'people'}`} />
            ))}
            {reads.managedTeams.state === 'unavailable' && spotlightTeam ? <Unavailable source="managedTeams" onRetry={onRetrySource} /> : null}
            {reads.memberships.state === 'unavailable' ? <Unavailable source="memberships" onRetry={onRetrySource} /> : null}
          </HomePanel>
        </section>
      ) : null}

      <section aria-labelledby="home-reports" className="space-y-3.5">
        <HomeSectionHeading id="home-reports" title="Latest reports" href="/user/submissions" linkLabel="All submissions" />
        <HomePanel className="px-6 py-1.5">
          {reads.submissions.state === 'loading' ? <ListSkeleton label="Loading your reports" />
            : reads.submissions.state === 'unavailable' ? <Unavailable source="submissions" onRetry={onRetrySource} />
            : data.submissions.length ? data.submissions.slice(0, 4).map(submission => (
              <HomeRowLink key={submission.submission_id} href={`/user/submissions/${submission.submission_id}`}
                lead={submission.latest_score === null
                  ? <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full border-[0.3125rem] border-neutral-surface text-base font-black text-muted-foreground">–</span>
                  : <ScoreRing score={dashboardScore(submission.latest_score)} label="Panel score" />}
                title={<span className="break-words">{submission.title}</span>}
                detail={dashboardSubmissionDetail(submission)}
                right={now ? timeAgo(submission.updated_at, now) : undefined} />
            ))
            : <p className="py-4.5 text-sm font-semibold text-muted-foreground">No reports yet. Score a deck to get your first one.</p>}
        </HomePanel>
      </section>
    </PageFrame>
  )
}
