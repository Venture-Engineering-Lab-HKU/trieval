'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import type { AnalyticsSummary, CohortDetail, DeckRow, Member } from './team-detail-ui'

type Invitation = {
  invitation_id: string
  email: string
  invited_role: 'entrepreneur' | 'evaluator' | 'team_admin'
  status: string
  created_at: string
  expires_at?: string | null
}

export type AiEvaluator = {
  reviewer_id: string
  custom_judge_id?: string
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  strictness?: number | null
  risk_tolerance?: number | null
  industry_focus?: string[] | null
  experience_level?: number | null
  authoring_mode?: 'form' | 'prompt' | null
  prompt_override?: string | null
  source: 'system' | 'custom'
  status?: string | null
  is_default_pool?: boolean | null
  display_order?: number | null
  persona_type?: string | null
  training_examples?: Array<{
    id?: string
    title?: string | null
    url?: string | null
    industry?: string | null
    score?: string | null
    notes?: string | null
    created_at?: string | null
  }>
}

type WorkspaceState = {
  cohortId: string
  cohort: CohortDetail | null
  cohortLoading: boolean
  cohortError: string | null
  analytics: AnalyticsSummary | null
  analyticsLoading: boolean
  submissions: DeckRow[]
  submissionsLoading: boolean
  submissionsError: string | null
  members: Member[]
  invitations: Invitation[]
  membersLoading: boolean
  aiEvaluators: AiEvaluator[]
  aiEvaluatorsLoading: boolean
  setCohort: (cohort: CohortDetail | null | ((current: CohortDetail | null) => CohortDetail | null)) => void
  loadCohort: (force?: boolean) => Promise<void>
  loadAnalytics: (force?: boolean) => Promise<void>
  loadSubmissions: (force?: boolean) => Promise<void>
  loadMembers: (force?: boolean) => Promise<void>
  loadAiEvaluators: (force?: boolean) => Promise<void>
}

const TeamWorkspaceContext = createContext<WorkspaceState | null>(null)

export function TeamWorkspaceProvider({ cohortId, children }: { cohortId: string; children: ReactNode }) {
  const [cohort, setCohort] = useState<CohortDetail | null>(null)
  const [cohortLoading, setCohortLoading] = useState(true)
  const [cohortLoaded, setCohortLoaded] = useState(false)
  const [cohortError, setCohortError] = useState<string | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsLoaded, setAnalyticsLoaded] = useState(false)
  const [submissions, setSubmissions] = useState<DeckRow[]>([])
  const [submissionsLoading, setSubmissionsLoading] = useState(false)
  const [submissionsLoaded, setSubmissionsLoaded] = useState(false)
  const [submissionsError, setSubmissionsError] = useState<string | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersLoaded, setMembersLoaded] = useState(false)
  const [aiEvaluators, setAiEvaluators] = useState<AiEvaluator[]>([])
  const [aiEvaluatorsLoading, setAiEvaluatorsLoading] = useState(false)
  const [aiEvaluatorsLoaded, setAiEvaluatorsLoaded] = useState(false)

  const loadCohort = useCallback(async (force = false) => {
    if (cohortLoaded && !force) return
    setCohortLoading(true)
    setCohortError(null)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}`)
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to load team')
      setCohort(payload.cohort)
      setCohortLoaded(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load team'
      setCohortError(message)
      setCohort(null)
      setCohortLoaded(true)
    } finally {
      setCohortLoading(false)
    }
  }, [cohortId, cohortLoaded])

  const loadAnalytics = useCallback(async (force = false) => {
    if (analyticsLoaded && !force) return
    setAnalyticsLoading(true)
    try {
      const res = await authFetch(`/api/admin/analytics?cohort_id=${cohortId}`)
      setAnalytics(res.ok ? await res.json() : null)
      setAnalyticsLoaded(true)
    } catch {
      toast.error('Failed to load analytics')
      setAnalytics(null)
    } finally {
      setAnalyticsLoading(false)
    }
  }, [analyticsLoaded, cohortId])

  const loadSubmissions = useCallback(async (force = false) => {
    if (submissionsLoaded && !force) return
    setSubmissionsLoading(true)
    setSubmissionsError(null)
    try {
      const res = await authFetch(`/api/decks?cohort_id=${cohortId}`)
      const payload = await res.json().catch(() => [])
      if (!res.ok) throw new Error(payload.error || 'Failed to load submissions')
      setSubmissions((Array.isArray(payload) ? payload : payload.data ?? []) as DeckRow[])
      setSubmissionsLoaded(true)
    } catch (error) {
      setSubmissionsError(error instanceof Error ? error.message : 'Failed to load submissions')
      setSubmissions([])
    } finally {
      setSubmissionsLoading(false)
    }
  }, [cohortId, submissionsLoaded])

  const loadMembers = useCallback(async (force = false) => {
    if (membersLoaded && !force) return
    setMembersLoading(true)
    try {
      const [membersRes, invitesRes] = await Promise.all([
        authFetch(`/api/cohorts/${cohortId}/members`),
        authFetch(`/api/cohorts/${cohortId}/invitations`),
      ])
      const membersPayload = await membersRes.json().catch(() => ({}))
      const invitesPayload = await invitesRes.json().catch(() => ({}))
      setMembers(membersRes.ok ? (membersPayload.members ?? []) : [])
      setInvitations(invitesRes.ok ? (invitesPayload.invitations ?? []) : [])
      setMembersLoaded(true)
    } catch {
      toast.error('Failed to load members')
      setMembers([])
      setInvitations([])
    } finally {
      setMembersLoading(false)
    }
  }, [cohortId, membersLoaded])

  const loadAiEvaluators = useCallback(async (force = false) => {
    if (aiEvaluatorsLoaded && !force) return
    setAiEvaluatorsLoading(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohortId}/ai-evaluators`)
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to load AI evaluators')
      setAiEvaluators(payload.data ?? [])
      setAiEvaluatorsLoaded(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to load AI evaluators')
      setAiEvaluators([])
    } finally {
      setAiEvaluatorsLoading(false)
    }
  }, [aiEvaluatorsLoaded, cohortId])

  useEffect(() => {
    void loadCohort()
  }, [loadCohort])

  const value = useMemo<WorkspaceState>(() => ({
    cohortId,
    cohort,
    cohortLoading,
    cohortError,
    analytics,
    analyticsLoading,
    submissions,
    submissionsLoading,
    submissionsError,
    members,
    invitations,
    membersLoading,
    aiEvaluators,
    aiEvaluatorsLoading,
    setCohort,
    loadCohort,
    loadAnalytics,
    loadSubmissions,
    loadMembers,
    loadAiEvaluators,
  }), [
    aiEvaluators,
    aiEvaluatorsLoading,
    analytics,
    analyticsLoading,
    cohort,
    cohortError,
    cohortId,
    cohortLoading,
    invitations,
    loadAiEvaluators,
    loadAnalytics,
    loadCohort,
    loadMembers,
    loadSubmissions,
    members,
    membersLoading,
    submissions,
    submissionsError,
    submissionsLoading,
  ])

  return <TeamWorkspaceContext.Provider value={value}>{children}</TeamWorkspaceContext.Provider>
}

export function useTeamWorkspace() {
  const context = useContext(TeamWorkspaceContext)
  if (!context) throw new Error('useTeamWorkspace must be used inside TeamWorkspaceProvider')
  return context
}
