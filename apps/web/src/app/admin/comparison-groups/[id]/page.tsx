'use client'

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent, ReactNode, RefObject } from 'react'
import Link from 'next/link'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Download,
  FileDown,
  FileText,
  Gauge,
  ListChecks,
  PlayCircle,
  RefreshCw,
  UploadCloud,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageLoader } from '@/components/layout/page-loader'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import type { DeckContentType } from '@/lib/types'
import {
  resolveJudgeComparisonTracks,
  type ComparisonTrack,
} from '@/lib/workspace/comparison-track'
import {
  getQueueDuplicateKey,
  normalizeSubmissionFiles,
  type SubmissionQueueItem,
  type UploadVersion,
} from '@/lib/workspace/comparison-group-submissions'

type GroupDetailsPayload = {
  group: {
    group_id: string
    name: string
    track: ComparisonTrack
    judge_assignment_mode: 'fixed' | 'flexible' | 'all'
    status: 'draft' | 'running' | 'completed' | 'failed'
    llm_provider: string
    created_at: string
    started_at?: string | null
    completed_at?: string | null
  }
  judges: Array<{
    judge_id: string
    panel_name: string
    position: number
    name: string
    current_workload: number
    title: string
    firm: string
    expertise: string
    years_in_vc: number
    comparison_tracks: ComparisonTrack[]
  }>
  decks: Array<{
    deck_id: string
    team_name: string
    version: string
    content_type: DeckContentType
    source_type: 'upload' | 'external_url'
    status: string
    file_url?: string | null
    evaluations_count: number
    average_score: number | null
    pass_votes: number
    fail_votes: number
    pass_rate: string
    rank: number | null
    created_at: string
  }>
  totals: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

type DeckRow = GroupDetailsPayload['decks'][number]
type RunMode = 'pending' | 'failed' | 'all'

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

type LegacyEvaluationRow = {
  evaluation_id: string
  created_at?: string | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  assignments?: {
    judges?: {
      judge_id?: string
      name?: string
      title?: string | null
      firm?: string | null
      expertise?: string | null
      years_in_vc?: number | null
    } | null
  } | Array<{
    judges?: {
      judge_id?: string
      name?: string
      title?: string | null
      firm?: string | null
      expertise?: string | null
      years_in_vc?: number | null
    } | null
  }> | null
}

type AgentReviewerRow = {
  reviewer_evaluation_id: string
  created_at?: string | null
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: {
    name?: string
    title?: string
    firm?: string
    expertise?: string
    years_in_vc?: number
  } | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  judges?: {
    judge_id?: string
    name?: string
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
  } | Array<{
    judge_id?: string
    name?: string
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
  }> | null
}

type AgentReportRow = {
  report_id: string
  reviewer_evaluations?: AgentReviewerRow[] | null
}

type AssignmentLite = {
  assignment_id: string
  status?: string | null
}

type ReviewerResult = {
  id: string
  createdAt?: string | null
  judgeName: string
  judgeSubtitle: string
  overallScore: number
  passFail: boolean
  recommendVote?: 'Y' | 'N' | null
  comments?: string | null
  pros?: string | null
  cons?: string | null
  recommendations?: string | null
  criterionScores?: Record<string, number> | null
}

type DeckResultDetails = {
  deckId: string
  evaluations: ReviewerResult[]
  assignmentCount: number
  failedCount: number
}

const INTERNAL_VERSION: UploadVersion = 'before'

const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  draft: { bg: '#ffffff', text: '#454745', border: 'rgba(14,15,12,0.12)' },
  running: { bg: '#fff7d6', text: '#5a4700', border: '#f0dda0' },
  completed: { bg: '#e2f6d5', text: '#163300', border: '#c8efb1' },
  failed: { bg: '#fde8e8', text: '#8a1f1f', border: '#f4c7c7' },
  uploaded: { bg: '#ffffff', text: '#454745', border: 'rgba(14,15,12,0.12)' },
  assigned: { bg: '#eef1e8', text: '#30332d', border: '#d9ddd2' },
  evaluating: { bg: '#fff7d6', text: '#5a4700', border: '#f0dda0' },
  pending: { bg: '#ffffff', text: '#454745', border: 'rgba(14,15,12,0.12)' },
  uploading: { bg: '#fff7d6', text: '#5a4700', border: '#f0dda0' },
  success: { bg: '#e2f6d5', text: '#163300', border: '#c8efb1' },
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  running: 'Running',
  completed: 'Report ready',
  failed: 'Needs attention',
  uploaded: 'Ready',
  assigned: 'Queued',
  evaluating: 'Evaluating',
  pending: 'Pending',
  uploading: 'Uploading',
  success: 'Added',
}

function statusLabel(status: string) {
  return STATUS_LABELS[status] || status
}

function StatusPill({ status }: { status: string }) {
  const tone = STATUS_COLORS[status] || STATUS_COLORS.draft

  return (
    <span
      className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-black"
      style={{
        backgroundColor: tone.bg,
        color: tone.text,
        borderColor: tone.border,
      }}
    >
      {statusLabel(status)}
    </span>
  )
}

function formatScore(value?: number | null) {
  return value === null || value === undefined ? '-' : value.toFixed(1)
}

function compactLabel(value: string, max = 22) {
  if (!value) return 'Untitled'
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}...`
}

function formatPanelMode(mode: GroupDetailsPayload['group']['judge_assignment_mode']) {
  if (mode === 'all') return 'All judges'
  if (mode === 'fixed') return 'Fixed panel'
  return 'Auto assigned'
}

function hasResolvedTeamName(item: SubmissionQueueItem, defaultTeamName: string) {
  return Boolean(item.teamName.trim() || defaultTeamName.trim())
}

function formatPdfSize(file?: File | null) {
  if (!file) return 'PDF'
  return `${(file.size / 1024 / 1024).toFixed(2)} MB`
}

function deckEmbedUrl(url?: string | null) {
  if (!url) return null
  const separator = url.includes('#') ? '&' : '#'
  return `${url}${separator}view=FitH&toolbar=0&navpanes=0`
}

function getJudgeSubtitle(judge: JudgeOption | GroupDetailsPayload['judges'][number]) {
  const parts = [judge.title, judge.firm].filter(Boolean)
  return parts.length > 0 ? parts.join(' / ') : judge.expertise || 'Reviewer persona'
}

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function joinList(value?: string[] | null) {
  return Array.isArray(value) ? value.filter(Boolean).join('. ') : ''
}

function compactFeedback(value?: string | null, max = 190) {
  if (!value?.trim()) return 'No written note provided.'
  const cleaned = value.trim()
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}...` : cleaned
}

function getCriterionRows(scores?: Record<string, number> | null) {
  return Object.entries(scores || {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => Number(b[1]) - Number(a[1]))
}

function formatCriterionLabel(label: string) {
  return label.replaceAll('_', ' ')
}

function mapLegacyEvaluation(row: LegacyEvaluationRow): ReviewerResult {
  const assignment = asOne(row.assignments)
  const judge = assignment?.judges
  const subtitle = [judge?.title, judge?.firm].filter(Boolean).join(' / ') || judge?.expertise || 'Reviewer'

  return {
    id: row.evaluation_id,
    createdAt: row.created_at,
    judgeName: judge?.name || 'Reviewer',
    judgeSubtitle: subtitle,
    overallScore: Number(row.overall_score || 0),
    passFail: Boolean(row.pass_fail),
    recommendVote: row.recommend_vote,
    comments: row.comments,
    pros: row.feedback_pros,
    cons: row.feedback_cons,
    recommendations: row.feedback_recommendations,
    criterionScores: row.criterion_scores,
  }
}

function mapAgentReviewer(row: AgentReviewerRow): ReviewerResult {
  const judge = asOne(row.judges)
  const snapshot = row.judge_snapshot || {}
  const subtitle = [judge?.title || snapshot.title, judge?.firm || snapshot.firm].filter(Boolean).join(' / ')
    || judge?.expertise
    || snapshot.expertise
    || 'Agent reviewer'

  return {
    id: row.reviewer_evaluation_id,
    createdAt: row.created_at,
    judgeName: judge?.name || snapshot.name || 'Agent reviewer',
    judgeSubtitle: subtitle,
    overallScore: Number(row.overall_score || 0),
    passFail: Boolean(row.pass_fail),
    recommendVote: row.recommend_vote,
    comments: row.comments,
    pros: joinList(row.pros),
    cons: joinList(row.cons),
    recommendations: joinList(row.recommendations),
    criterionScores: row.criterion_scores,
  }
}

export default function ComparisonGroupDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['super_admin'])

  const [loading, setLoading] = useState(true)
  const [runningMode, setRunningMode] = useState<RunMode | null>(null)
  const [exportingType, setExportingType] = useState<'summary' | 'detailed' | null>(null)
  const [payload, setPayload] = useState<GroupDetailsPayload | null>(null)

  const [availableJudges, setAvailableJudges] = useState<JudgeOption[]>([])
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [uploadQueue, setUploadQueue] = useState<SubmissionQueueItem[]>([])
  const [defaultTeamName, setDefaultTeamName] = useState('')
  const [uploadingDecks, setUploadingDecks] = useState(false)
  const [showAddPdfPanel, setShowAddPdfPanel] = useState(false)
  const [showJudgePanel, setShowJudgePanel] = useState(false)
  const [showExportPanel, setShowExportPanel] = useState(false)
  const [previewDeck, setPreviewDeck] = useState<DeckRow | null>(null)
  const [resultDeck, setResultDeck] = useState<DeckRow | null>(null)
  const [resultDetailsByDeck, setResultDetailsByDeck] = useState<Record<string, DeckResultDetails>>({})
  const [loadingResultDeckId, setLoadingResultDeckId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const initializedJudgeGroupIdRef = useRef<string | null>(null)

  const loadGroup = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setLoading(true)
    }

    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}`)
      if (!response.ok) {
        throw new Error('Failed to load review group')
      }
      const data = await response.json()
      setPayload(data as GroupDetailsPayload)
    } catch (error) {
      console.error(error)
      toast.error('Failed to load review group')
    } finally {
      setLoading(false)
    }
  }, [resolvedParams.id])

  const loadJudges = useCallback(async () => {
    const { data, error } = await supabase
      .from('judges')
      .select('judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits')
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true })

    if (error) {
      console.error(error)
      toast.error('Failed to load judges')
      return
    }

    const resolved = ((data || []) as JudgeOption[]).map((judge) => ({
      ...judge,
      comparison_tracks: resolveJudgeComparisonTracks(judge),
    }))
    setAvailableJudges(resolved)
  }, [])

  useEffect(() => {
    if (!authorized) return
    loadGroup(true)
    loadJudges()
  }, [authorized, loadGroup, loadJudges])

  useEffect(() => {
    if (!authorized) return
    if (!payload) return
    if (payload.group.status !== 'running') return

    const interval = window.setInterval(() => {
      loadGroup(false)
    }, 3000)

    return () => window.clearInterval(interval)
  }, [authorized, payload, loadGroup])

  useEffect(() => {
    if (!payload) return
    if (initializedJudgeGroupIdRef.current === payload.group.group_id) return

    setSelectedJudgeIds(
      payload.group.judge_assignment_mode === 'fixed'
        ? payload.judges.map((judge) => judge.judge_id)
        : []
    )
    initializedJudgeGroupIdRef.current = payload.group.group_id
  }, [payload])

  const derived = useMemo(() => {
    if (!payload) {
      return {
        pdfDecks: [] as DeckRow[],
        rankedDecks: [] as DeckRow[],
        avgScore: null as number | null,
        completedRate: 0,
        passVoteRate: 0,
        totalVotes: 0,
        completedDecks: 0,
        failedDecks: 0,
        inReviewDecks: 0,
        readyDecks: 0,
        reviewedDecks: 0,
        scoreBarData: [] as Array<{ name: string; fullName: string; score: number; rank: number | null; passRate: string }>,
        coverageBarData: [] as Array<{ name: string; fullName: string; evaluations: number }>,
        decisionPieData: [] as Array<{ name: string; value: number; color: string }>,
        statusPieData: [] as Array<{ name: string; value: number; color: string }>,
        scoreDistributionData: [] as Array<{ bucket: string; submissions: number }>,
      }
    }

    const pdfDecks = payload.decks.filter((deck) => deck.content_type === 'pdf')
    const scoredDecks = pdfDecks.filter((deck) => deck.average_score !== null)
    const scoreTotal = scoredDecks.reduce((sum, deck) => sum + (deck.average_score || 0), 0)
    const avgScore = scoredDecks.length > 0 ? Number((scoreTotal / scoredDecks.length).toFixed(2)) : null

    const completedDecks = pdfDecks.filter((deck) => deck.status === 'completed').length
    const failedDecks = pdfDecks.filter((deck) => deck.status === 'failed').length
    const inReviewDecks = pdfDecks.filter((deck) => deck.status === 'assigned' || deck.status === 'evaluating').length
    const readyDecks = pdfDecks.filter((deck) => deck.status === 'uploaded' || deck.status === 'assigned').length
    const reviewedDecks = pdfDecks.filter((deck) => deck.evaluations_count > 0).length

    const completedRate = pdfDecks.length > 0
      ? Number(((completedDecks / pdfDecks.length) * 100).toFixed(1))
      : 0

    const totalPassVotes = pdfDecks.reduce((sum, deck) => sum + deck.pass_votes, 0)
    const totalFailVotes = pdfDecks.reduce((sum, deck) => sum + deck.fail_votes, 0)
    const totalVotes = totalPassVotes + totalFailVotes
    const passVoteRate = totalVotes > 0 ? Number(((totalPassVotes / totalVotes) * 100).toFixed(1)) : 0

    const rankedDecks = [...pdfDecks].sort((a, b) => {
      if (a.rank && b.rank) return a.rank - b.rank
      if (a.rank && !b.rank) return -1
      if (!a.rank && b.rank) return 1
      return (b.average_score || 0) - (a.average_score || 0)
    })

    const scoreBarData = rankedDecks
      .filter((deck) => deck.average_score !== null)
      .slice(0, 12)
      .map((deck) => ({
        name: compactLabel(deck.team_name, 18),
        fullName: deck.team_name,
        score: Number((deck.average_score || 0).toFixed(2)),
        rank: deck.rank,
        passRate: deck.pass_rate,
      }))

    const coverageBarData = rankedDecks
      .filter((deck) => deck.evaluations_count > 0)
      .slice(0, 12)
      .map((deck) => ({
        name: compactLabel(deck.team_name, 18),
        fullName: deck.team_name,
        evaluations: deck.evaluations_count,
      }))

    const decisionPieData = [
      { name: 'Recommended', value: totalPassVotes, color: '#9fe870' },
      { name: 'Review', value: totalFailVotes, color: '#0e0f0c' },
    ].filter((item) => item.value > 0)

    const statusCounts = pdfDecks.reduce<Record<string, number>>((acc, deck) => {
      acc[deck.status] = (acc[deck.status] || 0) + 1
      return acc
    }, {})

    const statusPieData = Object.entries(statusCounts)
      .map(([status, value]) => ({
        name: statusLabel(status),
        value,
        color:
          status === 'completed'
            ? '#9fe870'
            : status === 'failed'
              ? '#f4c7c7'
              : status === 'evaluating' || status === 'assigned'
                ? '#ffd11a'
                : '#e8ebe6',
      }))
      .filter((item) => item.value > 0)

    const values = scoredDecks.map((deck) => deck.average_score || 0)
    let scoreDistributionData: Array<{ bucket: string; submissions: number }> = []

    if (values.length > 0) {
      const bucketCount = 5
      const minValue = Math.min(...values)
      const maxValue = Math.max(...values)
      const span = maxValue - minValue

      if (span === 0) {
        scoreDistributionData = [{ bucket: minValue.toFixed(1), submissions: values.length }]
      } else {
        const step = span / bucketCount

        scoreDistributionData = Array.from({ length: bucketCount }, (_, index) => {
          const start = minValue + index * step
          const end = index === bucketCount - 1 ? maxValue : minValue + (index + 1) * step
          const count = values.filter((value) =>
            value >= start && (index === bucketCount - 1 ? value <= end : value < end)
          ).length

          return {
            bucket: `${start.toFixed(1)}-${end.toFixed(1)}`,
            submissions: count,
          }
        })
      }
    }

    return {
      pdfDecks,
      rankedDecks,
      avgScore,
      completedRate,
      passVoteRate,
      totalVotes,
      completedDecks,
      failedDecks,
      inReviewDecks,
      readyDecks,
      reviewedDecks,
      scoreBarData,
      coverageBarData,
      decisionPieData,
      statusPieData,
      scoreDistributionData,
    }
  }, [payload])

  const currentJudgeIds = useMemo(
    () => payload?.judges.map((judge) => judge.judge_id) || [],
    [payload?.judges]
  )

  const judgeSelectionChanged = useMemo(() => {
    if (selectedJudgeIds.length === 0) return false
    const selected = [...selectedJudgeIds].sort().join(',')
    const current = [...currentJudgeIds].sort().join(',')
    return selected !== current
  }, [selectedJudgeIds, currentJudgeIds])

  const runLocked = payload?.group.status === 'running'
  const canRunReady = !runLocked && runningMode === null && derived.readyDecks > 0
  const canRetryFailed = !runLocked && runningMode === null && derived.failedDecks > 0
  const canRerunAll = !runLocked && runningMode === null && derived.pdfDecks.length > 0

  const queueSummary = useMemo(() => {
    return {
      total: uploadQueue.length,
      readyCount: uploadQueue.filter(
        (item) => item.status !== 'failed' && hasResolvedTeamName(item, defaultTeamName)
      ).length,
      needsTeamCount: uploadQueue.filter(
        (item) => item.status !== 'failed' && !hasResolvedTeamName(item, defaultTeamName)
      ).length,
      addedCount: uploadQueue.filter((item) => item.status === 'success').length,
    }
  }, [uploadQueue, defaultTeamName])

  const handleRun = async (mode: RunMode, judgeIds?: string[]) => {
    setRunningMode(mode)
    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          ...(judgeIds ? { judge_ids: judgeIds } : {}),
        }),
      })

      const runPayload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(runPayload.error || 'Failed to start evaluation')
      }

      toast.success(runPayload.message || 'Evaluation started')
      setResultDetailsByDeck({})
      await loadGroup(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start evaluation'
      toast.error(message)
    } finally {
      setRunningMode(null)
    }
  }

  const handleExport = async (type: 'summary' | 'detailed') => {
    setExportingType(type)
    try {
      const response = await authFetch(`/api/comparison-groups/${resolvedParams.id}/export?type=${type}`)
      if (!response.ok) {
        throw new Error('Failed to export CSV')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${payload?.group.name || 'review-group'}-${type}.csv`
      anchor.click()
      window.URL.revokeObjectURL(url)
      toast.success(`${type} CSV downloaded`)
      setShowExportPanel(false)
    } catch (error) {
      console.error(error)
      toast.error('Export failed')
    } finally {
      setExportingType(null)
    }
  }

  const loadDeckResults = async (deckId: string) => {
    setLoadingResultDeckId(deckId)

    try {
      const [{ data: legacyRows, error: legacyError }, { data: agentReports, error: agentError }, { data: assignments }] = await Promise.all([
        supabase
          .from('evaluations')
          .select(`
            evaluation_id,
            created_at,
            overall_score,
            pass_fail,
            recommend_vote,
            criterion_scores,
            comments,
            feedback_pros,
            feedback_cons,
            feedback_recommendations,
            assignments!inner (
              judges (
                judge_id,
                name,
                title,
                firm,
                years_in_vc,
                expertise
              )
            )
          `)
          .eq('assignments.deck_id', deckId),
        supabase
          .from('evaluation_reports')
          .select(`
            report_id,
            reviewer_evaluations (
              reviewer_evaluation_id,
              created_at,
              judge_id,
              custom_judge_id,
              judge_snapshot,
              overall_score,
              pass_fail,
              recommend_vote,
              criterion_scores,
              comments,
              pros,
              cons,
              recommendations,
              judges (
                judge_id,
                name,
                title,
                firm,
                years_in_vc,
                expertise
              )
            )
          `)
          .eq('deck_id', deckId)
          .order('created_at', { ascending: false }),
        supabase
          .from('assignments')
          .select('assignment_id, status')
          .eq('deck_id', deckId),
      ])

      if (legacyError) throw legacyError
      if (agentError) throw agentError

      const agentEvaluations = ((agentReports || []) as AgentReportRow[]).flatMap((report) =>
        (report.reviewer_evaluations || []).map(mapAgentReviewer)
      )
      const legacyEvaluations = ((legacyRows || []) as LegacyEvaluationRow[]).map(mapLegacyEvaluation)
      const assignmentRows = (assignments || []) as AssignmentLite[]

      setResultDetailsByDeck((previous) => ({
        ...previous,
        [deckId]: {
          deckId,
          evaluations: [...agentEvaluations, ...legacyEvaluations],
          assignmentCount: assignmentRows.length,
          failedCount: assignmentRows.filter((assignment) => assignment.status === 'failed').length,
        },
      }))
    } catch (error) {
      console.error(error)
      toast.error('Failed to load deck results')
    } finally {
      setLoadingResultDeckId(null)
    }
  }

  const openDeckResults = (deck: DeckRow) => {
    setResultDeck(deck)
    if (!resultDetailsByDeck[deck.deck_id]) {
      void loadDeckResults(deck.deck_id)
    }
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudgeIds((previous) =>
      previous.includes(judgeId)
        ? previous.filter((id) => id !== judgeId)
        : [...previous, judgeId]
    )
  }

  const setQueueStatus = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setUploadQueue((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault()
  }

  const handleDrop = (event: DragEvent) => {
    event.preventDefault()
    handleFiles(event.dataTransfer.files)
  }

  const handleFiles = (files: FileList | null) => {
    const normalized = normalizeSubmissionFiles(files).filter((item) => item.contentType === 'pdf')

    if (normalized.length === 0) {
      toast.error('Select PDF files')
      return
    }

    const existing = new Set(uploadQueue.map(getQueueDuplicateKey))
    const uniqueToAdd = normalized
      .map((item) => ({
        ...item,
        teamName: item.teamName || defaultTeamName.trim(),
        version: INTERNAL_VERSION,
      }))
      .filter((item) => !existing.has(getQueueDuplicateKey(item)))

    if (uniqueToAdd.length === 0) {
      toast.error('These PDFs are already in the queue')
      return
    }

    if (uniqueToAdd.length < normalized.length) {
      toast('Some duplicate PDFs were skipped')
    }

    setUploadQueue((previous) => [...previous, ...uniqueToAdd])
  }

  const updateQueueItem = (id: string, patch: Partial<SubmissionQueueItem>) => {
    setUploadQueue((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...patch } : item))
    )
  }

  const removeQueueItem = (id: string) => {
    setUploadQueue((previous) => previous.filter((item) => item.id !== id))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const clearQueue = () => {
    setUploadQueue([])
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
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
    teamCache: Map<string, string>
  ) => {
    if (!payload) {
      throw new Error('Review group is not loaded')
    }

    const resolvedTeamName = item.teamName.trim() || defaultTeamName.trim()
    if (!resolvedTeamName) {
      throw new Error('Submission name is required')
    }

    if (!item.file) {
      throw new Error('PDF file is missing')
    }

    const cachedTeamId = teamCache.get(resolvedTeamName)
    const teamId = cachedTeamId || (await createOrGetTeamId(resolvedTeamName))
    teamCache.set(resolvedTeamName, teamId)

    const extension = item.originalFilename?.split('.').pop()?.toLowerCase() || 'pdf'
    const storagePath = `comparison-groups/${payload.group.group_id}/pdfs/${teamId}-${Date.now()}-${index}.${extension}`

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
        comparison_group_id: payload.group.group_id,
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

  const handleUploadExtraDecks = async () => {
    if (!payload) return

    if (uploadQueue.length === 0) {
      toast.error('Add at least one PDF first')
      return
    }

    if (queueSummary.readyCount === 0) {
      toast.error('Add a submission name before creating')
      return
    }

    setUploadingDecks(true)
    try {
      const teamCache = new Map<string, string>()
      let successCount = 0

      for (let index = 0; index < uploadQueue.length; index += 1) {
        const item = uploadQueue[index]

        if (item.status === 'success') {
          continue
        }

        if (!hasResolvedTeamName(item, defaultTeamName)) {
          setQueueStatus(item.id, { status: 'failed', error: 'Submission name is required' })
          continue
        }

        setQueueStatus(item.id, { status: 'uploading', error: undefined })

        try {
          const deckId = await createSubmissionForQueueItem(item, index, teamCache)
          successCount += 1
          setQueueStatus(item.id, { status: 'success', deckId })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown upload error'
          setQueueStatus(item.id, { status: 'failed', error: message })
        }
      }

      if (successCount > 0) {
        toast.success(`Added ${successCount} PDF${successCount === 1 ? '' : 's'} to this group`)
        await loadGroup(false)
      }
    } finally {
      setUploadingDecks(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening review group" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading review group" />
  }

  if (!payload) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8">
        <div className="mx-auto max-w-4xl">
          <p className="mb-4 text-sm font-semibold text-[#454745]">Review group not found.</p>
          <Link href="/admin/comparison-groups">
            <Button variant="outline">Back to groups</Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/admin/comparison-groups">
                  <Button variant="outline" size="sm" className="rounded-full font-black">
                    Back
                  </Button>
                </Link>
                <StatusPill status={payload.group.status} />
                <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                  {payload.group.track}
                </Badge>
                <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
                  {formatPanelMode(payload.group.judge_assignment_mode)}
                </Badge>
              </div>

              <h1 className="mt-4 max-w-[980px] truncate text-5xl font-black leading-none tracking-normal md:text-6xl">
                {payload.group.name}
              </h1>
              <p className="mt-4 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                Compare PDFs, inspect scoring patterns, and run batch evaluations from one workspace.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => setShowExportPanel(true)} className="h-12 rounded-full px-5 font-black">
                <FileDown className="size-4" />
                Export
              </Button>
              <Button variant="outline" onClick={() => setShowAddPdfPanel(true)} className="h-12 rounded-full px-5 font-black">
                <UploadCloud className="size-4" />
                Add PDFs
              </Button>
              {payload.group.judge_assignment_mode === 'fixed' ? (
                <Button variant="outline" onClick={() => setShowJudgePanel(true)} className="h-12 rounded-full px-5 font-black">
                  <Users className="size-4" />
                  Manage judges
                </Button>
              ) : null}
              <Button
                onClick={() => handleRun('pending')}
                disabled={!canRunReady}
                className="h-12 rounded-full px-5 font-black"
              >
                <PlayCircle className="size-4" />
                {runningMode === 'pending' ? 'Starting' : 'Run ready'}
              </Button>
            </div>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="PDFs" value={derived.pdfDecks.length} icon={<FileText className="size-4" />} />
            <MetricCard label="Reviewed" value={`${derived.reviewedDecks}/${derived.pdfDecks.length}`} icon={<ListChecks className="size-4" />} />
            <MetricCard label="Assessments" value={payload.totals.total_evaluations} icon={<BarChart3 className="size-4" />} />
            <MetricCard label="Average" value={formatScore(derived.avgScore)} icon={<Gauge className="size-4" />} />
            <MetricCard label="Pass rate" value={`${derived.passVoteRate}%`} icon={<Activity className="size-4" />} />
            <MetricCard label="Failed" value={derived.failedDecks} icon={<RefreshCw className="size-4" />} />
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.38fr)_minmax(440px,0.82fr)]">
          <ChartPanel title="Leaderboard" subtitle="Ranked by recommendation votes first, then average score.">
            {derived.scoreBarData.length > 0 ? (
              <ResponsiveContainer width="100%" height={360}>
                <BarChart data={derived.scoreBarData} layout="vertical" margin={{ left: 20, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                  <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis dataKey="name" type="category" width={170} tick={{ fontSize: 11, fontWeight: 800 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }}
                    labelFormatter={(value, points) => {
                      const row = points?.[0]?.payload
                      return row ? `${row.rank ? `#${row.rank} ` : ''}${row.fullName} / ${row.passRate}` : String(value)
                    }}
                  />
                  <Bar dataKey="score" fill="#9fe870" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart label="Run evaluations to populate ranked scores." />
            )}
          </ChartPanel>

          <ChartPanel title="Batch status" subtitle="Readiness and report state across this group.">
            {derived.statusPieData.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-1">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={derived.statusPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={86}
                      dataKey="value"
                      nameKey="name"
                    >
                      {derived.statusPieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="grid gap-2">
                  {derived.statusPieData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between rounded-[18px] bg-[#fbfcf8] px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="size-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm font-black">{item.name}</span>
                      </div>
                      <span className="text-lg font-black">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyChart label="Add PDFs to see batch status." />
            )}
          </ChartPanel>
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(420px,0.74fr)_minmax(0,1.26fr)]">
          <ChartPanel title="Decision mix" subtitle="Total reviewer recommendations across evaluated PDFs.">
            {derived.decisionPieData.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-1">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={derived.decisionPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={86}
                      dataKey="value"
                      nameKey="name"
                    >
                      {derived.decisionPieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="grid gap-2">
                  {derived.decisionPieData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between rounded-[18px] bg-[#fbfcf8] px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="size-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm font-black">{item.name}</span>
                      </div>
                      <span className="text-lg font-black">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyChart label="Reviewer decisions appear after evaluations finish." />
            )}
          </ChartPanel>

          <ChartPanel title="Reviewer coverage" subtitle="How many reviewer assessments each evaluated PDF has.">
            {derived.coverageBarData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={derived.coverageBarData} layout="vertical" margin={{ left: 20, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis dataKey="name" type="category" width={170} tick={{ fontSize: 11, fontWeight: 800 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }}
                    labelFormatter={(value, points) => points?.[0]?.payload?.fullName || String(value)}
                  />
                  <Bar dataKey="evaluations" fill="#0e0f0c" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart label="Reviewer coverage appears after evaluations finish." />
            )}
          </ChartPanel>
        </div>

        <ChartPanel title="Score distribution" subtitle="A histogram of average deck scores, grouped into score bands.">
          {derived.scoreDistributionData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={derived.scoreDistributionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fontWeight: 800 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fontWeight: 800 }} />
                <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                <Bar dataKey="submissions" fill="#9fe870" radius={[12, 12, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart label="Score distribution appears after the batch is scored." />
          )}
        </ChartPanel>

        <Card className="rounded-[32px] border-[rgba(14,15,12,0.10)] bg-white">
          <CardContent className="p-6 md:p-8">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <h2 className="text-2xl font-black tracking-normal">Submission comparison</h2>
                <p className="mt-2 text-sm font-semibold text-[#454745]">
                  Compact rows for scanning. Results open in-place when a deck needs inspection.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                {derived.failedDecks > 0 ? (
                  <Button variant="outline" onClick={() => handleRun('failed')} disabled={!canRetryFailed} className="h-12 rounded-full px-5 font-black">
                    <RefreshCw className="size-4" />
                    {runningMode === 'failed' ? 'Starting' : 'Retry failed'}
                  </Button>
                ) : null}
                <Button variant="outline" onClick={() => handleRun('all')} disabled={!canRerunAll} className="h-12 rounded-full px-5 font-black">
                  <RefreshCw className="size-4" />
                  {runningMode === 'all' ? 'Starting' : 'Re-evaluate all'}
                </Button>
                <Button onClick={() => setShowAddPdfPanel(true)} className="h-12 rounded-full px-5 font-black">
                  <UploadCloud className="size-4" />
                  Add PDFs
                </Button>
              </div>
            </div>

            <div className="mt-7 space-y-3">
              {derived.rankedDecks.length === 0 ? (
                <div className="rounded-[28px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] px-6 py-14 text-center">
                  <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                    <FileText className="size-7" />
                  </div>
                  <h3 className="mt-5 text-2xl font-black">No PDFs in this group</h3>
                  <p className="mt-2 text-sm font-semibold text-[#454745]">
                    Add PDFs before running evaluations.
                  </p>
                  <Button onClick={() => setShowAddPdfPanel(true)} className="mt-6 rounded-full px-6 font-black">
                    Add PDFs
                  </Button>
                </div>
              ) : (
                derived.rankedDecks.map((deck) => (
                  <SubmissionCard
                    key={deck.deck_id}
                    deck={deck}
                    onPreview={() => setPreviewDeck(deck)}
                    onResults={() => openDeckResults(deck)}
                  />
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <PanelSummary
          payload={payload}
          availableJudges={availableJudges}
          onManage={() => setShowJudgePanel(true)}
        />
      </main>

      {showAddPdfPanel ? (
        <AddPdfModal
          queue={uploadQueue}
          queueSummary={queueSummary}
          defaultTeamName={defaultTeamName}
          inputRef={fileInputRef}
          uploading={uploadingDecks}
          onDefaultTeamNameChange={setDefaultTeamName}
          onChooseFiles={() => fileInputRef.current?.click()}
          onFiles={handleFiles}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onQueueItemChange={updateQueueItem}
          onRemove={removeQueueItem}
          onClear={clearQueue}
          onSubmit={handleUploadExtraDecks}
          onClose={() => setShowAddPdfPanel(false)}
        />
      ) : null}

      {showJudgePanel && payload.group.judge_assignment_mode === 'fixed' ? (
        <JudgePanelModal
          currentJudges={payload.judges}
          availableJudges={availableJudges}
          selectedJudgeIds={selectedJudgeIds}
          judgeSelectionChanged={judgeSelectionChanged}
          running={runningMode === 'all'}
          runLocked={runLocked}
          onToggleJudge={toggleJudge}
          onSelectAll={() => setSelectedJudgeIds(availableJudges.map((judge) => judge.judge_id))}
          onReset={() => setSelectedJudgeIds(currentJudgeIds)}
          onClear={() => setSelectedJudgeIds([])}
          onApply={async () => {
            await handleRun('all', selectedJudgeIds)
            setShowJudgePanel(false)
          }}
          onClose={() => setShowJudgePanel(false)}
        />
      ) : null}

      {showExportPanel ? (
        <ExportModal
          exportingType={exportingType}
          onExport={handleExport}
          onClose={() => setShowExportPanel(false)}
        />
      ) : null}

      {resultDeck ? (
        <DeckResultsDrawer
          deck={resultDeck}
          details={resultDetailsByDeck[resultDeck.deck_id]}
          loading={loadingResultDeckId === resultDeck.deck_id}
          onClose={() => setResultDeck(null)}
          onPreview={() => setPreviewDeck(resultDeck)}
        />
      ) : null}

      {previewDeck ? (
        <PdfPreviewModal deck={previewDeck} onClose={() => setPreviewDeck(null)} />
      ) : null}
    </div>
  )
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string
  value: string | number
  icon: ReactNode
}) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-3 text-[#454745]">
        <div className="text-xs font-black uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 truncate text-3xl font-black leading-none">{value}</div>
    </div>
  )
}

function ChartPanel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <h2 className="text-2xl font-black">{title}</h2>
      <p className="mt-1 text-sm font-semibold text-[#454745]">{subtitle}</p>
      <div className="mt-5">{children}</div>
    </section>
  )
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="grid h-[280px] place-items-center rounded-[24px] bg-[#fbfcf8] px-6 text-center text-sm font-semibold text-[#454745]">
      {label}
    </div>
  )
}

function SubmissionCard({
  deck,
  onPreview,
  onResults,
}: {
  deck: DeckRow
  onPreview: () => void
  onResults: () => void
}) {
  return (
    <article className="grid gap-4 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 transition hover:border-[#9fe870] lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[11px] font-black">
            PDF
          </Badge>
          <StatusPill status={deck.status} />
          {deck.rank ? (
            <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-[11px] font-black">
              Rank #{deck.rank}
            </Badge>
          ) : null}
        </div>

        <h3 className="truncate text-xl font-black leading-tight tracking-normal md:text-2xl">
          {deck.team_name || 'Untitled submission'}
        </h3>

        <div className="flex flex-wrap gap-2 text-sm font-bold text-[#454745]">
          <span>Added {new Date(deck.created_at).toLocaleDateString()}</span>
          <span className="text-[#a0a39c]">/</span>
          <span>Score {formatScore(deck.average_score)}</span>
          <span className="text-[#a0a39c]">/</span>
          <span>Pass/fail {deck.pass_votes}/{deck.fail_votes}</span>
          <span className="text-[#a0a39c]">/</span>
          <span>{deck.evaluations_count} evaluations</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
        <Button type="button" variant="outline" size="sm" onClick={onPreview} className="rounded-full font-black">
          Preview
        </Button>
        <Button type="button" size="sm" onClick={onResults} className="rounded-full font-black">
          Results
        </Button>
      </div>
    </article>
  )
}

function PanelSummary({
  payload,
  availableJudges,
  onManage,
}: {
  payload: GroupDetailsPayload
  availableJudges: JudgeOption[]
  onManage: () => void
}) {
  if (payload.group.judge_assignment_mode === 'all') {
    return (
      <Card className="rounded-[28px] bg-white">
        <CardContent className="grid gap-4 p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div>
            <h2 className="text-2xl font-black">All judges mode</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
              Every available judge evaluates each PDF when this batch runs.
            </p>
          </div>
          <div className="rounded-[20px] bg-[#e2f6d5] px-5 py-4 text-center text-[#163300]">
            <div className="text-xs font-black uppercase">Available</div>
            <div className="mt-1 text-3xl font-black">{availableJudges.length}</div>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (payload.group.judge_assignment_mode === 'flexible') {
    return (
      <Card className="rounded-[28px] bg-white">
        <CardContent className="grid gap-4 p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div>
            <h2 className="text-2xl font-black">Auto assigned judges</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
              The system assigns judges per PDF using track fit and workload balance.
            </p>
          </div>
          <div className="rounded-[20px] bg-[#fbfcf8] px-5 py-4 text-center">
            <div className="text-xs font-black uppercase text-[#454745]">Pool</div>
            <div className="mt-1 text-3xl font-black">{availableJudges.length}</div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="rounded-[28px] bg-white">
      <CardContent className="p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <h2 className="text-2xl font-black">Judge panel</h2>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
              Current fixed panel for this batch. Manage it only when you need to re-run with a different panel.
            </p>
          </div>
          <Button variant="outline" onClick={onManage} className="rounded-full font-black">
            Manage panel
          </Button>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {payload.judges.map((judge) => (
            <div key={judge.judge_id} className="rounded-[20px] bg-[#fbfcf8] p-4">
              <div className="text-xs font-black uppercase text-[#454745]">{judge.panel_name}</div>
              <div className="mt-1 text-base font-black">{judge.name}</div>
              <div className="mt-1 text-xs font-bold text-[#454745]">{getJudgeSubtitle(judge)}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function ModalShell({
  title,
  subtitle,
  maxWidth = 'max-w-[760px]',
  children,
  onClose,
}: {
  title: string
  subtitle?: string
  maxWidth?: string
  children: ReactNode
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0e0f0c]/55 p-4 py-8 backdrop-blur-sm sm:p-6">
      <div className={`relative w-full overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px] ${maxWidth}`}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c]"
        >
          <X className="size-4" />
        </button>
        <div className="border-b border-[rgba(14,15,12,0.10)] p-7 pr-16">
          <p className="text-xs font-black uppercase tracking-widest text-[#454745]">Review group</p>
          <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">{title}</h2>
          {subtitle ? <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{subtitle}</p> : null}
        </div>
        <div className="p-7">{children}</div>
      </div>
    </div>
  )
}

function AddPdfModal({
  queue,
  queueSummary,
  defaultTeamName,
  inputRef,
  uploading,
  onDefaultTeamNameChange,
  onChooseFiles,
  onFiles,
  onDragOver,
  onDrop,
  onQueueItemChange,
  onRemove,
  onClear,
  onSubmit,
  onClose,
}: {
  queue: SubmissionQueueItem[]
  queueSummary: { total: number; readyCount: number; needsTeamCount: number; addedCount: number }
  defaultTeamName: string
  inputRef: RefObject<HTMLInputElement | null>
  uploading: boolean
  onDefaultTeamNameChange: (value: string) => void
  onChooseFiles: () => void
  onFiles: (files: FileList | null) => void
  onDragOver: (event: DragEvent) => void
  onDrop: (event: DragEvent) => void
  onQueueItemChange: (id: string, patch: Partial<SubmissionQueueItem>) => void
  onRemove: (id: string) => void
  onClear: () => void
  onSubmit: () => void
  onClose: () => void
}) {
  return (
    <ModalShell
      title="Add PDFs"
      subtitle="This is a PDF-only intake for the current batch. Confirm names before adding them to the group."
      maxWidth="max-w-[980px]"
      onClose={onClose}
    >
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(event) => onFiles(event.target.files)}
      />

      <button
        type="button"
        onClick={onChooseFiles}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className="flex min-h-[150px] w-full items-center justify-between gap-6 rounded-[30px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] p-6 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
      >
        <div>
          <div className="flex items-center gap-3 text-2xl font-black">
            <FileText className="size-7" />
            Choose PDF files
          </div>
          <p className="mt-3 max-w-xl text-sm font-bold leading-6 text-[#454745]">
            Select one PDF or multiple pitch decks to add to this review group.
          </p>
        </div>
        <div className="grid size-16 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
          <UploadCloud className="size-7" />
        </div>
      </button>

      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        {[
          ['Queued', queueSummary.total],
          ['Ready', queueSummary.readyCount],
          ['Need names', queueSummary.needsTeamCount],
          ['Added', queueSummary.addedCount],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[18px] bg-[#fbfcf8] px-4 py-3">
            <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
            <div className="mt-1 text-2xl font-black">{value}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 space-y-2">
        <Label htmlFor="default-submission-name" className="text-sm font-black">Default submission name</Label>
        <Input
          id="default-submission-name"
          value={defaultTeamName}
          onChange={(event) => onDefaultTeamNameChange(event.target.value)}
          placeholder="Optional fallback name for PDFs without a clear filename"
          className="h-12 rounded-2xl px-4 font-semibold"
        />
      </div>

      {queue.length > 0 ? (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                <ListChecks className="size-5" />
              </div>
              <div>
                <h3 className="text-xl font-black">Upload queue</h3>
                <p className="text-sm font-semibold text-[#454745]">Confirm names before adding PDFs.</p>
              </div>
            </div>
            <Button type="button" variant="outline" onClick={onClear} disabled={uploading} className="rounded-full font-black">
              Clear queue
            </Button>
          </div>

          <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
            {queue.map((item) => (
              <div
                key={item.id}
                className="grid gap-4 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 lg:grid-cols-[minmax(0,1fr)_180px_110px]"
              >
                <div className="space-y-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge variant="outline" className="rounded-full px-3 py-1 font-black">PDF</Badge>
                    <span className="truncate text-sm font-bold text-[#454745]">
                      {item.sourceLabel} / {formatPdfSize(item.file)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-black">Submission name</Label>
                    <Input
                      value={item.teamName}
                      disabled={uploading}
                      className={[
                        'h-12 rounded-2xl px-4 font-semibold',
                        !hasResolvedTeamName(item, defaultTeamName) ? 'border-[#f4c7c7] bg-[#fff7f7]' : '',
                      ].join(' ')}
                      onChange={(event) =>
                        onQueueItemChange(item.id, {
                          teamName: event.target.value,
                          status: 'pending',
                          error: undefined,
                        })
                      }
                      placeholder="Company or project name"
                    />
                  </div>
                  {item.error ? <p className="text-sm font-bold text-[#8a1f1f]">{item.error}</p> : null}
                </div>

                <div className="rounded-[18px] bg-white p-4">
                  <div className="text-xs font-black uppercase text-[#545752]">Version</div>
                  <div className="mt-2 text-lg font-black">Initial pitch</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-[#454745]">
                    Review groups use a fixed pitch version.
                  </p>
                </div>

                <div className="flex items-start justify-between gap-3 lg:flex-col lg:items-end">
                  {!hasResolvedTeamName(item, defaultTeamName) ? (
                    <span className="inline-flex items-center rounded-full border border-[#f4c7c7] bg-[#fde8e8] px-3 py-1 text-xs font-black text-[#8a1f1f]">
                      needs name
                    </span>
                  ) : (
                    <StatusPill status={item.status} />
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onRemove(item.id)}
                    disabled={uploading}
                    aria-label={`Remove ${item.sourceLabel}`}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-7 flex flex-wrap gap-3 border-t border-[rgba(14,15,12,0.10)] pt-5">
        <Button
          type="button"
          onClick={onSubmit}
          disabled={uploading || queue.length === 0 || queueSummary.readyCount === 0}
          className="h-12 px-7 text-base"
        >
          {uploading ? 'Adding PDFs...' : 'Add PDFs to group'}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} className="h-12 px-7 text-base">
          Close
        </Button>
      </div>
    </ModalShell>
  )
}

function JudgePanelModal({
  currentJudges,
  availableJudges,
  selectedJudgeIds,
  judgeSelectionChanged,
  running,
  runLocked,
  onToggleJudge,
  onSelectAll,
  onReset,
  onClear,
  onApply,
  onClose,
}: {
  currentJudges: GroupDetailsPayload['judges']
  availableJudges: JudgeOption[]
  selectedJudgeIds: string[]
  judgeSelectionChanged: boolean
  running: boolean
  runLocked: boolean
  onToggleJudge: (judgeId: string) => void
  onSelectAll: () => void
  onReset: () => void
  onClear: () => void
  onApply: () => void
  onClose: () => void
}) {
  return (
    <ModalShell
      title="Manage judge panel"
      subtitle="Changing the panel is a secondary action because it normally happens less often than reviewing results."
      maxWidth="max-w-[1040px]"
      onClose={onClose}
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        <section className="rounded-[24px] bg-[#fbfcf8] p-5">
          <h3 className="text-xl font-black">Current panel</h3>
          <div className="mt-4 space-y-3">
            {currentJudges.map((judge) => (
              <div key={judge.judge_id} className="rounded-[18px] bg-white p-4">
                <div className="text-xs font-black uppercase text-[#454745]">{judge.panel_name}</div>
                <div className="mt-1 text-base font-black">{judge.name}</div>
                <div className="mt-1 text-xs font-bold text-[#454745]">{getJudgeSubtitle(judge)}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-xl font-black">Select judges</h3>
              <p className="mt-1 text-sm font-semibold text-[#454745]">{selectedJudgeIds.length} selected</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onSelectAll} className="rounded-full font-black">All</Button>
              <Button type="button" variant="outline" size="sm" onClick={onReset} className="rounded-full font-black">Reset</Button>
              <Button type="button" variant="outline" size="sm" onClick={onClear} className="rounded-full font-black">Clear</Button>
            </div>
          </div>

          <div className="mt-4 grid max-h-[440px] gap-2 overflow-y-auto pr-1 md:grid-cols-2">
            {availableJudges.map((judge) => {
              const selected = selectedJudgeIds.includes(judge.judge_id)
              return (
                <button
                  key={judge.judge_id}
                  type="button"
                  onClick={() => onToggleJudge(judge.judge_id)}
                  className={`rounded-[18px] border p-4 text-left transition ${
                    selected
                      ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                      : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-black">{judge.name}</div>
                      <div className={`mt-1 line-clamp-2 text-xs font-bold ${selected ? 'text-[#163300]/75' : 'text-[#454745]'}`}>
                        {getJudgeSubtitle(judge)}
                      </div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-black ${selected ? 'bg-[#163300]/15' : 'bg-white'}`}>
                      {judge.current_workload || 0}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      </div>

      <div className="mt-7 flex flex-wrap gap-3 border-t border-[rgba(14,15,12,0.10)] pt-5">
        <Button
          type="button"
          onClick={onApply}
          disabled={running || runLocked || selectedJudgeIds.length === 0 || !judgeSelectionChanged}
          className="h-12 px-7 text-base"
        >
          {running ? 'Starting...' : 'Apply panel and re-evaluate'}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} className="h-12 px-7 text-base">
          Cancel
        </Button>
      </div>
    </ModalShell>
  )
}

function ExportModal({
  exportingType,
  onExport,
  onClose,
}: {
  exportingType: 'summary' | 'detailed' | null
  onExport: (type: 'summary' | 'detailed') => void
  onClose: () => void
}) {
  return (
    <ModalShell
      title="Export results"
      subtitle="Export is useful, but not part of the everyday comparison task, so it stays out of the main workspace."
      maxWidth="max-w-[620px]"
      onClose={onClose}
    >
      <div className="grid gap-3">
        <button
          type="button"
          onClick={() => onExport('summary')}
          disabled={exportingType !== null}
          className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8] disabled:opacity-50"
        >
          <div className="text-lg font-black">Summary CSV</div>
          <p className="mt-1 text-sm font-semibold text-[#454745]">One row per submission with rank, score, votes, and status.</p>
        </button>
        <button
          type="button"
          onClick={() => onExport('detailed')}
          disabled={exportingType !== null}
          className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8] disabled:opacity-50"
        >
          <div className="text-lg font-black">Detailed CSV</div>
          <p className="mt-1 text-sm font-semibold text-[#454745]">Reviewer-level rows for deeper analysis outside the app.</p>
        </button>
      </div>
    </ModalShell>
  )
}

function DeckResultsDrawer({
  deck,
  details,
  loading,
  onClose,
  onPreview,
}: {
  deck: DeckRow
  details?: DeckResultDetails
  loading: boolean
  onClose: () => void
  onPreview: () => void
}) {
  const evaluations = details?.evaluations || []
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null)
  const selectedEvaluation = evaluations.find((evaluation) => evaluation.id === selectedEvaluationId) || evaluations[0] || null
  const averageScore = evaluations.length > 0
    ? evaluations.reduce((sum, evaluation) => sum + evaluation.overallScore, 0) / evaluations.length
    : deck.average_score
  const passCount = evaluations.filter((evaluation) => evaluation.passFail).length
  const failCount = evaluations.length - passCount
  const reviewerScoreData = evaluations.map((evaluation) => ({
    name: compactLabel(evaluation.judgeName, 18),
    fullName: evaluation.judgeName,
    score: Number(evaluation.overallScore.toFixed(1)),
  }))
  const decisionData = [
    { name: 'Recommended', value: passCount, color: '#9fe870' },
    { name: 'Review', value: failCount, color: '#0e0f0c' },
  ].filter((item) => item.value > 0)

  useEffect(() => {
    if (evaluations.length === 0) {
      setSelectedEvaluationId(null)
      return
    }

    if (!selectedEvaluationId || !evaluations.some((evaluation) => evaluation.id === selectedEvaluationId)) {
      setSelectedEvaluationId(evaluations[0].id)
    }
  }, [evaluations, selectedEvaluationId])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e0f0c]/55 p-4 backdrop-blur-sm sm:p-6">
      <section className="flex max-h-[92vh] w-full max-w-[1240px] flex-col overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <div className="border-b border-[rgba(14,15,12,0.10)] p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={deck.status} />
                {deck.rank ? (
                  <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-[11px] font-black">
                    Rank #{deck.rank}
                  </Badge>
                ) : null}
              </div>
              <h2 className="mt-3 truncate text-2xl font-black leading-tight">{deck.team_name || 'Untitled submission'}</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">Report workspace with reviewer scores, criteria signals, and notes.</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close results"
              className="grid size-9 shrink-0 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5]"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onPreview} className="rounded-full font-black">
              Preview PDF
            </Button>
            <Button asChild variant="outline" size="sm" className="rounded-full font-black">
              <Link href={`/admin/decks/${deck.deck_id}/results`}>
                <ArrowUpRight className="size-4" />
                Full page
              </Link>
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="grid min-h-[300px] place-items-center rounded-[24px] bg-[#fbfcf8] text-sm font-black text-[#454745]">
              Loading results...
            </div>
          ) : evaluations.length === 0 ? (
            <div className="rounded-[24px] bg-[#fbfcf8] p-8 text-center">
              <h3 className="text-xl font-black">No reviewer results yet</h3>
              <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                Run evaluations or retry failed jobs, then reopen this panel to inspect judge feedback here.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_320px]">
                <OverallDeckScorePanel
                  score={averageScore}
                  passCount={passCount}
                  failCount={failCount}
                  assignmentCount={details?.assignmentCount || evaluations.length}
                  failedCount={details?.failedCount || 0}
                />
                <ReportGraphPanel title="Reviewer scores" subtitle="Score spread across this deck's reviewer panel.">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={reviewerScoreData} layout="vertical" margin={{ left: 10, right: 18 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.10)" />
                      <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 11, fontWeight: 700 }} />
                      <YAxis dataKey="name" type="category" width={130} tick={{ fontSize: 11, fontWeight: 800 }} />
                      <Tooltip
                        contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }}
                        labelFormatter={(value, points) => points?.[0]?.payload?.fullName || String(value)}
                      />
                      <Bar dataKey="score" fill="#9fe870" radius={[0, 12, 12, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ReportGraphPanel>
                <ReportGraphPanel title="Decision mix" subtitle="Reviewer recommendation outcome.">
                  {decisionData.length > 0 ? (
                    <div className="grid gap-3">
                      <ResponsiveContainer width="100%" height={160}>
                        <PieChart>
                          <Pie
                            data={decisionData}
                            cx="50%"
                            cy="50%"
                            innerRadius={44}
                            outerRadius={66}
                            dataKey="value"
                            nameKey="name"
                          >
                            {decisionData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)' }} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="grid gap-2">
                        {decisionData.map((item) => (
                          <div key={item.name} className="flex items-center justify-between rounded-[16px] bg-white px-3 py-2">
                            <div className="flex items-center gap-2 text-sm font-black">
                              <span className="size-3 rounded-full" style={{ backgroundColor: item.color }} />
                              {item.name}
                            </div>
                            <div className="text-lg font-black">{item.value}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <EmptyChart label="No decisions yet." />
                  )}
                </ReportGraphPanel>
              </div>

              <div className="flex max-w-full gap-2 overflow-x-auto">
                {evaluations.map((evaluation, index) => {
                  const selected = selectedEvaluation?.id === evaluation.id
                  return (
                    <button
                      key={evaluation.id}
                      type="button"
                      onClick={() => setSelectedEvaluationId(evaluation.id)}
                      className={`shrink-0 rounded-full px-4 py-2 text-xs font-black transition ${
                        selected ? 'bg-[#0e0f0c] text-white' : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                      }`}
                    >
                      {evaluation.judgeName || `Review ${index + 1}`}
                      <span className={selected ? 'ml-2 text-[#9fe870]' : 'ml-2 text-[#0e0f0c]'}>
                        {formatScore(evaluation.overallScore)}
                      </span>
                    </button>
                  )
                })}
              </div>

              {selectedEvaluation ? <EvaluationReportWorkspace evaluation={selectedEvaluation} /> : null}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function OverallDeckScorePanel({
  score,
  passCount,
  failCount,
  assignmentCount,
  failedCount,
}: {
  score?: number | null
  passCount: number
  failCount: number
  assignmentCount: number
  failedCount: number
}) {
  return (
    <section className="rounded-[28px] bg-[#0e0f0c] p-5 text-white">
      <div className="text-sm font-black text-white/55">Deck average</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={score || 0} sizeClassName="size-40" valueClassName="text-4xl" />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <DarkMetric label="Pass" value={passCount} />
        <DarkMetric label="Review" value={failCount} />
        <DarkMetric label="Jobs" value={assignmentCount} />
        <DarkMetric label="Failed" value={failedCount} />
      </div>
    </section>
  )
}

function DarkMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[16px] bg-white/10 px-3 py-2">
      <div className="text-[11px] font-black uppercase text-white/55">{label}</div>
      <div className="mt-1 text-lg font-black text-white">{value}</div>
    </div>
  )
}

function ReportGraphPanel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="rounded-[28px] bg-[#fbfcf8] p-5">
      <h3 className="text-lg font-black">{title}</h3>
      <p className="mt-1 text-xs font-semibold leading-5 text-[#454745]">{subtitle}</p>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function EvaluationReportWorkspace({ evaluation }: { evaluation: ReviewerResult }) {
  return (
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-black">{evaluation.judgeName}</h3>
            <Badge variant={evaluation.passFail ? 'secondary' : 'outline'} className="rounded-full px-3 py-1 font-black">
              {evaluation.passFail ? 'Recommended' : 'Needs review'}
            </Badge>
            <Badge variant="outline" className="rounded-full px-3 py-1 font-black">
              {evaluation.recommendVote ? `Vote ${evaluation.recommendVote}` : 'No vote'}
            </Badge>
          </div>
          <p className="mt-1 max-w-3xl text-sm font-semibold text-[#454745]">{evaluation.judgeSubtitle}</p>
        </div>
        {evaluation.createdAt ? (
          <div className="text-xs font-bold text-[#454745]">{new Date(evaluation.createdAt).toLocaleString()}</div>
        ) : null}
      </div>

      <div className="pt-5">
        <EvaluationSummary evaluation={evaluation} />
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
          <ReviewerScorePanel evaluation={evaluation} />
          <div className="space-y-4">
            <CriteriaOverview scores={evaluation.criterionScores} />
            <div className="grid gap-4 xl:grid-cols-3">
              <ReportText title="Strengths" value={evaluation.pros || evaluation.comments} />
              <ReportText title="Concerns" value={evaluation.cons} />
              <ReportText title="Recommendations" value={evaluation.recommendations} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function EvaluationSummary({ evaluation }: { evaluation: ReviewerResult }) {
  const rows = getCriterionRows(evaluation.criterionScores)
  const strongest = rows[0]
  const weakest = rows[rows.length - 1]
  const average = rows.length
    ? rows.reduce((sum, [, value]) => sum + Number(value), 0) / rows.length
    : null

  return (
    <section className="mb-4 rounded-[24px] bg-[#fbfcf8] p-4">
      <div className="text-sm font-black text-[#454745]">Evaluation summary</div>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <MetricSummary label="Decision" value={evaluation.passFail ? 'Recommended' : 'Not recommended'} />
        <MetricSummary label="Criteria average" value={formatScore(average)} />
        <MetricSummary label="Strongest signal" value={strongest ? formatCriterionLabel(strongest[0]) : '-'} />
        <MetricSummary label="Needs review" value={weakest ? formatCriterionLabel(weakest[0]) : '-'} />
      </div>
    </section>
  )
}

function ReviewerScorePanel({ evaluation }: { evaluation: ReviewerResult }) {
  return (
    <div className="rounded-[28px] bg-[#0e0f0c] p-6 text-white">
      <div className="text-sm font-black text-white/55">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={evaluation.overallScore} sizeClassName="size-44" valueClassName="text-5xl" />
      </div>
      <Badge className="mt-5 bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]">
        {evaluation.passFail ? 'Recommended' : 'Not recommended'}
      </Badge>
      <div className="mt-5 space-y-2 text-sm font-bold text-white/70">
        <div>{evaluation.judgeName}</div>
        <div>{evaluation.judgeSubtitle}</div>
      </div>
    </div>
  )
}

function CriteriaOverview({ scores }: { scores?: Record<string, number> | null }) {
  const rows = getCriterionRows(scores).slice(0, 6)

  if (rows.length === 0) {
    return (
      <div className="rounded-[28px] bg-[#fbfcf8] p-5">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <p className="mt-2 text-sm font-semibold text-[#454745]">No criterion breakdown is available for this report.</p>
      </div>
    )
  }

  return (
    <div className="rounded-[28px] bg-[#fbfcf8] p-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <div className="text-xs font-bold text-[#454745]">out of 10</div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-24 items-center gap-4 rounded-[22px] bg-white p-4">
            <ScoreDonut score={Number(value)} sizeClassName="size-16 shrink-0" valueClassName="text-base" />
            <div className="min-w-0">
              <div className="truncate text-sm font-black capitalize text-[#0e0f0c]">
                {formatCriterionLabel(label)}
              </div>
              <div className="mt-1 text-xs font-bold text-[#454745]">
                {Number(value) >= 7 ? 'Strong signal' : Number(value) >= 5 ? 'Moderate signal' : 'Needs review'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ScoreDonut({
  score,
  sizeClassName,
  valueClassName,
}: {
  score: number
  sizeClassName: string
  valueClassName: string
}) {
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : 0
  const degrees = safeScore * 36

  return (
    <div
      className={`grid place-items-center rounded-full ${sizeClassName}`}
      style={{ background: `conic-gradient(#9fe870 0deg ${degrees}deg, rgba(255,255,255,0.16) ${degrees}deg 360deg)` }}
    >
      <div className="grid size-[72%] place-items-center rounded-full bg-[#0e0f0c] text-white">
        <div className={`font-black leading-none ${valueClassName}`}>{safeScore.toFixed(1)}</div>
      </div>
    </div>
  )
}

function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-3">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 truncate text-sm font-black capitalize text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function ReportText({ title, value }: { title: string; value?: string | null }) {
  return (
    <section className="min-h-36 rounded-[24px] bg-[#fbfcf8] p-5">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#0e0f0c]">
        {compactFeedback(value, 420)}
      </p>
    </section>
  )
}

function PdfPreviewModal({ deck, onClose }: { deck: DeckRow; onClose: () => void }) {
  const previewUrl = deckEmbedUrl(deck.file_url)
  const fileName = `${deck.team_name || 'pitch-deck'}.pdf`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0e0f0c]/55 p-4 backdrop-blur-sm sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="size-5 text-[#454745]" />
              <h2 className="truncate text-2xl font-black">PDF preview</h2>
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-[#454745]">
              {deck.team_name}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {deck.file_url ? (
              <>
                <Button asChild variant="outline">
                  <a href={deck.file_url} target="_blank" rel="noreferrer">
                    <ArrowUpRight className="size-4" />
                    Open
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href={deck.file_url} download={fileName}>
                    <Download className="size-4" />
                    Download
                  </a>
                </Button>
              </>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="grid size-10 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] shadow-sm transition hover:bg-[#e2f6d5]"
              aria-label="Close PDF preview"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {previewUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-4">
            <div className="h-[72vh] min-h-[520px] overflow-hidden rounded-[24px] border border-white/10 bg-[#fbfcf8]">
              <iframe
                title={`${deck.team_name || 'Pitch'} PDF preview`}
                src={previewUrl}
                className="h-full w-full border-0 bg-[#fbfcf8]"
              />
            </div>
          </div>
        ) : (
          <div className="grid min-h-[520px] place-items-center p-8 text-center text-sm font-semibold text-[#454745]">
            No PDF is attached to this submission.
          </div>
        )}
      </div>
    </div>
  )
}
