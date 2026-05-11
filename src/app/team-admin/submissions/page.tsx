'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FileText, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'

type ReviewMode = 'ai' | 'human' | 'hybrid'

interface DeckRow {
  deck_id: string
  version: string
  branch_name?: string | null
  status: string
  requested_evaluation_mode?: ReviewMode | null
  created_at: string
  file_url?: string | null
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

export default function TeamAdminSubmissionsPage() {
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
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1440px] space-y-5">

        {/* Header */}
        <header className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-7">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-[#454745]">Program Lead</p>
              <h1 className="mt-2 text-4xl font-black leading-none md:text-5xl">Submissions</h1>
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                Cohort-scoped pitch submissions and evaluation status.
              </p>
            </div>
            <Link href="/upload">
              <Button className="h-10 rounded-full px-6 font-black">Upload PDF</Button>
            </Link>
          </div>
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            {[
              ['Submissions', summary.total],
              ['Report ready', summary.completed],
              ['In review', summary.inReview],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-[18px] bg-[#fbfcf8] px-4 py-3">
                <div className="text-xs font-black uppercase tracking-wide text-[#545752]">{label}</div>
                <div className="mt-1.5 text-2xl font-black">{value}</div>
              </div>
            ))}
          </div>
        </header>

        {/* List */}
        <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-xl font-black">
              {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
            </h2>
            <div className="flex gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search team…"
                  className="h-10 rounded-full pl-10 font-semibold"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black"
              >
                <option value="all">All status</option>
                <option value="uploaded">Ready</option>
                <option value="assigned">Queued</option>
                <option value="evaluating">Evaluating</option>
                <option value="completed">Report ready</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            {filtered.length === 0 ? (
              <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-10 text-center">
                <FileText className="mx-auto size-8 text-[#454745]" />
                <p className="mt-3 text-sm font-semibold text-[#454745]">
                  No submissions found.
                </p>
              </div>
            ) : (
              filtered.map((deck) => (
                <article
                  key={deck.deck_id}
                  className="grid items-center gap-3 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 transition hover:border-[#9fe870] md:grid-cols-[minmax(0,1fr)_120px_auto]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`rounded-full px-2.5 py-0.5 text-xs font-black ${statusTone(deck.status)}`}
                      >
                        {deck.status.charAt(0).toUpperCase() + deck.status.slice(1)}
                      </Badge>
                      <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 text-xs font-black">
                        {modeLabel(deck.requested_evaluation_mode)}
                      </Badge>
                    </div>
                    <div className="mt-1.5 truncate font-black">
                      {deck.teams?.team_name || 'Untitled submission'}
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[#454745]">
                      {new Date(deck.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-lg font-black">
                    {deck.average_score !== null && deck.average_score !== undefined
                      ? deck.average_score.toFixed(1)
                      : '—'}
                  </div>
                  <div className="flex gap-1.5">
                    {deck.file_url && (
                      <Button asChild variant="outline" size="sm" className="h-8 rounded-full px-3 text-xs font-black">
                        <a href={deck.file_url} target="_blank" rel="noreferrer">Open</a>
                      </Button>
                    )}
                    <Link href={`/decks/${deck.deck_id}/results`}>
                      <Button size="sm" className="h-8 rounded-full px-3 text-xs font-black">
                        Results
                      </Button>
                    </Link>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  )
}
