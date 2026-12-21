'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import { useAuth } from '@/components/layout/auth-provider'
import { PageFrame } from '@/components/layout/page-frame'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { authFetch } from '@/lib/api-client'
import { filterPersonalReviews, personalReviewTeamName, summarizePersonalReviews, type PersonalReviewFilter } from '@/lib/workspace/reviews/personal-review-model'
import { cn } from '@/lib/utils'

type EvaluatorAssignment = {
  assignment_id: string
  deck_id: string
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
  assigned_at?: string
  decks:
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }
    | {
        deck_id: string
        version: 'before' | 'after'
        status: string
        file_url?: string
        requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
        teams: { team_name: string } | { team_name: string }[]
      }[]
}

export default function EvaluatorPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [assignments, setAssignments] = useState<EvaluatorAssignment[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PersonalReviewFilter>('todo')

  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadIndex, setReloadIndex] = useState(0)

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }

    let cancelled = false
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const response = await authFetch('/api/user/review-assignments')
        if (!response.ok) throw new Error('Failed to load assignments')
        const payload = await response.json()
        if (!Array.isArray(payload.data)) throw new Error('Invalid assignment response')
        if (!cancelled) setAssignments(payload.data)
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Failed to load assignments')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [authLoading, router, user, reloadIndex])

  const stats = useMemo(() => summarizePersonalReviews(assignments), [assignments])
  const filteredAssignments = useMemo(() => filterPersonalReviews(assignments, query, filter), [assignments, query, filter])

  if (!authLoading && !user) return null
  const pending = authLoading || loading
  const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-bold leading-4 text-muted-foreground'
  const td = 'px-3 py-3.5 align-middle text-sm'
  const filters: Array<{ value: PersonalReviewFilter; label: string; count: number }> = [{ value: 'todo', label: 'To do', count: stats.todo }, { value: 'submitted', label: 'Done', count: stats.submitted }]

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      <header>
        <h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Reviews</h1>
        <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">Decks you were asked to score by hand, across every team.</p>
      </header>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show reviews" className="flex flex-wrap gap-1.5">
          {filters.map(option => (
            <button key={option.value} type="button" aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}
              className={cn('h-9 rounded-full px-3.5 text-[0.8125rem] font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', filter === option.value ? 'bg-foreground text-background' : 'bg-muted text-foreground hover:bg-neutral-surface')}>
              {option.label} {pending || loadError ? null : <span className="opacity-75">{option.count}</span>}
            </button>
          ))}
        </div>
        {assignments.length > 6 ? (
          <div className="flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <Input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search assigned reviews" placeholder="Search reviews" className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
          </div>
        ) : null}
      </div>

      <h2 className="sr-only">Assigned reviews</h2>
      {loadError ? (
        <div role="alert" className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-5">
          <div><p className="text-sm font-bold">Could not load your reviews</p><p className="mt-0.5 text-[0.8125rem] font-semibold text-muted-foreground">This does not mean you have none. Check your connection.</p></div>
          <Button type="button" variant="outline" className="h-10 font-bold" onClick={() => setReloadIndex(value => value + 1)}>Try again</Button>
        </div>
      ) : (
        <section aria-label="Assigned reviews" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-3 py-1.5">
          {pending ? (
            <div role="status" aria-label="Loading your reviews" className="px-3">
              {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center gap-6 border-b border-border py-4.5 last:border-b-0"><Skeleton className="h-3.5 flex-[3]" /><Skeleton className="h-3.5 flex-[2]" /><Skeleton className="h-9 w-28" /></div>)}
            </div>
          ) : assignments.length === 0 ? (
            <p className="px-3 py-4.5 text-sm font-semibold text-muted-foreground">No one has asked you to score a deck yet.</p>
          ) : filteredAssignments.length === 0 ? (
            <p className="px-3 py-4.5 text-sm font-semibold text-muted-foreground">{filter === 'todo' && !query.trim() ? 'Nothing left to score.' : 'No reviews match this search or filter.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] border-separate border-spacing-0">
                <caption className="sr-only">Decks you were asked to score</caption>
                <thead><tr><th scope="col" className={th}>Deck</th><th scope="col" className={th}>Panel</th><th scope="col" className={th}>Asked</th><th scope="col" className={th}><span className="sr-only">Action</span></th></tr></thead>
                <tbody>
                  {filteredAssignments.map((assignment, index) => {
                    const edge = index === filteredAssignments.length - 1 ? '' : 'border-b border-border'
                    const done = assignment.status === 'completed'
                    return (
                      <tr key={assignment.assignment_id}>
                        <th scope="row" className={`${td} ${edge} break-words text-left font-bold`}>{personalReviewTeamName(assignment)}</th>
                        <td className={`${td} ${edge} break-words`}>{assignment.panel_name || 'Human panel'}</td>
                        <td className={`${td} ${edge} whitespace-nowrap`}>{assignment.assigned_at ? new Date(assignment.assigned_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '–'}</td>
                        <td className={`${td} ${edge} text-right`}>
                          <Button asChild variant={done ? 'outline' : 'default'} className={cn('h-9 px-4', done && 'font-bold')}>
                            <Link href={`/user/reviews/${assignment.assignment_id}`}>{done ? 'View' : assignment.status === 'evaluating' ? 'Continue' : 'Start review'}</Link>
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      <p className="text-[0.8125rem] font-semibold leading-5 text-muted-foreground">Reviews shows in the menu once someone has asked you to judge. Managing a team? See <Link href="/user/human-review" className="font-bold text-foreground underline underline-offset-[3px]">requests for people to score a deck</Link>.</p>
    </PageFrame>
  )
}
