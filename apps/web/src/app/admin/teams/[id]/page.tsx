'use client'

import { useEffect, useState, useCallback, useRef, use } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Users,
  Settings,
  BarChart2,
  LayoutDashboard,
  SlidersHorizontal,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PageLoader } from '@/components/layout/page-loader'
import { PageState } from '@/components/layout/page-state'
import { TeamMetadataForm } from '@/components/teams/admin/team-metadata-form'
import { CohortMemberTable } from '@/components/teams/cohort-member-table'
import { TeamSettingsPanel } from '@/components/teams/team-settings-panel'
import type { TeamSettingsCohort } from '@/lib/workspace/team-settings/contracts'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import type { Cohort, ProgramType } from '@/lib/types'
import {
  TeamManagementHero,
  TeamManagementSection,
  TeamManagementShell,
  TeamManagementStats,
} from '@/components/teams/team-management'

type Tab = 'overview' | 'people' | 'setup' | 'settings' | 'activity'

const TABS: { key: Tab; label: string; icon: React.ElementType }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'people', label: 'People', icon: Users },
  { key: 'setup', label: 'Setup', icon: SlidersHorizontal },
  { key: 'settings', label: 'Settings', icon: Settings },
  { key: 'activity', label: 'Activity', icon: BarChart2 },
]

interface Profile {
  user_id: string
  full_name: string | null
  organization?: string | null
}

interface CohortDetail extends Omit<Cohort, 'admin_profile'> {
  admin_profile?: { full_name: string | null; user_id: string } | null
  member_count: number
  evaluation_mode_policy?: TeamSettingsCohort['evaluation_mode_policy']
  locked_evaluation_mode?: TeamSettingsCohort['locked_evaluation_mode']
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

// ── helpers ───────────────────────────────────────────────────────────────────
async function getToken(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? ''
}

function ProfileMetric({ label, value }: { label: string; value: string | number }) {
  return { label, value }
}

// ── page ──────────────────────────────────────────────────────────────────────
export default function TeamDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { checking, authorized } = useRequireRole(['super_admin'])
  const searchParams = useSearchParams()
  const [cohort, setCohort] = useState<CohortDetail | null>(null)
  const [adminUsers, setAdminUsers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [leadsState, setLeadsState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const cohortGeneration = useRef(0)
  const leadsGeneration = useRef(0)
  const [activeTab, setActiveTab] = useState<Tab>('overview')

  // Settings form state
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editProgramType, setEditProgramType] = useState<ProgramType | ''>('')
  const [editAdminUserId, setEditAdminUserId] = useState<string>('')
  const [saving, setSaving] = useState(false)

  const fetchCohort = useCallback(async () => {
    const generation = ++cohortGeneration.current
    const current = () => generation === cohortGeneration.current
    setLoading(true)
    setLoadError(null)
    setNotFound(false)
    try {
      const token = await getToken()
      if (!token) throw new Error('Sign in to load this team')
      const res = await fetch(`/api/cohorts/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!current()) return
      if (res.status === 404) {
        setCohort(null)
        setNotFound(true)
        return
      }
      if (!res.ok) throw new Error('Failed to load team')
      const { cohort: data } = await res.json()
      if (!data || typeof data.cohort_id !== 'string' || typeof data.name !== 'string' ||
        !['active', 'archived'].includes(data.status)) throw new Error('Invalid team response')
      if (!current()) return
      setCohort(data)
      setEditName(data.name)
      setEditDescription(data.description ?? '')
      setEditProgramType(data.program_type ?? '')
      setEditAdminUserId(data.admin_user_id ?? '')
    } catch (error) {
      if (!current()) return
      setLoadError(error instanceof Error ? error.message : 'Failed to load team')
      console.error('Team metadata read failed:', error)
      toast.error('Failed to load team')
    } finally {
      if (current()) setLoading(false)
    }
  }, [id])

  const fetchAdminUsers = useCallback(async () => {
    const generation = ++leadsGeneration.current
    const current = () => generation === leadsGeneration.current
    setLeadsState('loading')
    try {
      const token = await getToken()
      if (!token) throw new Error('Sign in to load program leads')
      const res = await fetch('/api/admin/users?role=admin', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed to load program leads')
      const { users } = await res.json()
      if (!Array.isArray(users) || users.some(user => !user || typeof user.user_id !== 'string' ||
        (user.full_name !== null && typeof user.full_name !== 'string'))) throw new Error('Invalid program lead response')
      if (!current()) return
      setAdminUsers(users)
      setLeadsState('ready')
    } catch {
      if (current()) setLeadsState('unavailable')
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    void fetchCohort()
    void fetchAdminUsers()
    const cohortReads = cohortGeneration
    const leadReads = leadsGeneration
    return () => { cohortReads.current++; leadReads.current++ }
  }, [authorized, fetchCohort, fetchAdminUsers])

  useEffect(() => {
    const requestedTab = searchParams.get('tab')
    if (requestedTab === 'overview' || requestedTab === 'people' || requestedTab === 'setup' || requestedTab === 'settings' || requestedTab === 'activity') {
      setActiveTab(requestedTab)
    }
  }, [searchParams])

  const handleSaveSettings = async () => {
    if (!editName.trim()) {
      toast.error('Team name is required')
      return
    }
    setSaving(true)
    try {
      const token = await getToken()
      const res = await fetch(`/api/cohorts/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim() || null,
          program_type: editProgramType || null,
          admin_user_id: editAdminUserId || null,
        }),
      })
      if (!res.ok) {
        const { error } = await res.json()
        toast.error(error ?? 'Failed to save')
        return
      }
      toast.success('Settings saved')
      await fetchCohort()
    } finally {
      setSaving(false)
    }
  }

  const handleCohortSettingsUpdate = (updated: TeamSettingsCohort) => {
    setCohort((current) => current ? { ...current, ...updated } : current)
  }

  if (checking) return <PageLoader label="Opening team…" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading team…" />
  if (loadError) return <PageState kind="error" title="Team unavailable" description={loadError}
    action={<><Button type="button" variant="outline" onClick={fetchCohort}>Retry team</Button>
      <Button asChild variant="outline"><Link href="/admin/teams">Back to teams</Link></Button></>} />
  if (notFound || !cohort) return <PageState kind="empty" title="Team not found" description="This team may have been removed."
    action={<Button asChild variant="outline"><Link href="/admin/teams">Back to teams</Link></Button>} />

  const isArchived = cohort.status === 'archived'
  const stats = [
    ProfileMetric({ label: 'People', value: cohort.member_count ?? 0 }),
    ProfileMetric({ label: 'Program lead', value: cohort.admin_profile?.full_name ?? '—' }),
    ProfileMetric({
      label: 'Created',
      value: new Date(cohort.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    }),
    ProfileMetric({ label: 'Type', value: cohort.program_type ?? '—' }),
  ]

  return (
    <TeamManagementShell maxWidthClassName="max-w-[1200px]">

        <Link
          href="/admin/teams"
          className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          All Teams
        </Link>

      <TeamManagementHero
        eyebrow="Super Admin"
        title={cohort.name}
        description={
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={isArchived ? 'secondary' : 'default'}
                className="rounded-full px-2.5 py-1 font-semibold"
              >
                {cohort.status}
              </Badge>
              {cohort.program_type && (
                <Badge variant="outline" className="rounded-full px-2.5 py-1 font-semibold">
                  {cohort.program_type}
                </Badge>
              )}
            </div>
            {cohort.description ? (
              <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-muted-foreground">
                {cohort.description}
              </p>
            ) : null}
          </div>
        }
      >
        <div className="flex items-start gap-4">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-success-surface">
                <Users className="size-7 text-success" />
              </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Team workspace</p>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              Manage people, setup, and lead ownership from a single team detail view.
            </p>
          </div>
        </div>
        <div className="mt-6">
          <TeamManagementStats items={stats} columnsClassName="grid-cols-2 sm:grid-cols-4" />
        </div>
        <div role="group" aria-label="Team management sections" className="mt-6 flex flex-wrap gap-2">
            {TABS.map(({ key, label, icon: Icon }) => (
              <Button
                key={key}
                type="button"
                aria-pressed={activeTab === key}
                variant={activeTab === key ? 'secondary' : 'outline'}
                onClick={() => setActiveTab(key)}
              >
                <Icon className="size-4" />
                {label}
              </Button>
            ))}
        </div>
      </TeamManagementHero>

        {activeTab === 'overview' && (
          <TeamManagementSection title="Overview" description="Core team information and the quickest admin actions.">

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-5">
                <h3 className="text-sm font-semibold uppercase text-muted-foreground">Team name</h3>
                <p className="mt-2 text-lg font-semibold">{cohort.name}</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-5">
                <h3 className="text-sm font-semibold uppercase text-muted-foreground">Program lead</h3>
                <p className="mt-2 text-lg font-semibold">
                  {cohort.admin_profile?.full_name ?? (
                    <span className="text-muted-foreground">Not assigned yet</span>
                  )}
                </p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-5">
                <h3 className="text-sm font-semibold uppercase text-muted-foreground">Program type</h3>
                <p className="mt-2 text-lg font-semibold">{cohort.program_type ?? '—'}</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-5">
                <h3 className="text-sm font-semibold uppercase text-muted-foreground">Description</h3>
                <p className="mt-2 text-sm font-semibold leading-6">
                  {cohort.description ?? <span className="text-muted-foreground">No description set</span>}
                </p>
              </div>
            </div>

            <div className="rounded-[var(--radius-control)] bg-muted/40 p-5">
              <h3 className="text-lg font-semibold">Quick actions</h3>
              <div className="mt-4 flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  onClick={() => setActiveTab('people')}
                >
                  <Users className="size-4" />
                  Manage people
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setActiveTab('setup')}
                >
                  <SlidersHorizontal className="size-4" />
                  Configure setup
                </Button>
              </div>
            </div>
          </TeamManagementSection>
        )}

        {activeTab === 'people' && (
          <TeamManagementSection
            title="People"
            description="Add entrepreneurs and evaluators to this team workspace."
          >
            <CohortMemberTable cohortId={id} />
          </TeamManagementSection>
        )}

        {activeTab === 'setup' && (
          <TeamManagementSection
            title="Setup"
            description="Choose the evaluation profile and submission rules for this team."
          >
            <div className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4">
              <TeamSettingsPanel
                cohort={cohort}
                onCohortUpdate={handleCohortSettingsUpdate}
                activeTab="workflow"
                hideTabs
              />
            </div>
          </TeamManagementSection>
        )}

        {activeTab === 'settings' && (
          <TeamManagementSection title="Settings" description="Edit team identity, type, and assigned program lead.">

            <TeamMetadataForm name={editName} description={editDescription} programType={editProgramType}
              adminUserId={editAdminUserId} currentLeadName={cohort.admin_profile?.full_name ?? null}
              adminUsers={adminUsers} leadsState={leadsState} archived={isArchived} saving={saving}
              onNameChange={setEditName} onDescriptionChange={setEditDescription} onProgramTypeChange={setEditProgramType}
              onAdminUserIdChange={setEditAdminUserId} onSave={handleSaveSettings} onRetryLeads={fetchAdminUsers} />
          </TeamManagementSection>
        )}

        {activeTab === 'activity' && (
          <TeamManagementSection title="Activity" description="Recent actions and changes for this team.">
            <div className="mt-8 grid min-h-[200px] place-items-center rounded-[var(--radius-control)] bg-muted/40">
              <div className="text-center">
                <BarChart2 className="mx-auto size-10 text-muted-foreground" />
                <p className="mt-3 text-sm font-semibold text-muted-foreground">No activity recorded yet</p>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">
                  Member joins, rubric changes, and evaluation events will appear here once they occur.
                </p>
              </div>
            </div>
          </TeamManagementSection>
        )}
    </TeamManagementShell>
  )
}
