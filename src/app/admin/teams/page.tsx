'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Plus, Search, Archive, ExternalLink, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { PageLoader } from '@/components/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import type { Cohort, ProgramType } from '@/lib/types'

const PROGRAM_TYPE_LABELS: Record<ProgramType, string> = {
  incubator: 'Incubator',
  course: 'Course',
  accelerator: 'Accelerator',
  competition: 'Competition',
  other: 'Other',
}

const PROGRAM_TYPE_COLORS: Record<ProgramType, string> = {
  incubator: 'bg-blue-50 text-blue-700 border-blue-200',
  course: 'bg-purple-50 text-purple-700 border-purple-200',
  accelerator: 'bg-orange-50 text-orange-700 border-orange-200',
  competition: 'bg-pink-50 text-pink-700 border-pink-200',
  other: 'bg-[#fbfcf8] text-[#454745] border-[rgba(14,15,12,0.12)]',
}

interface CohortRow extends Omit<Cohort, 'admin_profile'> {
  admin_profile?: { full_name: string | null; user_id: string } | null
  member_count: number
}

function StatPill({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full bg-[#fbfcf8] px-3 py-2 text-sm">
      <span className="font-black text-[#454745]">{label}</span>
      <span className="font-black text-[#0e0f0c]">{value}</span>
    </div>
  )
}

export default function TeamsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [cohorts, setCohorts] = useState<CohortRow[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived' | 'all'>('active')
  const [archiving, setArchiving] = useState<string | null>(null)

  const fetchCohorts = useCallback(async () => {
    setLoading(true)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) return

      const res = await fetch(`/api/cohorts?status=${statusFilter}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        toast.error('Failed to load teams')
        return
      }
      const { cohorts: data } = await res.json()
      setCohorts(data ?? [])
    } finally {
      setLoading(false)
    }
  }, [statusFilter])

  useEffect(() => {
    if (!authorized) return
    void fetchCohorts()
  }, [authorized, fetchCohorts])

  const handleArchive = async (cohortId: string, name: string) => {
    if (!confirm(`Archive "${name}"? It will become read-only.`)) return
    setArchiving(cohortId)
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      const res = await fetch(`/api/cohorts/${cohortId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        toast.error('Failed to archive team')
        return
      }
      toast.success(`"${name}" archived`)
      await fetchCohorts()
    } finally {
      setArchiving(null)
    }
  }

  const filteredCohorts = cohorts.filter((c) => {
    const q = searchTerm.toLowerCase()
    if (!q) return true
    return (
      c.name.toLowerCase().includes(q) ||
      (c.description ?? '').toLowerCase().includes(q) ||
      (c.admin_profile?.full_name ?? '').toLowerCase().includes(q)
    )
  })

  const stats = {
    total: cohorts.length,
    active: cohorts.filter((c) => c.status === 'active').length,
    totalMembers: cohorts.reduce((sum, c) => sum + (c.member_count ?? 0), 0),
    types: new Set(cohorts.map((c) => c.program_type).filter(Boolean)).size,
  }

  if (checking) return <PageLoader label="Opening Teams" />
  if (!authorized) return null

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-4 py-4 text-[#0e0f0c] sm:px-6 lg:px-8">
      <main className="mx-auto w-full max-w-[1760px] space-y-4">

        {/* Header card */}
        <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
          <div className="grid gap-4 xl:grid-cols-[minmax(200px,0.7fr)_minmax(300px,1fr)_auto] xl:items-center">
            <div>
              <p className="text-xs font-black uppercase text-[#454745]">Super Admin</p>
              <h1 className="mt-1 text-3xl font-black leading-none">Teams</h1>
            </div>
            <div className="relative">
              <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
              <Input
                placeholder="Search teams, leads…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-12 rounded-full pl-11 font-semibold"
                id="teams-search"
              />
            </div>
            <Link href="/admin/teams/new">
              <Button className="h-12 rounded-full px-5 font-black">
                <Plus className="size-4" />
                New team
              </Button>
            </Link>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="flex gap-2">
              {(['active', 'archived', 'all'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`rounded-full px-4 py-2 text-sm font-black transition ${
                    statusFilter === s
                      ? 'bg-[#0e0f0c] text-white'
                      : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5]'
                  }`}
                >
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 ml-auto">
              <StatPill label="Teams" value={stats.total} />
              <StatPill label="Active" value={stats.active} />
              <StatPill label="Members" value={stats.totalMembers} />
              <StatPill label="Program types" value={stats.types} />
            </div>
          </div>
        </section>

        {/* Table / list */}
        <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white overflow-hidden">
          {loading ? (
            <div className="grid min-h-[320px] place-items-center">
              <p className="text-sm font-semibold text-[#454745]">Loading teams…</p>
            </div>
          ) : filteredCohorts.length === 0 ? (
            <div className="grid min-h-[320px] place-items-center px-6 text-center">
              <div>
                <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-[#e2f6d5]">
                  <Users className="size-7 text-[#163300]" />
                </div>
                <h2 className="text-xl font-black">
                  {searchTerm ? 'No teams match your search' : 'No teams yet'}
                </h2>
                <p className="mt-2 text-sm font-semibold text-[#454745]">
                  {searchTerm
                    ? 'Try a different search term.'
                    : 'Create your first team to start organising your programs.'}
                </p>
                {!searchTerm && (
                  <Link href="/admin/teams/new" className="mt-5 inline-block">
                    <Button className="rounded-full font-black">
                      <Plus className="size-4" />
                      Create first team
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[rgba(14,15,12,0.08)]">
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Team</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Type</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Program Lead</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Members</th>
                    <th className="px-6 py-4 text-left text-xs font-black uppercase text-[#454745]">Status</th>
                    <th className="px-6 py-4 text-right text-xs font-black uppercase text-[#454745]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(14,15,12,0.06)]">
                  {filteredCohorts.map((cohort) => (
                    <tr key={cohort.cohort_id} className="group transition hover:bg-[#fbfcf8]">
                      <td className="px-6 py-4">
                        <div className="font-black">{cohort.name}</div>
                        {cohort.description && (
                          <div className="mt-0.5 max-w-xs truncate text-xs font-semibold text-[#454745]">
                            {cohort.description}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {cohort.program_type ? (
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-black ${
                              PROGRAM_TYPE_COLORS[cohort.program_type]
                            }`}
                          >
                            {PROGRAM_TYPE_LABELS[cohort.program_type]}
                          </span>
                        ) : (
                          <span className="text-xs text-[#454745]">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-semibold">
                          {cohort.admin_profile?.full_name ?? (
                            <span className="text-[#454745]">Unassigned</span>
                          )}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 font-black">
                          <Users className="size-3.5 text-[#454745]" />
                          {cohort.member_count ?? 0}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <Badge
                          variant={cohort.status === 'active' ? 'default' : 'secondary'}
                          className="rounded-full px-2.5 py-1 font-black"
                        >
                          {cohort.status}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <Link href={`/admin/teams/${cohort.cohort_id}`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="rounded-full font-black"
                              aria-label={`Open ${cohort.name}`}
                            >
                              <ExternalLink className="size-3.5" />
                              Open
                            </Button>
                          </Link>
                          {cohort.status === 'active' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={archiving === cohort.cohort_id}
                              onClick={() => handleArchive(cohort.cohort_id, cohort.name)}
                              className="rounded-full font-black text-[#454745] hover:bg-red-50 hover:text-red-600"
                              aria-label={`Archive ${cohort.name}`}
                            >
                              <Archive className="size-3.5" />
                              {archiving === cohort.cohort_id ? '…' : 'Archive'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
