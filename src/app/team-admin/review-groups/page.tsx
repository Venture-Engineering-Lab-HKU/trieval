'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Layers, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { authFetch } from '@/lib/api-client'
import { PageLoader } from '@/components/page-loader'

interface GroupRow {
  group_id: string
  name: string
  track: string
  status: 'draft' | 'running' | 'completed' | 'failed'
  created_at: string
  totals?: {
    total_decks: number
    completed: number
  }
}

function statusTone(status: string) {
  switch (status) {
    case 'completed': return 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
    case 'running': return 'border-[#f0dda0] bg-[#fff7d6] text-[#5a4700]'
    case 'failed': return 'border-[#f4c7c7] bg-[#fde8e8] text-[#8a1f1f]'
    default: return 'border-[rgba(14,15,12,0.10)] bg-white text-[#454745]'
  }
}

function statusLabel(status: string) {
  switch (status) {
    case 'completed': return 'Report ready'
    case 'running': return 'Running'
    case 'failed': return 'Failed'
    default: return 'Draft'
  }
}

export default function TeamAdminReviewGroupsPage() {
  const [groups, setGroups] = useState<GroupRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { void load() }, [])

  const load = async () => {
    setLoading(true)
    try {
      const res = await authFetch('/api/comparison-groups')
      if (!res.ok) throw new Error()
      const payload = await res.json()
      setGroups(payload.data ?? [])
    } catch {
      toast.error('Failed to load review groups')
    } finally {
      setLoading(false)
    }
  }

  if (loading) return <PageLoader label="Loading review groups" />

  const total = groups.length
  const running = groups.filter((g) => g.status === 'running').length
  const completed = groups.filter((g) => g.status === 'completed').length

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1440px] space-y-5">

        {/* Header */}
        <header className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-7">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-[#454745]">Program Lead</p>
              <h1 className="mt-2 text-4xl font-black leading-none md:text-5xl">Review Groups</h1>
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                Batch evaluation runs for your cohort.
              </p>
            </div>
            <Link href="/admin/comparison-groups">
              <Button className="h-10 rounded-full px-6 font-black">
                <Plus className="size-4" />
                New group
              </Button>
            </Link>
          </div>
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            {[
              ['Groups', total],
              ['Running', running],
              ['Report ready', completed],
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
          <h2 className="text-xl font-black">Review groups</h2>

          <div className="mt-5 space-y-2">
            {groups.length === 0 ? (
              <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-10 text-center">
                <Layers className="mx-auto size-8 text-[#454745]" />
                <p className="mt-3 text-sm font-semibold text-[#454745]">
                  No review groups yet. Create one to batch-run evaluations.
                </p>
                <Link href="/admin/comparison-groups">
                  <Button className="mt-4 rounded-full px-6 font-black" size="sm">
                    Create group
                  </Button>
                </Link>
              </div>
            ) : (
              groups.map((group) => (
                <article
                  key={group.group_id}
                  className="grid items-center gap-3 rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-3 transition hover:border-[#9fe870] md:grid-cols-[minmax(0,1fr)_120px_80px_80px_auto]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-black">{group.name}</div>
                    <div className="mt-0.5 text-xs font-semibold text-[#454745]">
                      {group.track} · {new Date(group.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-black ${statusTone(group.status)}`}
                  >
                    {statusLabel(group.status)}
                  </Badge>
                  <div className="text-sm font-black">{group.totals?.total_decks ?? 0}</div>
                  <div className="text-sm font-black">{group.totals?.completed ?? 0}</div>
                  <Link href={`/admin/comparison-groups/${group.group_id}`}>
                    <Button variant="outline" size="sm" className="h-8 rounded-full px-4 text-xs font-black">
                      Open
                    </Button>
                  </Link>
                </article>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  )
}
