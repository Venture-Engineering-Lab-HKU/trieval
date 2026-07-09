'use client'

import { useEffect, useState, useCallback, use } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Users,
  Settings,
  BarChart2,
  LayoutDashboard,
  Save,
  ChevronDown,
  SlidersHorizontal,
  CalendarClock,
  FileText,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { PageLoader } from '@/components/layout/page-loader'
import { CohortMemberTable } from '@/components/teams/cohort-member-table'
import { TeamSettingsPanel, type TeamSettingsCohort, type TeamSettingsTab } from '@/components/teams/team-settings-panel'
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

const SETUP_SECTIONS: Array<{ key: TeamSettingsTab; label: string; description: string; icon: React.ElementType }> = [
  { key: 'workflow', label: 'Submission rules', description: 'Review type and submission window.', icon: CalendarClock },
  { key: 'rubric', label: 'Rubrics', description: 'Scoring criteria, weights, and active rubric.', icon: SlidersHorizontal },
  { key: 'prompt', label: 'AI instructions', description: 'Evaluator prompt and scoring guidance.', icon: FileText },
]

const PROGRAM_TYPE_OPTIONS: { value: ProgramType | ''; label: string }[] = [
  { value: '', label: 'No type selected' },
  { value: 'incubator', label: 'Incubator' },
  { value: 'course', label: 'Course' },
  { value: 'accelerator', label: 'Accelerator' },
  { value: 'competition', label: 'Competition' },
  { value: 'other', label: 'Other' },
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
  const [activeTab, setActiveTab] = useState<Tab>('overview')
  const [activeSetupSection, setActiveSetupSection] = useState<TeamSettingsTab>('workflow')

  // Settings form state
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editProgramType, setEditProgramType] = useState<ProgramType | ''>('')
  const [editAdminUserId, setEditAdminUserId] = useState<string>('')
  const [saving, setSaving] = useState(false)

  const fetchCohort = useCallback(async () => {
    setLoading(true)
    try {
      const token = await getToken()
      const res = await fetch(`/api/cohorts/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        toast.error('Failed to load team')
        return
      }
      const { cohort: data } = await res.json()
      setCohort(data)
      setEditName(data.name)
      setEditDescription(data.description ?? '')
      setEditProgramType(data.program_type ?? '')
      setEditAdminUserId(data.admin_user_id ?? '')
    } finally {
      setLoading(false)
    }
  }, [id])

  const fetchAdminUsers = useCallback(async () => {
    try {
      const token = await getToken()
      const res = await fetch('/api/admin/users?role=admin', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) {
        const { users } = await res.json()
        setAdminUsers(users ?? [])
      }
    } catch {
      // non-critical
    }
  }, [])

  useEffect(() => {
    if (!authorized) return
    void fetchCohort()
    void fetchAdminUsers()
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
  if (!cohort) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#fbfcf8]">
        <div className="text-center">
          <h1 className="text-2xl font-black">Team not found</h1>
          <Link href="/admin/teams" className="mt-4 inline-block text-sm font-black text-[#454745] hover:text-[#0e0f0c]">
            ← Back to Teams
          </Link>
        </div>
      </div>
    )
  }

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
          className="inline-flex items-center gap-2 text-sm font-black text-[#454745] transition hover:text-[#0e0f0c]"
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
                className="rounded-full px-2.5 py-1 font-black"
              >
                {cohort.status}
              </Badge>
              {cohort.program_type && (
                <Badge variant="outline" className="rounded-full px-2.5 py-1 font-black">
                  {cohort.program_type}
                </Badge>
              )}
            </div>
            {cohort.description ? (
              <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                {cohort.description}
              </p>
            ) : null}
          </div>
        }
      >
        <div className="flex items-start gap-4">
              <div className="grid size-14 shrink-0 place-items-center rounded-full bg-[#e2f6d5]">
                <Users className="size-7 text-[#163300]" />
              </div>
          <div>
            <p className="text-sm font-black uppercase tracking-wider text-[#454745]">Team workspace</p>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Manage people, setup, and lead ownership from a single team detail view.
            </p>
          </div>
        </div>
        <div className="mt-6">
          <TeamManagementStats items={stats} columnsClassName="grid-cols-2 sm:grid-cols-4" />
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-black transition ${
                  activeTab === key
                    ? 'bg-[#0e0f0c] text-white'
                    : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                }`}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
        </div>
      </TeamManagementHero>

        {activeTab === 'overview' && (
          <TeamManagementSection title="Overview" description="Core team information and the quickest admin actions.">

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[20px] bg-[#fbfcf8] p-5">
                <h3 className="text-sm font-black uppercase text-[#454745]">Team name</h3>
                <p className="mt-2 text-lg font-black">{cohort.name}</p>
              </div>
              <div className="rounded-[20px] bg-[#fbfcf8] p-5">
                <h3 className="text-sm font-black uppercase text-[#454745]">Program lead</h3>
                <p className="mt-2 text-lg font-black">
                  {cohort.admin_profile?.full_name ?? (
                    <span className="text-[#454745]">Not assigned yet</span>
                  )}
                </p>
              </div>
              <div className="rounded-[20px] bg-[#fbfcf8] p-5">
                <h3 className="text-sm font-black uppercase text-[#454745]">Program type</h3>
                <p className="mt-2 text-lg font-black">{cohort.program_type ?? '—'}</p>
              </div>
              <div className="rounded-[20px] bg-[#fbfcf8] p-5">
                <h3 className="text-sm font-black uppercase text-[#454745]">Description</h3>
                <p className="mt-2 text-sm font-semibold leading-6">
                  {cohort.description ?? <span className="text-[#454745]">No description set</span>}
                </p>
              </div>
            </div>

            <div className="rounded-[20px] bg-[#0e0f0c] p-5 text-white">
              <h3 className="text-lg font-black">Quick actions</h3>
              <div className="mt-4 flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  onClick={() => setActiveTab('people')}
                  className="rounded-full border-white/20 font-black text-white hover:bg-white/10"
                >
                  <Users className="size-4" />
                  Manage people
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setActiveTab('setup')}
                  className="rounded-full border-white/20 font-black text-white hover:bg-white/10"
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
            description="Manage submission rules, rubrics, and AI instructions for this team."
          >
            <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
              <aside className="h-fit rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-2 xl:sticky xl:top-6">
                {SETUP_SECTIONS.map((section) => {
                  const Icon = section.icon
                  return (
                    <button
                      key={section.key}
                      type="button"
                      onClick={() => setActiveSetupSection(section.key)}
                      className={`block w-full rounded-[18px] px-4 py-3 text-left transition ${
                        activeSetupSection === section.key
                          ? 'bg-[#0e0f0c] text-white'
                          : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm font-black">
                        <Icon className="size-4" />
                        {section.label}
                      </span>
                      <span className="mt-1 block text-xs font-semibold opacity-70">{section.description}</span>
                    </button>
                  )
                })}
              </aside>

              <div className="min-w-0 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
                <TeamSettingsPanel
                  cohort={cohort}
                  onCohortUpdate={handleCohortSettingsUpdate}
                  activeTab={activeSetupSection}
                  hideTabs
                />
              </div>
            </div>
          </TeamManagementSection>
        )}

        {activeTab === 'settings' && (
          <TeamManagementSection title="Settings" description="Edit team identity, type, and assigned program lead.">

            <div className="space-y-2">
              <Label htmlFor="edit-name" className="text-sm font-black">
                Team name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="edit-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-12 max-w-lg font-semibold"
                disabled={isArchived}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-desc" className="text-sm font-black">
                Description
              </Label>
              <Textarea
                id="edit-desc"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows={3}
                className="max-w-lg font-semibold"
                disabled={isArchived}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-type" className="text-sm font-black">
                Program type
              </Label>
              <div className="relative max-w-lg">
                <select
                  id="edit-type"
                  value={editProgramType}
                  onChange={(e) => setEditProgramType(e.target.value as ProgramType | '')}
                  disabled={isArchived}
                  className="h-12 w-full appearance-none rounded-xl border border-[rgba(14,15,12,0.14)] bg-white pl-4 pr-10 font-semibold text-[#0e0f0c] focus:outline-none focus:ring-2 focus:ring-[#9fe870] disabled:opacity-60"
                >
                  {PROGRAM_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-lead" className="text-sm font-black">
                Program lead
              </Label>
              <div className="relative max-w-lg">
                <select
                  id="edit-lead"
                  value={editAdminUserId}
                  onChange={(e) => setEditAdminUserId(e.target.value)}
                  disabled={isArchived}
                  className="h-12 w-full appearance-none rounded-xl border border-[rgba(14,15,12,0.14)] bg-white pl-4 pr-10 font-semibold text-[#0e0f0c] focus:outline-none focus:ring-2 focus:ring-[#9fe870] disabled:opacity-60"
                >
                  <option value="">— No lead assigned —</option>
                  {adminUsers.map((u) => (
                    <option key={u.user_id} value={u.user_id}>
                      {u.full_name ?? u.user_id}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#454745]" />
              </div>
              <p className="text-xs font-semibold text-[#454745]">
                Only users with the Program Lead role appear here.
              </p>
            </div>

            {!isArchived && (
              <Button
                onClick={handleSaveSettings}
                disabled={saving}
                className="h-12 rounded-full px-6 font-black"
              >
                <Save className="size-4" />
                {saving ? 'Saving…' : 'Save settings'}
              </Button>
            )}

            {isArchived && (
              <div className="rounded-[16px] border border-orange-200 bg-orange-50 px-5 py-4 text-sm font-semibold text-orange-800">
                This team is archived. Settings are read-only.
              </div>
            )}
          </TeamManagementSection>
        )}

        {activeTab === 'activity' && (
          <TeamManagementSection title="Activity" description="Recent actions and changes for this team.">
            <div className="mt-8 grid min-h-[200px] place-items-center rounded-[20px] bg-[#fbfcf8]">
              <div className="text-center">
                <BarChart2 className="mx-auto size-10 text-[#454745]" />
                <p className="mt-3 text-sm font-black text-[#454745]">No activity recorded yet</p>
                <p className="mt-1 text-xs font-semibold text-[#454745]">
                  Member joins, rubric changes, and evaluation events will appear here once they occur.
                </p>
              </div>
            </div>
          </TeamManagementSection>
        )}
    </TeamManagementShell>
  )
}
