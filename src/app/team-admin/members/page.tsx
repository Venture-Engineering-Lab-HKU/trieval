'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, UserMinus, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface Member {
  member_id: string
  user_id: string
  role: 'entrepreneur' | 'evaluator'
  joined_at: string
  profiles: {
    email?: string | null
    full_name?: string | null
    organization?: string | null
    expertise?: string | null
  } | null
}

interface CohortInfo {
  cohort_id: string
  name: string
}

// Fetch the admin's cohort id from the cohort list
async function fetchMyCohort(): Promise<CohortInfo | null> {
  const res = await authFetch('/api/cohorts')
  if (!res.ok) return null
  const payload = await res.json()
  // For admin role the API should return only their cohort
  const list = payload.cohorts ?? payload.data ?? []
  return list[0] ?? null
}

export default function TeamAdminMembersPage() {
  const [cohort, setCohort] = useState<CohortInfo | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | 'entrepreneur' | 'evaluator'>('all')

  useEffect(() => {
    void load()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const c = await fetchMyCohort()
      if (!c) {
        toast.error('No cohort assigned to your account')
        setLoading(false)
        return
      }
      setCohort(c)
      const res = await authFetch(`/api/cohorts/${c.cohort_id}/members`)
      if (!res.ok) throw new Error('Failed to load members')
      const payload = await res.json()
      setMembers(payload.members ?? [])
    } catch (err) {
      console.error(err)
      toast.error('Failed to load team members')
    } finally {
      setLoading(false)
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return members.filter((m) => {
      const matchRole = roleFilter === 'all' || m.role === roleFilter
      const name = m.profiles?.full_name?.toLowerCase() ?? ''
      const email = m.profiles?.email?.toLowerCase() ?? ''
      const matchQuery = !q || name.includes(q) || email.includes(q)
      return matchRole && matchQuery
    })
  }, [members, query, roleFilter])

  const entrepreneurs = members.filter((m) => m.role === 'entrepreneur').length
  const evaluators = members.filter((m) => m.role === 'evaluator').length

  if (loading) return <PageLoader label="Loading members" />

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1440px] space-y-5">

        {/* Header */}
        <header className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-7">
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-[#454745]">Program Lead</p>
            <h1 className="mt-2 text-4xl font-black leading-none md:text-5xl">My Team</h1>
            {cohort && (
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                {cohort.name}
              </p>
            )}
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Total members', value: members.length },
              { label: 'Entrepreneurs', value: entrepreneurs },
              { label: 'Evaluators', value: evaluators },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-[20px] bg-[#fbfcf8] p-4">
                <div className="text-xs font-black uppercase tracking-wider text-[#454745]">{label}</div>
                <div className="mt-2 text-3xl font-black">{value}</div>
              </div>
            ))}
          </div>
        </header>

        {/* Members list */}
        <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          {/* Filters */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <h2 className="text-2xl font-black">Members ({filtered.length})</h2>
            <div className="flex gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#545752]" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or email…"
                  className="h-10 rounded-full pl-10 font-semibold"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
                className="h-10 rounded-full border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c]"
              >
                <option value="all">All roles</option>
                <option value="entrepreneur">Entrepreneurs</option>
                <option value="evaluator">Evaluators</option>
              </select>
            </div>
          </div>

          {/* Rows */}
          <div className="mt-5 space-y-2">
            {filtered.length === 0 ? (
              <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-10 text-center">
                <Users className="mx-auto size-8 text-[#454745]" />
                <p className="mt-3 text-sm font-semibold text-[#454745]">
                  {members.length === 0
                    ? 'No members have been added to this team yet.'
                    : 'No members match your search.'}
                </p>
              </div>
            ) : (
              filtered.map((member) => (
                <div
                  key={member.member_id}
                  className="grid items-center gap-3 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 md:grid-cols-[minmax(0,1fr)_140px_160px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-black">
                      {member.profiles?.full_name || member.profiles?.email || member.user_id}
                    </div>
                    {member.profiles?.email && member.profiles?.full_name && (
                      <div className="mt-0.5 truncate text-xs font-semibold text-[#454745]">
                        {member.profiles.email}
                      </div>
                    )}
                    {member.profiles?.organization && (
                      <div className="mt-0.5 text-xs font-semibold text-[#454745]">
                        {member.profiles.organization}
                      </div>
                    )}
                  </div>
                  <Badge
                    className={`w-fit rounded-full text-xs font-black ${
                      member.role === 'entrepreneur'
                        ? 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
                        : 'bg-[#0e0f0c] text-white hover:bg-[#0e0f0c]'
                    }`}
                  >
                    {member.role === 'entrepreneur' ? 'Entrepreneur' : 'Evaluator'}
                  </Badge>
                  <div className="text-xs font-bold text-[#454745]">
                    Joined {new Date(member.joined_at).toLocaleDateString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  )
}
