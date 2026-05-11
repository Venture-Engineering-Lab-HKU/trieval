'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useRequireRole } from '@/hooks/use-require-role'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { CohortSelector } from '@/components/cohort-selector'
import type { JudgeAssignmentMode, LLMProvider } from '@/lib/types'
import { normalizeComparisonGroupJudgeAssignmentMode } from '@/lib/comparison-groups'
import { PageLoader } from '@/components/page-loader'
import {
  COMPARISON_TRACKS,
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/comparison-track'
import {
  getQueueDuplicateKey,
  normalizeSubmissionFiles,
  type SubmissionQueueItem,
  type UploadVersion,
} from '@/lib/comparison-group-submissions'

type JudgeOption = {
  judge_id: string
  name: string
  current_workload: number
  title?: string | null
  firm?: string | null
  expertise?: string | null
  years_in_vc?: number | null
  comparison_tracks?: ComparisonTrack[]
  traits?: unknown
}

type GroupListItem = {
  group_id: string
  name: string
  track: ComparisonTrack
  judge_assignment_mode: JudgeAssignmentMode
  status: 'draft' | 'running' | 'completed' | 'failed'
  llm_provider: string
  created_at: string
  totals?: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

const DEFAULT_PROVIDER: LLMProvider = 'openai-gpt4'
const INTERNAL_VERSION: UploadVersion = 'before'

function isQueueItemPending(item: SubmissionQueueItem) {
  return item.status === 'pending' || item.status === 'failed'
}

function hasTeamName(item: SubmissionQueueItem) {
  return Boolean(item.teamName.trim())
}

function buildStoragePath(groupId: string, teamId: string, item: SubmissionQueueItem, index: number) {
  const extension = item.originalFilename?.split('.').pop()?.toLowerCase() || 'pdf'
  return `comparison-groups/${groupId}/pdfs/${teamId}-${Date.now()}-${index}.${extension}`
}

function statusLabel(status: GroupListItem['status'] | string) {
  switch (status) {
    case 'completed':
      return 'Report ready'
    case 'running':
      return 'Running'
    case 'failed':
      return 'Needs attention'
    default:
      return 'Draft'
  }
}

function statusTone(status: GroupListItem['status'] | string) {
  switch (status) {
    case 'completed':
      return 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
    case 'running':
      return 'border-[#f0dda0] bg-[#fff7d6] text-[#5a4700]'
    case 'failed':
      return 'border-[#f4c7c7] bg-[#fde8e8] text-[#8a1f1f]'
    default:
      return 'border-[rgba(14,15,12,0.10)] bg-white text-[#454745]'
  }
}

function formatPanelMode(mode: JudgeAssignmentMode) {
  switch (mode) {
    case 'all':
      return 'All judges'
    case 'flexible':
      return 'Auto assigned'
    case 'fixed':
    default:
      return 'Fixed panel'
  }
}

function getJudgeSubtitle(judge: JudgeOption) {
  const parts = [judge.title, judge.firm].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : judge.expertise || 'Reviewer persona'
}

export default function ComparisonGroupsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [groupName, setGroupName] = useState('')
  const [selectedTrack, setSelectedTrack] = useState<ComparisonTrack>('Others')
  const [judgeAssignmentMode, setJudgeAssignmentMode] = useState<JudgeAssignmentMode>('fixed')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [queue, setQueue] = useState<SubmissionQueueItem[]>([])
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [groups, setGroups] = useState<GroupListItem[]>([])
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [cohortFilter, setCohortFilter] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const trackJudges = useMemo(
    () =>
      judges.filter((judge) =>
        !judge.comparison_tracks ||
        judge.comparison_tracks.length === 0 ||
        judge.comparison_tracks.includes(selectedTrack)
      ),
    [judges, selectedTrack]
  )

  const queueSummary = useMemo(() => {
    const ready = queue.filter((item) => item.status !== 'failed' && hasTeamName(item)).length
    const needsTeam = queue.filter((item) => item.status !== 'failed' && !hasTeamName(item)).length

    return {
      total: queue.length,
      ready,
      needsTeam,
      uploaded: queue.filter((item) => item.status === 'success').length,
    }
  }, [queue])

  const groupSummary = useMemo(() => {
    const totalSubmissions = groups.reduce((sum, group) => sum + (group.totals?.total_decks || 0), 0)
    const readyGroups = groups.filter((group) => group.status === 'completed').length
    const runningGroups = groups.filter((group) => group.status === 'running').length

    return {
      total: groups.length,
      totalSubmissions,
      readyGroups,
      runningGroups,
    }
  }, [groups])

  const loadInitialData = async () => {
    setLoading(true)
    try {
      const groupsUrl = cohortFilter
        ? `/api/comparison-groups?cohort_id=${cohortFilter}`
        : '/api/comparison-groups'

      const [judgesResponse, groupsResponse] = await Promise.all([
        supabase
          .from('judges')
          .select('judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits')
          .order('current_workload', { ascending: true })
          .order('judge_id', { ascending: true }),
        authFetch(groupsUrl),
      ])

      if (judgesResponse.error) {
        throw new Error('Failed to fetch judges')
      }

      const resolvedJudges = ((judgesResponse.data || []) as JudgeOption[]).map((judge) => ({
        ...judge,
        comparison_tracks: resolveJudgeComparisonTracks(judge),
      }))
      setJudges(resolvedJudges)

      if (!groupsResponse.ok) {
        throw new Error('Failed to fetch review groups')
      }

      const groupsPayload = await groupsResponse.json()
      setGroups(
        ((groupsPayload.data || []) as GroupListItem[]).map((group) => ({
          ...group,
          judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(group.judge_assignment_mode),
        }))
      )
    } catch (error) {
      console.error(error)
      toast.error('Failed to load review groups')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authorized) return
    void loadInitialData()
  }, [authorized, cohortFilter])

  const appendQueueItems = (items: SubmissionQueueItem[]) => {
    if (items.length === 0) return

    const existing = new Set(queue.map(getQueueDuplicateKey))
    const uniqueItems = items.filter((item) => !existing.has(getQueueDuplicateKey(item)))

    if (uniqueItems.length === 0) {
      toast.error('These PDFs are already in the queue')
      return
    }

    if (uniqueItems.length < items.length) {
      toast('Some duplicate PDFs were skipped')
    }

    setQueue((previous) => [...previous, ...uniqueItems])
  }

  const handleFiles = (files: FileList | null) => {
    const pdfItems = normalizeSubmissionFiles(files)
      .filter((item) => item.contentType === 'pdf')
      .map((item) => ({
        ...item,
        version: INTERNAL_VERSION,
        teamName: item.teamName || item.originalFilename?.replace(/\.pdf$/i, '') || '',
      }))

    if (pdfItems.length === 0) {
      toast.error('Select PDF files')
      return
    }

    appendQueueItems(pdfItems)
  }

  const updateQueueItem = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setQueue((previous) =>
      previous.map((item) =>
        item.id === id
          ? {
              ...item,
              ...patch,
            }
          : item
      )
    )
  }

  const removeQueueItem = (id: string) => {
    setQueue((previous) => previous.filter((item) => item.id !== id))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setQueue([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((previous) => {
      if (previous.includes(judgeId)) {
        return previous.filter((id) => id !== judgeId)
      }

      return [...previous, judgeId]
    })
  }

  const createOrGetTeamId = async (resolvedTeamName: string): Promise<string> => {
    const { data: existingTeam, error: existingError } = await supabase
      .from('teams')
      .select('team_id')
      .eq('team_name', resolvedTeamName)
      .single()

    if (existingTeam?.team_id) {
      return existingTeam.team_id
    }

    if (existingError && existingError.code !== 'PGRST116') {
      throw new Error(`Failed to lookup submission: ${resolvedTeamName}`)
    }

    const { data: newTeam, error: teamError } = await supabase
      .from('teams')
      .insert({ team_name: resolvedTeamName })
      .select('team_id')
      .single()

    if (teamError || !newTeam?.team_id) {
      throw new Error(`Failed to create submission: ${resolvedTeamName}`)
    }

    return newTeam.team_id
  }

  const createSubmissionForQueueItem = async (
    item: SubmissionQueueItem,
    index: number,
    groupId: string,
    teamCache: Map<string, string>
  ) => {
    const resolvedTeamName = item.teamName.trim()

    if (!resolvedTeamName) {
      throw new Error('Submission name is required')
    }

    if (!item.file) {
      throw new Error('PDF file is missing')
    }

    const cachedTeamId = teamCache.get(resolvedTeamName)
    const teamId = cachedTeamId || (await createOrGetTeamId(resolvedTeamName))
    teamCache.set(resolvedTeamName, teamId)

    const storagePath = buildStoragePath(groupId, teamId, item, index)
    const { error: uploadError } = await supabase.storage
      .from('pitch-decks')
      .upload(storagePath, item.file)

    if (uploadError) {
      throw new Error(uploadError.message || 'Storage upload failed')
    }

    const { data: urlData } = supabase.storage
      .from('pitch-decks')
      .getPublicUrl(storagePath)

    const { data: deck, error: deckError } = await supabase
      .from('decks')
      .insert({
        team_id: teamId,
        version: INTERNAL_VERSION,
        branch_name: 'Initial pitch',
        branch_order: 1,
        file_url: urlData.publicUrl,
        status: 'uploaded',
        requested_evaluation_mode: 'ai',
        comparison_group_id: groupId,
        enable_visual_analysis: false,
        content_type: 'pdf',
        source_type: 'upload',
      })
      .select('deck_id')
      .single()

    if (deckError || !deck?.deck_id) {
      throw new Error(deckError?.message || 'Failed to create submission row')
    }

    authFetch(`/api/decks/${deck.deck_id}/extract-text`, {
      method: 'POST',
    }).catch((error) => {
      console.error(`Background extraction failed for ${deck.deck_id}:`, error)
    })

    return deck.deck_id
  }

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      toast.error('Group name is required')
      return
    }

    if (judgeAssignmentMode === 'fixed' && selectedJudgeIds.length === 0) {
      toast.error('Select at least one judge for a fixed panel')
      return
    }

    if (queue.length === 0) {
      toast.error('Add at least one PDF')
      return
    }

    if (queueSummary.ready === 0) {
      toast.error('Add at least one PDF with a submission name')
      return
    }

    setCreating(true)

    try {
      const createResponse = await authFetch('/api/comparison-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: groupName.trim(),
          track: selectedTrack,
          llm_provider: DEFAULT_PROVIDER,
          judge_assignment_mode: judgeAssignmentMode,
          ...(judgeAssignmentMode === 'fixed' ? { judge_ids: selectedJudgeIds } : {}),
        }),
      })

      if (!createResponse.ok) {
        const payload = await createResponse.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to create review group')
      }

      const createPayload = await createResponse.json()
      const groupId = createPayload.group?.group_id as string

      if (!groupId) {
        throw new Error('Review group creation did not return an id')
      }

      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < queue.length; index += 1) {
        const item = queue[index]

        if (!isQueueItemPending(item) || !hasTeamName(item)) {
          continue
        }

        updateQueueItem(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await createSubmissionForQueueItem(item, index, groupId, teamCache)
          successCount += 1
          updateQueueItem(item.id, { status: 'success', deckId })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to create submission'
          updateQueueItem(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount === 0) {
        toast.error('Group created, but no PDFs were added')
        await loadInitialData()
        router.push(`/admin/comparison-groups/${groupId}`)
        return
      }

      toast.success(`Review group created with ${successCount} PDF${successCount === 1 ? '' : 's'}`)

      setGroupName('')
      setSelectedTrack('Others')
      setJudgeAssignmentMode('fixed')
      setSelectedJudgeIds([])
      setQueue([])
      setShowCreateModal(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }

      await loadInitialData()
      router.push(`/admin/comparison-groups/${groupId}`)
    } catch (error) {
      console.error(error)
      toast.error(error instanceof Error ? error.message : 'Failed to create review group')
    } finally {
      setCreating(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening review groups" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading review groups" />
  }

  const createDisabled =
    creating ||
    !groupName.trim() ||
    queue.length === 0 ||
    queueSummary.ready === 0 ||
    (judgeAssignmentMode === 'fixed' && selectedJudgeIds.length === 0)

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <div className="mx-auto w-full max-w-[1600px] space-y-5">

        {/* ── Header ── */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6 md:p-7">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#454745]">Admin batch review</p>
              <h1 className="mt-2 text-4xl font-black leading-none md:text-5xl">Review groups</h1>
              <p className="mt-3 max-w-3xl text-sm font-bold leading-6 text-[#454745]">
                Batch-run pitch evaluations, control reviewer panels, and inspect readiness from one admin queue.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <CohortSelector
                value={cohortFilter}
                onChange={(id) => setCohortFilter(id)}
                placeholder="All Teams"
                includeAll
                className="w-44"
              />
              <Button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="h-12 w-full rounded-full bg-[#9fe870] px-7 text-sm font-black text-[#163300] hover:bg-[#8bdd60] sm:w-fit"
              >
                Create group
              </Button>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Groups', value: groupSummary.total },
              { label: 'Submissions', value: groupSummary.totalSubmissions },
              { label: 'Running', value: groupSummary.runningGroups },
              { label: 'Report ready', value: groupSummary.readyGroups },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-[20px] bg-[#fbfcf8] p-4">
                <div className="text-[11px] font-black uppercase tracking-wider text-[#454745]">{label}</div>
                <div className="mt-1 text-3xl font-black">{value}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Groups list ── */}
        <section className="overflow-hidden rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white shadow-none">
          <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] p-6 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="text-2xl font-black tracking-normal">Existing groups</h2>
              <p className="mt-1 text-sm font-bold text-[#454745]">
                Open a group to manage uploads, run evaluations, or inspect results.
              </p>
            </div>
            <Badge
              variant="outline"
              className="w-fit rounded-full border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-4 py-2 font-black"
            >
              {groups.length} total
            </Badge>
          </div>

          {groups.length === 0 ? (
            <div className="m-6 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.15)] bg-[#fbfcf8] p-10 text-center">
              <h3 className="text-2xl font-black">No review groups yet</h3>
              <p className="mx-auto mt-2 max-w-lg text-sm font-bold leading-6 text-[#454745]">
                Create the first batch to start comparing pitch submissions.
              </p>
              <Button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="mt-5 h-11 rounded-full bg-[#9fe870] px-7 text-sm font-black text-[#163300] hover:bg-[#8bdd60]"
              >
                Create group
              </Button>
            </div>
          ) : (
            <div className="space-y-2 p-5 md:p-6">
              {/* Column header row */}
              <div className="hidden px-5 pb-1 xl:grid xl:grid-cols-[minmax(0,1fr)_140px_220px_80px_80px_110px_120px] xl:gap-4">
                {['Group', 'Status', 'Track & panel', 'Submissions', 'Reports', 'Assessments', ''].map((col) => (
                  <div key={col} className="text-[11px] font-black uppercase tracking-wider text-[#454745]">{col}</div>
                ))}
              </div>

              {groups.map((group) => (
                <article
                  key={group.group_id}
                  className="grid items-center gap-4 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] px-5 py-4 transition hover:border-[#9fe870] xl:grid-cols-[minmax(0,1fr)_140px_220px_80px_80px_110px_120px] xl:gap-4"
                >
                  {/* Name + date */}
                  <div className="min-w-0">
                    <div className="truncate text-lg font-black">{group.name}</div>
                    <div className="mt-0.5 text-xs font-bold text-[#454745]">
                      Created {new Date(group.created_at).toLocaleDateString()}
                    </div>
                  </div>

                  {/* Status */}
                  <div>
                    <div className="mb-1 text-[11px] font-black uppercase tracking-wider text-[#454745] xl:hidden">Status</div>
                    <Badge variant="outline" className={`rounded-full px-3 py-1 font-black ${statusTone(group.status)}`}>
                      {statusLabel(group.status)}
                    </Badge>
                  </div>

                  {/* Track + panel */}
                  <div>
                    <div className="mb-1 text-[11px] font-black uppercase tracking-wider text-[#454745] xl:hidden">Track & panel</div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline" className="rounded-full border-[rgba(14,15,12,0.10)] bg-white px-3 py-1 font-black">
                        {group.track}
                      </Badge>
                      <Badge variant="secondary" className="rounded-full bg-[#e2f6d5] px-3 py-1 font-black text-[#163300]">
                        {formatPanelMode(group.judge_assignment_mode)}
                      </Badge>
                    </div>
                  </div>

                  {/* Submissions */}
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#454745] xl:hidden">Submissions</div>
                    <div className="text-xl font-black">{group.totals?.total_decks || 0}</div>
                  </div>

                  {/* Reports */}
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#454745] xl:hidden">Reports</div>
                    <div className="text-xl font-black">{group.totals?.completed || 0}</div>
                  </div>

                  {/* Assessments */}
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-[#454745] xl:hidden">Assessments</div>
                    <div className="text-xl font-black">{group.totals?.total_evaluations || 0}</div>
                  </div>

                  {/* Action */}
                  <div>
                    <Link href={`/admin/comparison-groups/${group.group_id}`}>
                      <Button
                        variant="outline"
                        className="h-10 w-full rounded-full border-[rgba(14,15,12,0.10)] px-5 text-xs font-black shadow-none hover:border-[#9fe870] hover:bg-white"
                      >
                        Open
                      </Button>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── Create modal ── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-[#0e0f0c]/55 p-3 backdrop-blur-sm sm:p-6">
          <div className="mx-auto flex h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-[28px] bg-white shadow-[rgba(14,15,12,0.22)_0_24px_70px]">

            {/* Modal header */}
            <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] px-5 py-4 sm:flex-row sm:items-start sm:justify-between md:px-6">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-[#454745]">New admin batch</p>
                <h2 className="mt-1 text-3xl font-black tracking-normal">Create review group</h2>
                <p className="mt-1 max-w-2xl text-sm font-bold leading-6 text-[#454745]">
                  Upload PDF pitches, choose the reviewer panel, and create the group in one pass.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="h-10 rounded-full border border-[rgba(14,15,12,0.10)] bg-white px-5 text-sm font-black shadow-none transition hover:border-[#9fe870]"
              >
                Close
              </button>
            </div>

            {/* Modal body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-5 md:p-6">
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
                <div>
                  <label className="text-sm font-black" htmlFor="groupName">
                    Group name
                  </label>
                  <Input
                    id="groupName"
                    value={groupName}
                    onChange={(event) => setGroupName(event.target.value)}
                    placeholder="Example: Demo finalist review"
                    className="mt-2 h-12 rounded-[16px] border-[rgba(14,15,12,0.10)] px-4 text-sm font-bold"
                  />
                </div>

                <div>
                  <div className="text-sm font-black">Track</div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {COMPARISON_TRACKS.map((track) => (
                      <button
                        key={track}
                        type="button"
                        onClick={() => setSelectedTrack(track)}
                        className={[
                          'h-12 rounded-[16px] border px-3 text-sm font-black transition',
                          selectedTrack === track
                            ? 'border-[#25450f] bg-[#9fe870] text-[#123300]'
                            : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] text-[#454745] hover:border-[#9fe870]',
                        ].join(' ')}
                      >
                        {track}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Reviewer panel */}
              <section className="mt-6 rounded-[22px] bg-[#fbfcf8] p-4 md:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h3 className="text-xl font-black">Reviewer panel</h3>
                    <p className="mt-1 text-sm font-bold text-[#454745]">
                      Lock a panel, auto-assign reviewers, or use every judge for calibration.
                    </p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {(['fixed', 'flexible', 'all'] as JudgeAssignmentMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setJudgeAssignmentMode(mode)
                          if (mode !== 'fixed') setSelectedJudgeIds([])
                        }}
                        className={[
                          'h-11 rounded-full border px-4 text-sm font-black transition',
                          judgeAssignmentMode === mode
                            ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                            : 'border-[rgba(14,15,12,0.10)] bg-white text-[#454745] hover:border-[#9fe870]',
                        ].join(' ')}
                      >
                        {formatPanelMode(mode)}
                      </button>
                    ))}
                  </div>
                </div>

                {judgeAssignmentMode === 'fixed' ? (
                  <div className="mt-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-sm font-black text-[#454745]">
                        {selectedJudgeIds.length} selected from {trackJudges.length} available
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 rounded-full border-[rgba(14,15,12,0.10)] px-4 text-xs font-black hover:border-[#9fe870]"
                          onClick={() => setSelectedJudgeIds(trackJudges.map((judge) => judge.judge_id))}
                        >
                          Select track judges
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 rounded-full border-[rgba(14,15,12,0.10)] px-4 text-xs font-black hover:border-[#9fe870]"
                          onClick={() => setSelectedJudgeIds([])}
                        >
                          Clear
                        </Button>
                      </div>
                    </div>

                    <div className="mt-3 grid max-h-[290px] gap-2 overflow-y-auto pr-1 md:grid-cols-2 xl:grid-cols-3">
                      {trackJudges.map((judge) => {
                        const selected = selectedJudgeIds.includes(judge.judge_id)

                        return (
                          <button
                            key={judge.judge_id}
                            type="button"
                            onClick={() => toggleJudge(judge.judge_id)}
                            className={[
                              'min-h-[88px] rounded-[16px] border p-3 text-left transition',
                              selected
                                ? 'border-[#25450f] bg-[#9fe870]'
                                : 'border-[rgba(14,15,12,0.10)] bg-white hover:border-[#9fe870]',
                            ].join(' ')}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="truncate text-base font-black">{judge.name}</div>
                                <div className="mt-1 line-clamp-2 text-xs font-bold text-[#454745]">
                                  {getJudgeSubtitle(judge)}
                                </div>
                              </div>
                              <span className="shrink-0 rounded-full bg-[#fbfcf8] px-2.5 py-1 text-xs font-black">
                                {judge.current_workload || 0}
                              </span>
                            </div>
                          </button>
                        )
                      })}
                    </div>

                    {trackJudges.length === 0 && (
                      <div className="mt-3 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-5 text-sm font-bold text-[#454745]">
                        No judges are available for this track.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 rounded-[18px] bg-white p-4 text-sm font-bold leading-6 text-[#454745]">
                    {judgeAssignmentMode === 'all'
                      ? `Every available judge (${judges.length}) will review each PDF. Use this for calibration or a full benchmark run.`
                      : 'The system will assign judges per PDF from the selected track, using workload as the first balancing signal.'}
                  </div>
                )}
              </section>

              {/* Pitch PDFs */}
              <section className="mt-6 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.15)] bg-[#fbfcf8] p-4 md:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <h3 className="text-xl font-black">Pitch PDFs</h3>
                    <p className="mt-1 text-sm font-bold leading-6 text-[#454745]">
                      PDF decks are added to this group and named before upload.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      multiple
                      className="hidden"
                      onChange={(event) => handleFiles(event.target.files)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 rounded-full border-[rgba(14,15,12,0.10)] px-5 text-xs font-black shadow-none hover:border-[#9fe870]"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Choose PDFs
                    </Button>
                    {queue.length > 0 && (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 rounded-full border-[rgba(14,15,12,0.10)] px-5 text-xs font-black shadow-none hover:border-[#9fe870]"
                        onClick={clearQueue}
                      >
                        Clear queue
                      </Button>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  {[
                    { label: 'Queued', value: queueSummary.total },
                    { label: 'Ready', value: queueSummary.ready },
                    { label: 'Need names', value: queueSummary.needsTeam },
                    { label: 'Uploaded', value: queueSummary.uploaded },
                  ].map(({ label, value }) => (
                    <div key={label} className="rounded-[16px] bg-white p-3">
                      <div className="text-[11px] font-black uppercase tracking-wider text-[#454745]">{label}</div>
                      <div className="mt-1 text-2xl font-black">{value}</div>
                    </div>
                  ))}
                </div>

                {queue.length > 0 && (
                  <div className="mt-4 max-h-[250px] space-y-2 overflow-y-auto pr-1">
                    {queue.map((item, index) => (
                      <div
                        key={item.id}
                        className="grid gap-3 rounded-[16px] border border-[rgba(14,15,12,0.10)] bg-white p-3 lg:grid-cols-[52px_minmax(0,1fr)_minmax(240px,340px)_120px_auto] lg:items-center"
                      >
                        <div className="text-xs font-black text-[#454745]">
                          #{index + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-black">{item.sourceLabel}</div>
                          {item.error && (
                            <div className="mt-1 text-xs font-bold text-[#8a1f1f]">{item.error}</div>
                          )}
                        </div>
                        <Input
                          value={item.teamName}
                          className={[
                            'h-10 rounded-[14px] text-sm font-bold',
                            !hasTeamName(item) ? 'border-[#f4c7c7] bg-[#fff7f7]' : 'border-[rgba(14,15,12,0.10)]',
                          ].join(' ')}
                          onChange={(event) =>
                            updateQueueItem(item.id, { teamName: event.target.value, status: 'pending', error: undefined })
                          }
                          placeholder="Submission name"
                        />
                        <Badge variant="outline" className="w-fit rounded-full px-3 py-1.5 font-black">
                          {!hasTeamName(item) ? 'Needs name' : item.status === 'success' ? 'Uploaded' : item.status}
                        </Badge>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 rounded-full border-[rgba(14,15,12,0.10)] px-4 text-xs font-black hover:border-[#9fe870]"
                          onClick={() => removeQueueItem(item.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Modal footer */}
            <div className="flex flex-col gap-3 border-t border-[rgba(14,15,12,0.10)] p-5 sm:flex-row sm:items-center sm:justify-end md:px-6">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateModal(false)}
                className="h-11 rounded-full border-[rgba(14,15,12,0.10)] px-6 text-sm font-black shadow-none hover:border-[#9fe870]"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleCreateGroup}
                disabled={createDisabled}
                className="h-11 rounded-full bg-[#9fe870] px-7 text-sm font-black text-[#163300] hover:bg-[#8bdd60] disabled:opacity-40"
              >
                {creating ? 'Creating group…' : 'Create review group'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
