'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Save, Search, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { authFetch } from '@/lib/api-client'
import { PROVIDERS, PROVIDER_LABELS, type Provider } from '@trieval/provider-contracts'
import { AdminOperationsHero, AdminOperationsSection, AdminOperationsShell } from '@/components/admin/admin-operations'

type User = { user_id: string; full_name: string | null; email: string | null; role: string; is_active: boolean }
type Limit = { user_id: string; provider: Provider; enabled: boolean; daily_token_limit: number | null; monthly_token_limit: number | null; max_concurrent_jobs: number; max_job_duration_seconds: number }

export default function ProviderLimitsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [users, setUsers] = useState<User[]>([])
  const [limits, setLimits] = useState<Limit[]>([])
  const [search, setSearch] = useState('')
  const [provider, setProvider] = useState<Provider>('codex')
  const [selectedUserId, setSelectedUserId] = useState('')
  const [form, setForm] = useState({ daily_token_limit: '', monthly_token_limit: '', max_concurrent_jobs: '1' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await authFetch('/api/admin/provider-limits', { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load provider limits')
      setUsers(data.users || [])
      setLimits(data.limits || [])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load provider limits')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { if (authorized) void load() }, [authorized, load])

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase()
    return users.filter((user) => !query || `${user.full_name || ''} ${user.email || ''}`.toLowerCase().includes(query))
  }, [search, users])

  useEffect(() => {
    if (!selectedUserId && filteredUsers[0]) setSelectedUserId(filteredUsers[0].user_id)
  }, [filteredUsers, selectedUserId])

  useEffect(() => {
    const limit = limits.find((item) => item.user_id === selectedUserId && item.provider === provider)
    setForm({
      daily_token_limit: limit?.daily_token_limit?.toString() || '',
      monthly_token_limit: limit?.monthly_token_limit?.toString() || '',
      max_concurrent_jobs: limit?.max_concurrent_jobs?.toString() || '1',
    })
  }, [limits, provider, selectedUserId])

  const save = async () => {
    if (!selectedUserId) return
    setSaving(true)
    try {
      const response = await authFetch(`/api/admin/provider-limits/${selectedUserId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, ...form }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not save limit')
      toast.success('Provider limit saved')
      await load()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save provider limit')
    } finally {
      setSaving(false)
    }
  }

  if (checking) return <PageLoader label="Opening provider limits" />
  if (!authorized) return null
  const selectedUser = users.find((user) => user.user_id === selectedUserId)

  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Platform operations"
        title="Provider limits"
        description="Set application-level daily, monthly, and concurrency limits for each provider and user."
        actions={<Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} /> Refresh</Button>}
      />
      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <AdminOperationsSection title="Users" description="Select a user to edit their provider policy.">
          <div className="relative"><Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#71756f]" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email" className="pl-10" /></div>
          <div className="mt-4 max-h-[560px] space-y-2 overflow-y-auto">
            {filteredUsers.map((user) => <button key={user.user_id} type="button" onClick={() => setSelectedUserId(user.user_id)} className={`w-full rounded-2xl p-3 text-left transition ${selectedUserId === user.user_id ? 'bg-[#0e0f0c] text-white' : 'bg-[#fbfcf8] hover:bg-[#e2f6d5]'}`}><div className="font-black">{user.full_name || 'Unnamed user'}</div><div className={`text-xs font-semibold ${selectedUserId === user.user_id ? 'text-white/70' : 'text-[#71756f]'}`}>{user.email || user.user_id}</div></button>)}
          </div>
        </AdminOperationsSection>
        <AdminOperationsSection title={selectedUser ? `Policy for ${selectedUser.full_name || selectedUser.email || 'user'}` : 'Select a user'} description="Blank token/request limits mean unlimited, subject to provider availability and global controls.">
          {selectedUser ? <div className="max-w-xl space-y-5">
            <div className="flex items-center gap-2"><Badge variant="outline"><ShieldCheck className="size-4" /> {selectedUser.role}</Badge><span className="text-sm font-semibold text-[#71756f]">{selectedUser.email}</span></div>
            <div><label className="text-sm font-black">Provider</label><select value={provider} onChange={(event) => setProvider(event.target.value as Provider)} className="mt-2 h-10 w-full rounded-xl border border-input bg-white px-3 text-sm font-semibold">{PROVIDERS.map((item) => <option key={item} value={item}>{PROVIDER_LABELS[item]}</option>)}</select></div>
            <div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-black">Daily token limit<Input className="mt-2" inputMode="numeric" value={form.daily_token_limit} onChange={(event) => setForm((current) => ({ ...current, daily_token_limit: event.target.value }))} placeholder="Unlimited" /></label><label className="text-sm font-black">Monthly token limit<Input className="mt-2" inputMode="numeric" value={form.monthly_token_limit} onChange={(event) => setForm((current) => ({ ...current, monthly_token_limit: event.target.value }))} placeholder="Unlimited" /></label></div>
            <label className="text-sm font-black">Maximum concurrent jobs<Input className="mt-2" inputMode="numeric" value={form.max_concurrent_jobs} onChange={(event) => setForm((current) => ({ ...current, max_concurrent_jobs: event.target.value }))} /></label>
            <Button onClick={() => void save()} disabled={saving}><Save className="size-4" /> {saving ? 'Saving…' : 'Save policy'}</Button>
          </div> : <p className="text-sm font-semibold text-[#71756f]">Choose a user from the list.</p>}
        </AdminOperationsSection>
      </div>
    </AdminOperationsShell>
  )
}
