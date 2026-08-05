'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/layout/page-loader'
import {
  SubmissionStatusBadge,
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsSection,
  SubmissionsStatsGrid,
} from '@/components/submissions/submissions-overview'

type ReviewMode = 'ai' | 'human' | 'hybrid'

interface DeckRow {
  deck_id: string
  cohort_id?: string | null
  version: string
  branch_name?: string | null
  status: string
  requested_evaluation_mode?: ReviewMode | null
  created_at: string
  file_url?: string | null
  cohort_name?: string | null
  team_name?: string | null
  teams: { team_name: string } | null
  average_score?: number | null
}

function statusTone(status: string) {
  switch (status) {
    case 'completed': return 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
    case 'evaluating':
    case 'assigned': return 'border-[#f0dda0] bg-[#fff7d6] text-[#5a4700]'
    case 'failed': return 'border-[#f4c7c7] bg-[#fde8e8] text-[#8a1f1f]'
    default: return 'border-[rgba(14,15,12,0.10)] bg-white text-[#454745]'
  }
}

function modeLabel(mode?: ReviewMode | null) {
  if (mode === 'human') return 'Human'
  if (mode === 'hybrid') return 'AI + Human'
  return 'AI'
}

function getTeamName(deck: DeckRow) {
  return deck.cohort_name || 'Unknown team'
}

function getSubmissionName(deck: DeckRow) {
  return deck.team_name || deck.teams?.team_name || deck.branch_name || deck.version || 'Untitled submission'
}

export default function UserTeamSubmissionsPage() {
  const [decks, setDecks] = useState<DeckRow[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')

  useEffect(() => { void load() }, [])

  const load = async () => {
    setLoading(true)
    try {
      const res = await authFetch('/api/decks')
      if (!res.ok) throw new Error()
      const payload = await res.json()
      // payload is array of deck rows
      const raw: DeckRow[] = Array.isArray(payload) ? payload : (payload.data ?? [])
      setDecks(raw.map((d) => ({
        ...d,
        teams: Array.isArray(d.teams) ? d.teams[0] ?? null : d.teams,
      })))
    } catch {
      toast.error('Failed to load submissions')
    } finally {
      setLoading(false)
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return decks.filter((d) => {
      const matchStatus = statusFilter === 'all' || d.status === statusFilter
      const matchQuery =
        !q ||
        d.teams?.team_name?.toLowerCase().includes(q) ||
        d.cohort_name?.toLowerCase().includes(q) ||
        d.team_name?.toLowerCase().includes(q) ||
        d.version?.toLowerCase().includes(q) ||
        d.branch_name?.toLowerCase().includes(q) ||
        d.deck_id.toLowerCase().includes(q)
      return matchStatus && matchQuery
    })
  }, [decks, query, statusFilter])

  const summary = useMemo(() => {
    const completed = decks.filter((d) => d.status === 'completed').length
    const inReview = decks.filter((d) => ['assigned', 'evaluating'].includes(d.status)).length
    return { total: decks.length, completed, inReview }
  }, [decks])

  if (loading) return <PageLoader label="Loading submissions" />

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1440px]">
      <SubmissionsHero
        eyebrow="All teams"
        title="Submissions"
        description="Submitted materials and evaluation status across your teams."
        actions={(
          <Link href="/user/new-submission">
            <Button>New submission</Button>
          </Link>
        )}
      >
        <SubmissionsStatsGrid
          items={[
            { label: 'Submissions', value: summary.total },
            { label: 'Report ready', value: summary.completed, tone: 'success' },
            { label: 'In review', value: summary.inReview },
          ]}
        />
      </SubmissionsHero>

      <SubmissionsSection
        title="Submission list"
        description={`${filtered.length} ${filtered.length === 1 ? 'result' : 'results'}`}
        actions={(
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 sm:w-auto">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search team or submission…"
                className="h-11 w-full rounded-full pl-10 font-semibold sm:w-[240px]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 min-w-0 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black sm:px-4"
            >
              <option value="all">All status</option>
              <option value="uploaded">Ready</option>
              <option value="assigned">Queued</option>
              <option value="evaluating">Evaluating</option>
              <option value="completed">Report ready</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        )}
      >

          <div className="mt-5 space-y-2">
            {filtered.length === 0 ? (
              <SubmissionsEmptyState
                title="No submissions found"
                description="No submissions match this team view right now."
              />
            ) : (
              filtered.map((deck) => (
                <article
                  key={deck.deck_id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-3.5 py-3 transition hover:border-[#9fe870] sm:px-4"
                >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SubmissionStatusBadge
                          label={deck.status.charAt(0).toUpperCase() + deck.status.slice(1)}
                          toneClassName={statusTone(deck.status)}
                        />
                      <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-xs font-black">
                        {modeLabel(deck.requested_evaluation_mode)}
                      </Badge>
                    </div>
                    <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-widest text-[#5b5e59]">
                          Team
                        </div>
                        <div className="truncate font-black">{getTeamName(deck)}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-widest text-[#5b5e59]">
                          Submission
                        </div>
                        <div className="truncate font-black">{getSubmissionName(deck)}</div>
                      </div>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#454745]">
                      <span>{new Date(deck.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-lg font-black">
                      {deck.average_score !== null && deck.average_score !== undefined
                        ? deck.average_score.toFixed(1)
                        : '—'}
                    </div>
                    <Link
                      href={deck.cohort_id
                        ? `/user/teams/${deck.cohort_id}/submissions/${deck.deck_id}`
                        : `/user/team-submissions/${deck.deck_id}`}
                      className="grid size-11 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300] transition hover:bg-[#8fe060] hover:scale-105"
                      aria-label="Open report"
                    >
                      <ArrowUpRight className="size-5" />
                    </Link>
                  </div>
                </article>
              ))
            )}
          </div>
      </SubmissionsSection>
    </SubmissionsPageShell>
  )
}
