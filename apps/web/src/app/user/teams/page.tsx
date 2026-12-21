'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, Plus } from 'lucide-react'
import { PageFrame } from '@/components/layout/page-frame'
import { TeamDataError } from '@/components/teams/workspace/team-workspace-ui'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/components/layout/auth-provider'
import { fetchUserTeamCohorts, type UserTeamCohortRow } from '@/lib/workspace/user-team-cohorts-client'
import { teamWindow } from '@/lib/workspace/dashboard/dashboard-model'
import { filterTeamDirectory, summarizeTeamDirectory, teamDirectoryRole, type TeamDirectoryFilter } from '@/lib/workspace/teams/team-directory-model'
import { PillFilter } from '@/components/ui/pill-filter'
import { SearchBox } from '@/components/ui/search-box'


export default function UserTeamsPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [cohorts, setCohorts] = useState<UserTeamCohortRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TeamDirectoryFilter>('all')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setCohorts(await fetchUserTeamCohorts())
    } catch (error) {
      console.error(error)
      setLoadError(error instanceof Error ? error.message : 'Teams could not be loaded')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }
    void load()
  }, [authLoading, load, router, user])

  const totals = useMemo(() => summarizeTeamDirectory(cohorts), [cohorts])
  const visibleTeams = useMemo(() => filterTeamDirectory(cohorts, query, filter), [cohorts, filter, query])
  // Set after mount so "closes in 3 days" is the browser's date, not the server's.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => { setNow(new Date()) }, [])

  if (!authLoading && !user) return null
  const pending = authLoading || loading
  const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-bold leading-4 text-muted-foreground'
  const td = 'px-3 py-3.5 align-middle text-sm'
  const filters: Array<{ value: TeamDirectoryFilter; label: string; count: number }> = [
    { value: 'all', label: 'All', count: totals.all }, { value: 'manager', label: 'I manage', count: totals.manager }, { value: 'member', label: 'I joined', count: totals.member },
  ]

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Teams</h1>
        <Button asChild className="h-10"><Link href="/user/teams/new"><Plus className="size-4" />New team</Link></Button>
      </header>

      {loadError ? <TeamDataError message={cohorts.length ? `${loadError}. Previously loaded teams may be out of date.` : loadError} onRetry={() => void load()} /> : null}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <PillFilter label="Show teams" value={filter} onChange={setFilter} options={filters.map(option => pending || loadError ? { value: option.value, label: option.label } : option)} />
        <SearchBox label="Search teams" placeholder="Search teams" value={query} onChange={setQuery} />
      </div>

      {loadError && cohorts.length === 0 ? null : (
        <section aria-label="Teams" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
          {pending ? (
            <div role="status" aria-label="Loading teams" className="px-3">
              {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[3]" /><Skeleton className="h-6 w-20 rounded-full" /><Skeleton className="h-3.5 flex-1" /><Skeleton className="h-3.5 flex-1" /></div>)}
            </div>
          ) : cohorts.length === 0 ? (
            <div className="flex flex-col items-start gap-3 px-3 py-4.5">
              <p className="text-sm font-bold leading-5">No teams yet</p>
              <p className="text-sm font-semibold leading-5 text-muted-foreground">Create a team to collect decks by link and rank them, or accept an invitation to judge in one.</p>
              <Button asChild className="h-10"><Link href="/user/teams/new"><Plus className="size-4" />New team</Link></Button>
            </div>
          ) : visibleTeams.length === 0 ? (
            <p className="px-3 py-4.5 text-sm font-semibold text-muted-foreground">No teams match this search or filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] border-separate border-spacing-0">
                <caption className="sr-only">Your teams</caption>
                <thead><tr><th scope="col" className={th}>Team</th><th scope="col" className={th}>Your role</th><th scope="col" className={`${th} text-right`}>People</th><th scope="col" className={th}>Status</th><th scope="col" className={th}><span className="sr-only">Open</span></th></tr></thead>
                <tbody>
                  {visibleTeams.map((team, index) => {
                    const edge = index === visibleTeams.length - 1 ? '' : 'border-b border-border'
                    const role = teamDirectoryRole(team)
                    const href = `/user/teams/${team.cohort_id}`
                    return (
                      <tr key={team.cohort_id}>
                        <th scope="row" className={`${td} ${edge} text-left`}><Link href={href} className="break-words font-bold hover:underline">{team.name}</Link></th>
                        <td className={`${td} ${edge}`}><Badge variant={team.can_manage ? 'secondary' : 'neutral'} className="font-extrabold">{role}</Badge></td>
                        <td className={`${td} ${edge} text-right tabular-nums`}>{team.member_count ?? '–'}</td>
                        <td className={`${td} ${edge} whitespace-nowrap`}>{now ? teamWindow(team, now).label : ''}</td>
                        <td className={`${td} ${edge} text-right`}><Link href={href} aria-label={`Open ${team.name}`} className="inline-grid size-11 place-items-center rounded-[var(--radius-control)] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ArrowRight className="size-[1.0625rem]" /></Link></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </PageFrame>
  )
}
