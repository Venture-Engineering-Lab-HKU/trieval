'use client'

import { useState, useEffect, use, useMemo, useRef, useCallback } from 'react'
import type { FormEvent, RefObject } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  ArrowLeft,
  Braces,
  Copy,
  Download,
  Eye,
  FileText,
  Layers3,
  Plus,
  RefreshCw,
  RotateCcw,
  UsersRound,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import type { LLMProvider } from '@/lib/types'
import { isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { DOCUMENT_UPLOAD_ACCEPT, materialTitle, resolveFileContentType } from '@/lib/workspace/materials'
import { getEvaluationReportModeLabel, getReportModeFromEvidence, normalizeEvaluationReportMode } from '@/lib/evaluation/evaluation-report-mode'
import { getNextVersionName, formatVersionName } from '@/lib/versions/version-format'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import {
  EvaluationResultsView,
  type EvaluationResultsReport,
} from '@/components/evaluation/evaluation-results-view'
import {
  BranchRail,
  DeckModal,
  safeFilePart,
  type BranchPayload,
  type EvaluationReport,
} from '@/components/submissions/submission-report-workspace'
import {
  SubmissionDetailDrawer,
  SubmissionDetailFooter,
  SubmissionDetailModal,
} from '@/components/submissions/submission-detail'
import { ControlledPayloadInspector } from '@/components/evaluation/controlled-input-panel'
import {
  SubmissionFormSection,
  SubmissionOptionCards,
  SubmissionUploadDropzone,
} from '@/components/submissions/submission-wizard'

// ─── Types ───────────────────────────────────────────────────────────────────

interface EvaluationWithJudge {
  evaluation_id: string
  score_novelty?: number
  score_usefulness?: number
  score_team?: number
  score_market?: number
  score_traction?: number
  score_financials?: number
  score_story_design?: number
  criterion_scores?: Record<string, number>
  overall_score: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  comments?: string | null
  rejection_reasons?: string[]
  recommend_vote?: 'Y' | 'N'
  evaluation_depth?: 'fast' | 'detailed' | null
  evaluation_profile_id?: string | null
  pass_fail: boolean
  created_at?: string
  visual_evidence?: EvaluationResultsReport['visual_evidence']
  assignments: {
    judges: {
      name: string
      judge_id: string
      personality?: string
      expertise?: string
      years_in_vc?: number
      title?: string
      firm?: string
    }
  }
}

type AgentReviewerEvaluation = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: {
    judge_id?: string
    name?: string
    personality?: string
    expertise?: string
    years_in_vc?: number
    title?: string
    firm?: string
  } | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  rejection_reasons?: string[] | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  raw_response?: unknown
  reviewer_rubric_evaluations?: Array<{
    rubric_id: string
    rubric_name: string
    run_mode?: 'fast' | 'detailed' | 'full' | null
    overall_score?: number | null
    recommendation?: string | null
    strengths?: string[] | null
    concerns?: string[] | null
    recommendations?: string[] | null
    judge_specific_take?: string | null
    visual_grounding?: string | null
    criterion_scores?: Record<string, number | null> | null
    criterion_reasoning?: Record<string, string> | null
    slide_references?: Array<{ slide_number?: number | string; reason?: string }> | null
    repaired_json?: boolean | null
    error?: string | null
    raw_response?: unknown
  }> | null
  created_at: string
  judges?: {
    judge_id: string
    name: string
    personality?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    title?: string | null
    firm?: string | null
  } | Array<{
    judge_id: string
    name: string
    personality?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    title?: string | null
    firm?: string | null
  }> | null
}

type AgentRubricEvaluationRow = NonNullable<AgentReviewerEvaluation['reviewer_rubric_evaluations']>[number] & {
  reviewer_evaluation_id: string
}

type AgentReport = {
  report_id: string
  created_at: string
  deck_id?: string
  average_score?: number
  decision?: 'recommended' | 'not_recommended' | 'partial'
  evaluation_jobs?: {
    job_id?: string
    evaluation_depth?: 'fast' | 'detailed' | null
    evaluation_profile_id?: string | null
  } | Array<{
    job_id?: string
    evaluation_depth?: 'fast' | 'detailed' | null
    evaluation_profile_id?: string | null
  }> | null
  reviewer_evaluations?: AgentReviewerEvaluation[] | null
}

type DeckVersionRow = {
  deck_id: string
  team_id?: string | null
  status: string
  file_url?: string | null
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  request_notes?: string | null
  created_at: string
  branch_name?: string | null
  branch_notes?: string | null
  branch_order?: number | null
  branch_created_from_deck_id?: string | null
  cohort_id?: string | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
}

type VersionLegacyEvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  created_at: string
  assignments: { deck_id?: string | null } | Array<{ deck_id?: string | null }>
}

interface AssignmentWithJudgeLite {
  assignment_id: string
  status: 'pending' | 'completed' | 'failed'
  assignment_type?: 'ai' | 'human' | null
  judges?: { judge_id: string; name?: string; title?: string; firm?: string } | null
}

interface DeckWithTeam {
  deck_id: string
  team_id?: string | null
  version: string
  status: string
  file_url?: string | null
  extracted_text?: string
  branch_name?: string | null
  branch_notes?: string | null
  branch_order?: number | null
  branch_created_from_deck_id?: string | null
  cohort_id?: string | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  submitted_by_user_id?: string | null
  request_notes?: string | null
  created_at?: string | null
  teams?: { team_name?: string | null } | null
  cohorts?: { name?: string | null } | null
}

type EvaluationDepth = 'fast' | 'detailed'

type EvaluationProfileOption = {
  profile_id: string
  name: string
  description?: string | null
  purpose?: string | null
  is_default?: boolean
}

const SYSTEM_PROFILE_ID = 'venture-pitch-review'
const SYSTEM_PROFILE_OPTION: EvaluationProfileOption = {
  profile_id: SYSTEM_PROFILE_ID,
  name: 'Startup Event Admission',
  description: 'Default review setup for startup pitch decks.',
  purpose: 'Evaluate investor readiness, evidence, narrative, execution risk, and deck quality.',
  is_default: true,
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function asOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function joinFeedback(value: string[] | null | undefined): string {
  return Array.isArray(value) ? value.filter(Boolean).join('. ') : ''
}

function mapRubricRows(rows: AgentReviewerEvaluation['reviewer_rubric_evaluations']): EvaluationResultsReport['visual_evidence'] {
  if (!Array.isArray(rows) || rows.length === 0) return null
  return rows.map((row) => {
    const raw = asRecord(row.raw_response) || {}
    return {
      rubric_id: row.rubric_id,
      rubric_name: row.rubric_name,
      score: row.overall_score ?? (typeof raw.overall_score === 'number' ? raw.overall_score : null),
      run_mode: row.run_mode ?? (typeof raw.run_mode === 'string' ? raw.run_mode : null),
      recommendation: row.recommendation ?? (typeof raw.recommendation === 'string' ? raw.recommendation : null),
      strengths: firstStringArray(row.strengths, raw.strengths),
      concerns: firstStringArray(row.concerns, raw.concerns),
      recommendations: firstStringArray(row.recommendations, raw.recommendations),
      visual_grounding: row.visual_grounding ?? (typeof raw.overall_visual_grounding === 'string' ? raw.overall_visual_grounding : null),
      judge_specific_take: row.judge_specific_take ?? (typeof raw.judge_specific_take === 'string' ? raw.judge_specific_take : null),
      criterion_scores: nonEmptyRecord(row.criterion_scores) || asNumberRecord(raw.scores),
      criterion_reasoning: nonEmptyRecord(row.criterion_reasoning) || asStringRecord(raw.criterion_reasoning),
      slide_references: firstSlideReferences(row.slide_references, raw.slide_references),
      repaired_json: Boolean(row.repaired_json || raw.repaired_json),
      error: row.error ?? (typeof raw.error === 'string' ? raw.error : null),
      raw_response: row.raw_response ?? null,
    }
  })
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function firstStringArray(...values: unknown[]): string[] {
  for (const value of values) {
    const items = asStringArray(value)
    if (items.length > 0) return items
  }
  return []
}

function nonEmptyRecord<T extends Record<string, unknown>>(value?: T | null): T | null {
  return value && Object.keys(value).length > 0 ? value : null
}

function asNumberRecord(value: unknown): Record<string, number | null> | null {
  const record = asRecord(value)
  if (!record) return null
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'number' || item === null)) as Record<string, number | null>
}

function asStringRecord(value: unknown): Record<string, string> | null {
  const record = asRecord(value)
  if (!record) return null
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'string')) as Record<string, string>
}

function asSlideReferences(value: unknown): Array<{ slide_number?: number | string; reason?: string }> | null {
  if (!Array.isArray(value)) return null
  const output: Array<{ slide_number?: number | string; reason?: string }> = []
  for (const item of value) {
    const record = asRecord(item)
    if (!record) continue
    const slideNumber = record.slide_number
    const reason = record.reason
    output.push({
      slide_number: typeof slideNumber === 'string' || typeof slideNumber === 'number' ? slideNumber : undefined,
      reason: typeof reason === 'string' ? reason : undefined,
    })
  }
  return output
}

function firstSlideReferences(...values: unknown[]): Array<{ slide_number?: number | string; reason?: string }> | null {
  for (const value of values) {
    const items = asSlideReferences(value)
    if (items?.length) return items
  }
  return null
}

function mapRawResponseRows(rawResponse: unknown): EvaluationResultsReport['visual_evidence'] {
  const response = asRecord(rawResponse)
  const rows = response?.rows
  if (!Array.isArray(rows) || rows.length === 0) return null

  return rows.map((row) => {
    const record = asRecord(row) || {}
    return {
      rubric_id: typeof record.rubric_id === 'string' ? record.rubric_id : 'rubric',
      rubric_name: typeof record.rubric_name === 'string' ? record.rubric_name : 'Rubric',
      score: typeof record.overall_score === 'number' ? record.overall_score : null,
      run_mode: typeof record.run_mode === 'string' ? record.run_mode : null,
      recommendation: typeof record.recommendation === 'string' ? record.recommendation : null,
      strengths: asStringArray(record.strengths),
      concerns: asStringArray(record.concerns),
      recommendations: asStringArray(record.recommendations),
      visual_grounding: typeof record.overall_visual_grounding === 'string' ? record.overall_visual_grounding : null,
      judge_specific_take: typeof record.judge_specific_take === 'string' ? record.judge_specific_take : null,
      criterion_scores: asNumberRecord(record.scores),
      criterion_reasoning: asStringRecord(record.criterion_reasoning),
      slide_references: asSlideReferences(record.slide_references),
      repaired_json: Boolean(record.repaired_json),
      error: typeof record.error === 'string' ? record.error : null,
      raw_response: record,
    }
  })
}

function mapAgentReviewerToEvaluation(
  reviewer: AgentReviewerEvaluation,
  evaluationDepth?: 'fast' | 'detailed' | null,
  evaluationProfileId?: string | null
): EvaluationWithJudge {
  const systemJudge = asOne(reviewer.judges)
  const snapshot = reviewer.judge_snapshot || {}
  const judgeId = systemJudge?.judge_id || reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : snapshot.judge_id || '')
  const judgeName = systemJudge?.name || snapshot.name || 'Agent reviewer'

  return {
    evaluation_id: reviewer.reviewer_evaluation_id,
    criterion_scores: reviewer.criterion_scores || {},
    created_at: reviewer.created_at,
    visual_evidence: mapRubricRows(reviewer.reviewer_rubric_evaluations) || mapRawResponseRows(reviewer.raw_response),
    overall_score: Number(reviewer.overall_score || 0),
    feedback_pros: joinFeedback(reviewer.pros),
    feedback_cons: joinFeedback(reviewer.cons),
    feedback_recommendations: joinFeedback(reviewer.recommendations),
    comments: reviewer.comments,
    rejection_reasons: reviewer.rejection_reasons || [],
    recommend_vote: reviewer.recommend_vote || (reviewer.pass_fail ? 'Y' : 'N'),
    evaluation_depth: evaluationDepth || normalizeEvaluationReportMode(
      reviewer.reviewer_rubric_evaluations?.find((row) => row.run_mode)?.run_mode
    ) || 'fast',
    evaluation_profile_id: evaluationProfileId || null,
    pass_fail: reviewer.pass_fail,
    assignments: {
      judges: {
        judge_id: judgeId,
        name: judgeName,
        personality: systemJudge?.personality || snapshot.personality,
        expertise: systemJudge?.expertise || snapshot.expertise,
        years_in_vc: systemJudge?.years_in_vc || snapshot.years_in_vc,
        title: systemJudge?.title || snapshot.title,
        firm: systemJudge?.firm || snapshot.firm,
      },
    },
  }
}

function toEvaluationResultsReport(evaluation: EvaluationWithJudge): EvaluationResultsReport {
  return {
    evaluation_id: evaluation.evaluation_id,
    overall_score: evaluation.overall_score,
    pass_fail: evaluation.pass_fail,
    recommend_vote: evaluation.recommend_vote,
    feedback_pros: evaluation.feedback_pros,
    feedback_cons: evaluation.feedback_cons,
    feedback_recommendations: evaluation.feedback_recommendations,
    comments: evaluation.comments ?? null,
    rejection_reasons: evaluation.rejection_reasons || [],
    created_at: evaluation.created_at || new Date().toISOString(),
    criterion_scores: getDisplayScores(evaluation),
    assignment_type: 'ai',
    panel_name: 'Agent reviewer panel',
    evaluation_depth: evaluation.evaluation_depth || 'fast',
    judge_name: evaluation.assignments?.judges?.name || 'Reviewer',
    judge_id: evaluation.assignments?.judges?.judge_id || null,
    judge_title: evaluation.assignments?.judges?.title || null,
    judge_firm: evaluation.assignments?.judges?.firm || null,
    judge_expertise: evaluation.assignments?.judges?.expertise || null,
    judge_personality: evaluation.assignments?.judges?.personality || null,
    judge_years_in_vc: evaluation.assignments?.judges?.years_in_vc ?? null,
    raw_response: null,
    visual_evidence: evaluation.visual_evidence || null,
  }
}

function getDisplayScores(evaluation: EvaluationWithJudge): Record<string, number> {
  if (evaluation.criterion_scores && Object.keys(evaluation.criterion_scores).length > 0) {
    return evaluation.criterion_scores
  }
  const legacy: Record<string, number> = {}
  if (evaluation.score_novelty) legacy['novelty'] = evaluation.score_novelty
  if (evaluation.score_usefulness) legacy['usefulness'] = evaluation.score_usefulness
  if (evaluation.score_team) legacy['team'] = evaluation.score_team
  if (evaluation.score_market) legacy['market'] = evaluation.score_market
  if (evaluation.score_traction) legacy['traction'] = evaluation.score_traction
  if (evaluation.score_financials) legacy['financials'] = evaluation.score_financials
  if (evaluation.score_story_design) legacy['presentation'] = evaluation.score_story_design
  return legacy
}

function compactFileName(url?: string | null) {
  if (!url) return 'deck'
  try {
    const pathname = new URL(url).pathname
    return decodeURIComponent(pathname.split('/').pop() || 'deck')
  } catch {
    return url.split('/').pop() || 'deck'
  }
}

function legacyVoteLabel(value?: 'Y' | 'N' | null, passFail?: boolean) {
  if (value === 'Y') return 'Yes'
  if (value === 'N') return 'No'
  return passFail ? 'Yes' : 'No'
}

function makeVersionReportFromAgent(report: AgentReport): EvaluationReport | null {
  if (!report.report_id || typeof report.average_score !== 'number') return null
  const job = asOne(report.evaluation_jobs)
  return {
    evaluation_id: report.report_id,
    evaluation_job_id: job?.job_id || null,
    overall_score: report.average_score,
    pass_fail: report.decision === 'recommended',
    recommend_vote: report.decision === 'recommended' ? 'Y' : 'N',
    feedback_pros: null,
    feedback_cons: null,
    feedback_recommendations: null,
    comments: null,
    rejection_reasons: [],
    created_at: report.created_at,
    criterion_scores: null,
    evaluation_depth: normalizeEvaluationReportMode(job?.evaluation_depth) || 'fast',
    assignment_type: 'ai',
    panel_name: 'Reviewer panel',
    judge_name: 'Panel average',
  }
}

function makeVersionReportFromLegacy(row: VersionLegacyEvaluationRow): EvaluationReport {
  return {
    evaluation_id: row.evaluation_id,
    overall_score: row.overall_score,
    pass_fail: row.pass_fail,
    recommend_vote: row.recommend_vote || (row.pass_fail ? 'Y' : 'N'),
    feedback_pros: null,
    feedback_cons: null,
    feedback_recommendations: null,
    comments: null,
    rejection_reasons: [],
    created_at: row.created_at,
    criterion_scores: null,
    evaluation_depth: 'fast',
    assignment_type: 'ai',
    panel_name: 'Legacy evaluation',
    judge_name: 'Reviewer',
  }
}

function toBranchPayload(row: DeckVersionRow, latestReport: EvaluationReport | null): BranchPayload {
  return {
    branch_id: row.deck_id,
    branch_name: formatVersionName(row.branch_name, row.branch_order),
    branch_notes: row.branch_notes,
    branch_order: row.branch_order || 1,
    branch_created_from_deck_id: row.branch_created_from_deck_id,
    status: row.status,
    file_url: row.file_url,
    cohort_id: row.cohort_id,
    content_type: row.content_type,
    source_type: row.source_type,
    requested_evaluation_mode: row.requested_evaluation_mode || 'ai',
    request_notes: row.request_notes,
    created_at: row.created_at,
    latest_report: latestReport,
    reports: latestReport ? [latestReport] : [],
  }
}

function RawDataModal({
  deck,
  versions,
  reports,
  evaluations,
  onClose,
}: {
  deck: DeckWithTeam
  versions: BranchPayload[]
  reports: EvaluationResultsReport[]
  evaluations: EvaluationWithJudge[]
  onClose: () => void
}) {
  const [showPayload, setShowPayload] = useState(false)
  const selectedVersion = versions.find((version) => version.branch_id === deck.deck_id)
  const evaluationJobId = selectedVersion?.latest_report?.evaluation_job_id || null
  const payload = {
    deck: {
      deck_id: deck.deck_id,
      team_id: deck.team_id,
      team_name: deck.team_id ? deck.teams?.team_name || null : null,
      version: deck.version,
      branch_name: deck.branch_name,
      branch_order: deck.branch_order,
      status: deck.status,
      file_url: deck.file_url,
      content_type: deck.content_type,
      source_type: deck.source_type,
      requested_evaluation_mode: deck.requested_evaluation_mode,
    },
    versions: versions.map((version) => ({
      version_id: version.branch_id,
      version_name: version.branch_name,
      order: version.branch_order,
      status: version.status,
      score: version.latest_report?.overall_score ?? null,
      file_url: version.file_url,
      content_type: version.content_type,
    })),
    selected_version_reports: reports,
    selected_version_source_rows: evaluations,
    evaluation_job_id: evaluationJobId,
  }
  const json = JSON.stringify(payload, null, 2)

  return (
    <SubmissionDetailModal onClose={onClose} maxWidthClassName="max-w-[980px]" alignClassName="items-start overflow-y-auto py-8 sm:p-8">
      <div className="flex max-h-[88vh] flex-col overflow-hidden rounded-[32px] bg-[#fbfcf8]">
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.12)] bg-white p-5 pr-16">
          <div>
            <div className="flex items-center gap-2">
              <Braces className="size-4 text-[#454745]" />
              <h2 className="text-2xl font-black">Raw data</h2>
            </div>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Technical payload for the selected version. This stays out of the main report.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {evaluationJobId ? <Button type="button" variant="outline" size="sm" onClick={() => setShowPayload(true)}><Eye className="size-4" /> View AI input</Button> : null}
            <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(json)}><Copy className="size-4" /> Copy</Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
              <div className="text-xs font-black uppercase text-[#454745]">Version</div>
              <div className="mt-1 text-xl font-black">{formatVersionName(deck.branch_name, deck.branch_order)}</div>
            </div>
            <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
              <div className="text-xs font-black uppercase text-[#454745]">Reports</div>
              <div className="mt-1 text-xl font-black">{reports.length}</div>
            </div>
            <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
              <div className="text-xs font-black uppercase text-[#454745]">Versions</div>
              <div className="mt-1 text-xl font-black">{versions.length}</div>
            </div>
          </div>
          <pre className="mt-4 max-h-[520px] overflow-auto rounded-[24px] bg-[#0e0f0c] p-5 text-xs font-semibold leading-relaxed text-white/80">
            {json}
          </pre>
        </div>
      </div>
      {showPayload && evaluationJobId ? <ControlledPayloadInspector jobId={evaluationJobId} onClose={() => setShowPayload(false)} /> : null}
    </SubmissionDetailModal>
  )
}

function AddVersionModal({
  branchName,
  branchNotes,
  branchFile,
  inputRef,
  adding,
  onNameChange,
  onNotesChange,
  onFileChange,
  onCancel,
  onSubmit,
}: {
  branchName: string
  branchNotes: string
  branchFile: File | null
  inputRef: RefObject<HTMLInputElement | null>
  adding: boolean
  onNameChange: (value: string) => void
  onNotesChange: (value: string) => void
  onFileChange: (file: File | null) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <SubmissionDetailModal onClose={onCancel}>
      <div className="p-8">
        <p className="text-xs font-black uppercase tracking-widest text-[#454745]">New version</p>
        <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">Add a revised pitch</h2>
        <p className="mt-2 text-sm font-semibold text-[#454745]">
          Upload the revised file here; it will be tracked as another version of this submission.
        </p>
        <form className="mt-7 space-y-5" onSubmit={onSubmit}>
          <SubmissionFormSection title="Version label" description="Use a label that makes comparison easy.">
            <Input value={branchName} onChange={(event) => onNameChange(event.target.value)} placeholder="Version 2, investor revision..." className="h-12 rounded-2xl px-4 text-sm font-semibold" />
          </SubmissionFormSection>
          <SubmissionFormSection title="What changed" description="Optional short note for the version history.">
            <Input value={branchNotes} onChange={(event) => onNotesChange(event.target.value)} placeholder="Updated traction, pricing, customer proof..." className="h-12 rounded-2xl px-4 text-sm font-semibold" />
          </SubmissionFormSection>
          <SubmissionFormSection title="Revised file" description="Upload the updated PDF or image.">
            <input ref={inputRef} type="file" accept={DOCUMENT_UPLOAD_ACCEPT} className="hidden" onChange={(event) => onFileChange(event.target.files?.[0] || null)} />
            <SubmissionUploadDropzone
              title="Choose a file"
              actionLabel="Choose file"
              fileLabel={branchFile ? branchFile.name : undefined}
              description={branchFile ? `${materialTitle(resolveFileContentType(branchFile))} · ${(branchFile.size / 1024 / 1024).toFixed(2)} MB` : 'Upload the revised PDF or image file.'}
              onClick={() => inputRef.current?.click()}
            />
          </SubmissionFormSection>
          <SubmissionDetailFooter
            primaryLabel={adding ? 'Creating...' : 'Create version'}
            primaryDisabled={adding}
            primaryType="submit"
            secondaryLabel="Cancel"
            secondaryAction={onCancel}
          />
        </form>
      </div>
    </SubmissionDetailModal>
  )
}

function ReEvaluationModal({
  profiles,
  selectedProfileId,
  currentProfileId,
  evaluationDepth,
  starting,
  onProfileChange,
  onEvaluationDepthChange,
  onCancel,
  onStart,
}: {
  profiles: EvaluationProfileOption[]
  selectedProfileId: string
  currentProfileId: string
  evaluationDepth: EvaluationDepth
  starting: boolean
  onProfileChange: (profileId: string) => void
  onEvaluationDepthChange: (depth: EvaluationDepth) => void
  onCancel: () => void
  onStart: () => void
}) {
  const selectedProfile = profiles.find((profile) => profile.profile_id === selectedProfileId)
    || SYSTEM_PROFILE_OPTION
  const profileChanged = selectedProfileId !== currentProfileId

  return (
    <SubmissionDetailModal onClose={onCancel} maxWidthClassName="max-w-[680px]" alignClassName="items-start overflow-y-auto py-10 sm:p-8">
      <div className="p-8">
        <p className="text-xs font-black uppercase tracking-widest text-[#454745]">Re-evaluate</p>
        <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">Choose the evaluation setup</h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
          The current report profile is selected by default. Choose another profile if this run needs a different rubric, prompt, or judge group.
        </p>

        <div className="mt-7 space-y-5">
          <SubmissionFormSection
            title="Evaluation profile"
            description="The selected profile controls the rubric, evaluator instructions, and available judges."
          >
            <div className="grid gap-3 rounded-[22px] bg-[#fbfcf8] p-5">
              <select
                value={selectedProfileId}
                onChange={(event) => onProfileChange(event.target.value)}
                className="h-14 w-full rounded-2xl border border-[rgba(14,15,12,0.14)] bg-white px-5 text-base font-black text-[#0e0f0c]"
                aria-label="Select evaluation profile"
              >
                {profiles.map((profile) => (
                  <option key={profile.profile_id} value={profile.profile_id}>
                    {profile.name}{profile.profile_id === currentProfileId ? ' · current report' : ''}
                  </option>
                ))}
              </select>
              <div className="rounded-[18px] bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-xl font-black">{selectedProfile.name}</div>
                  {selectedProfileId === currentProfileId ? (
                    <Badge className="border-transparent bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]">
                      Current report profile
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                  {selectedProfile.description || selectedProfile.purpose || 'This profile controls the rubric, evaluator instructions, and judge group.'}
                </p>
                {profileChanged ? (
                  <p className="mt-2 text-xs font-black uppercase tracking-wide text-[#6b6f69]">
                    Judges will be selected from this profile instead of reusing the previous panel.
                  </p>
                ) : null}
              </div>
            </div>
          </SubmissionFormSection>

          <SubmissionFormSection
            title="Evaluation depth"
            description="Fast returns concise results. Detailed uses the same selected profile with fuller reasoning."
          >
            <SubmissionOptionCards
              value={evaluationDepth}
              onChange={onEvaluationDepthChange}
              columnsClassName="sm:grid-cols-2"
              options={[
                {
                  value: 'fast',
                  label: 'Fast',
                  description: 'Required scores and concise judge feedback.',
                },
                {
                  value: 'detailed',
                  label: 'Detailed',
                  description: 'Fuller judge reasoning and recommendations.',
                },
              ]}
            />
          </SubmissionFormSection>

          <SubmissionDetailFooter
            primaryLabel={starting ? 'Starting...' : 'Start re-evaluation'}
            primaryDisabled={starting}
            primaryAction={onStart}
            secondaryLabel="Cancel"
            secondaryAction={onCancel}
          />
        </div>
      </div>
    </SubmissionDetailModal>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['super_admin'])
  const searchParams = useSearchParams()
  const autoGenerateRequested = searchParams.get('auto_generate') === '1'
  const autoGenerateTriggeredRef = useRef(false)
  const defaultProviderLoadedRef = useRef(false)
  const versionInputRef = useRef<HTMLInputElement>(null)

  const [deck, setDeck] = useState<DeckWithTeam | null>(null)
  const [versions, setVersions] = useState<BranchPayload[]>([])
  const [evaluations, setEvaluations] = useState<EvaluationWithJudge[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [reEvaluating, setReEvaluating] = useState(false)
  const [showReEvaluation, setShowReEvaluation] = useState(false)
  const [evaluationProfiles, setEvaluationProfiles] = useState<EvaluationProfileOption[]>([SYSTEM_PROFILE_OPTION])
  const [selectedReEvaluationProfileId, setSelectedReEvaluationProfileId] = useState(SYSTEM_PROFILE_ID)
  const [reEvaluationDepth, setReEvaluationDepth] = useState<EvaluationDepth>('fast')
  const [addingVersion, setAddingVersion] = useState(false)
  const [selectedLLMProvider, setSelectedLLMProvider] = useState<LLMProvider>('openai-gpt-oss-120b')
  const [assignmentCount, setAssignmentCount] = useState(0)
  const [pendingAiAssignmentCount, setPendingAiAssignmentCount] = useState(0)
  const [failedAssignments, setFailedAssignments] = useState<AssignmentWithJudgeLite[]>([])
  const [selectedEvaluationId, setSelectedEvaluationId] = useState<string | null>(null)
  const [showDeckPanel, setShowDeckPanel] = useState(false)
  const [showVersionsPanel, setShowVersionsPanel] = useState(false)
  const [showAddVersion, setShowAddVersion] = useState(false)
  const [showRawData, setShowRawData] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [branchNotes, setBranchNotes] = useState('')
  const [branchFile, setBranchFile] = useState<File | null>(null)

  const selectedEvaluation = useMemo(
    () => evaluations.find((e) => e.evaluation_id === selectedEvaluationId) || evaluations[0] || null,
    [evaluations, selectedEvaluationId]
  )
  const currentReportProfileId = selectedEvaluation?.evaluation_profile_id || SYSTEM_PROFILE_ID

  const selectedBranch = useMemo(
    () => versions.find((version) => version.branch_id === deck?.deck_id) || versions[0] || null,
    [deck?.deck_id, versions]
  )

  const resultReports = useMemo(() => {
    return evaluations.map(toEvaluationResultsReport)
  }, [evaluations])

  const fetchResults = useCallback(async () => {
    try {
      const { data: deckData, error: deckError } = await supabase
        .from('decks')
        .select('*, teams(team_name), cohorts(name)')
        .eq('deck_id', resolvedParams.id)
        .single()

      if (deckError) throw deckError

      const normalizedDeck = {
        ...deckData,
        teams: Array.isArray(deckData.teams) ? deckData.teams[0] : deckData.teams,
        cohorts: Array.isArray(deckData.cohorts) ? deckData.cohorts[0] : deckData.cohorts,
      } as DeckWithTeam

      setDeck(normalizedDeck)

      const rootDeckId = normalizedDeck.branch_created_from_deck_id || normalizedDeck.deck_id
      let versionQuery = supabase
        .from('decks')
        .select(`
          deck_id,
          team_id,
          status,
          file_url,
          requested_evaluation_mode,
          request_notes,
          created_at,
          branch_name,
          branch_notes,
          branch_order,
          branch_created_from_deck_id,
          cohort_id,
          content_type,
          source_type
        `)
        .order('branch_order', { ascending: true })
        .order('created_at', { ascending: true })

      versionQuery = normalizedDeck.team_id
        ? versionQuery.eq('team_id', normalizedDeck.team_id)
        : versionQuery.or(`deck_id.eq.${rootDeckId},branch_created_from_deck_id.eq.${rootDeckId}`)

      const { data: versionRowsData } = await versionQuery
      const versionRows = ([...((versionRowsData || []) as DeckVersionRow[])]).sort((left, right) =>
        (left.branch_order || 1) === (right.branch_order || 1)
          ? new Date(left.created_at).getTime() - new Date(right.created_at).getTime()
          : (left.branch_order || 1) - (right.branch_order || 1)
      )

      if (!versionRows.some((row) => row.deck_id === normalizedDeck.deck_id)) {
        versionRows.push({
          deck_id: normalizedDeck.deck_id,
          team_id: normalizedDeck.team_id,
          status: normalizedDeck.status,
          file_url: normalizedDeck.file_url,
          requested_evaluation_mode: normalizedDeck.requested_evaluation_mode,
          request_notes: normalizedDeck.request_notes,
          created_at: normalizedDeck.created_at || new Date().toISOString(),
          branch_name: normalizedDeck.branch_name,
          branch_notes: normalizedDeck.branch_notes,
          branch_order: normalizedDeck.branch_order,
          branch_created_from_deck_id: normalizedDeck.branch_created_from_deck_id,
          cohort_id: normalizedDeck.cohort_id,
          content_type: normalizedDeck.content_type,
          source_type: normalizedDeck.source_type,
        })
      }

      const versionDeckIds = versionRows.map((row) => row.deck_id)
      const latestReportByDeckId = new Map<string, EvaluationReport>()

      if (versionDeckIds.length > 0) {
        const { data: versionAgentReports } = await supabase
          .from('evaluation_reports')
          .select(`
            report_id,
            deck_id,
            average_score,
            decision,
            created_at,
            evaluation_jobs (
              job_id,
              evaluation_depth,
              evaluation_profile_id
            )
          `)
          .in('deck_id', versionDeckIds)
          .order('created_at', { ascending: false })

        for (const report of ((versionAgentReports || []) as AgentReport[])) {
          if (!report.deck_id || latestReportByDeckId.has(report.deck_id)) continue
          const latest = makeVersionReportFromAgent(report)
          if (latest) latestReportByDeckId.set(report.deck_id, latest)
        }

        const { data: versionLegacyEvaluations } = await supabase
          .from('evaluations')
          .select(`
            evaluation_id,
            overall_score,
            pass_fail,
            recommend_vote,
            created_at,
            assignments!inner (deck_id)
          `)
          .in('assignments.deck_id', versionDeckIds)
          .order('created_at', { ascending: false })

        for (const evaluation of ((versionLegacyEvaluations || []) as VersionLegacyEvaluationRow[])) {
          const assignment = asOne(evaluation.assignments)
          const deckId = assignment?.deck_id
          if (!deckId || latestReportByDeckId.has(deckId)) continue
          latestReportByDeckId.set(deckId, makeVersionReportFromLegacy(evaluation))
        }
      }

      setVersions(versionRows.map((row) => toBranchPayload(row, latestReportByDeckId.get(row.deck_id) || null)))

      const { data: evaluationsData } = await supabase
        .from('evaluations')
        .select(`
          *,
          assignments!inner (
            assignment_id,
            judges (judge_id, name, title, firm, years_in_vc, expertise, personality)
          )
        `)
        .eq('assignments.deck_id', resolvedParams.id)

      const legacyEvaluations = (evaluationsData || []) as EvaluationWithJudge[]

      const { data: agentReportsData } = await supabase
        .from('evaluation_reports')
        .select(`
          report_id,
          created_at,
          evaluation_jobs (
            job_id,
            evaluation_depth,
            evaluation_profile_id
          ),
          reviewer_evaluations (
            reviewer_evaluation_id,
            judge_id,
            custom_judge_id,
            judge_snapshot,
            overall_score,
            pass_fail,
            recommend_vote,
            criterion_scores,
            comments,
            rejection_reasons,
            pros,
            cons,
            recommendations,
            raw_response,
            reviewer_rubric_evaluations (
              rubric_id,
              rubric_name,
              run_mode,
              overall_score,
              recommendation,
              strengths,
              concerns,
              recommendations,
              judge_specific_take,
              visual_grounding,
              criterion_scores,
              criterion_reasoning,
              slide_references,
              repaired_json,
              error,
              raw_response
            ),
            created_at,
            judges (judge_id, name, title, firm, years_in_vc, expertise, personality)
          )
        `)
        .eq('deck_id', resolvedParams.id)
        .order('created_at', { ascending: false })

      const agentReports = (agentReportsData || []) as AgentReport[]
      const reportProfileIds = Array.from(new Set(
        agentReports
          .map((report) => asOne(report.evaluation_jobs)?.evaluation_profile_id)
          .filter((profileId): profileId is string => typeof profileId === 'string' && profileId.length > 0)
      ))
      const profileRowsById = new Map<string, EvaluationProfileOption>()

      if (normalizedDeck.submitted_by_user_id) {
        const { data: ownerProfileRows, error: ownerProfilesError } = await supabase
          .from('evaluation_profiles')
          .select('profile_id, name, description, purpose, is_default')
          .eq('owner_user_id', normalizedDeck.submitted_by_user_id)
          .neq('status', 'archived')
          .order('is_default', { ascending: false })
          .order('updated_at', { ascending: false })

        if (ownerProfilesError) {
          console.error('Error loading evaluation profiles:', ownerProfilesError)
        } else {
          for (const profile of (ownerProfileRows || []) as EvaluationProfileOption[]) {
            profileRowsById.set(profile.profile_id, profile)
          }
        }
      }

      const missingReportProfileIds = reportProfileIds.filter((profileId) => !profileRowsById.has(profileId))
      if (missingReportProfileIds.length > 0) {
        const { data: reportProfileRows, error: reportProfilesError } = await supabase
          .from('evaluation_profiles')
          .select('profile_id, name, description, purpose, is_default')
          .in('profile_id', missingReportProfileIds)
          .neq('status', 'archived')

        if (reportProfilesError) {
          console.error('Error loading report evaluation profiles:', reportProfilesError)
        } else {
          for (const profile of (reportProfileRows || []) as EvaluationProfileOption[]) {
            profileRowsById.set(profile.profile_id, profile)
          }
        }
      }

      setEvaluationProfiles([SYSTEM_PROFILE_OPTION, ...profileRowsById.values()])

      const reviewerIds = agentReports
        .flatMap((report) => report.reviewer_evaluations || [])
        .map((reviewer) => reviewer.reviewer_evaluation_id)
      const rubricRowsByReviewerId = new Map<string, AgentRubricEvaluationRow[]>()

      if (reviewerIds.length > 0) {
        const { data: rubricRows } = await supabase
          .from('reviewer_rubric_evaluations')
          .select(`
            reviewer_evaluation_id,
            rubric_id,
            rubric_name,
            run_mode,
            overall_score,
            recommendation,
            strengths,
            concerns,
            recommendations,
            judge_specific_take,
            visual_grounding,
            criterion_scores,
            criterion_reasoning,
            slide_references,
            repaired_json,
            error,
            raw_response
          `)
          .in('reviewer_evaluation_id', reviewerIds)

        for (const row of ((rubricRows || []) as AgentRubricEvaluationRow[])) {
          const current = rubricRowsByReviewerId.get(row.reviewer_evaluation_id) || []
          current.push(row)
          rubricRowsByReviewerId.set(row.reviewer_evaluation_id, current)
        }
      }

      const agentEvaluations = agentReports.flatMap((report) => {
        const reportJob = asOne(report.evaluation_jobs)
        const evaluationDepth = normalizeEvaluationReportMode(reportJob?.evaluation_depth) || null
        return (report.reviewer_evaluations || []).map((reviewer) => mapAgentReviewerToEvaluation({
          ...reviewer,
          reviewer_rubric_evaluations: rubricRowsByReviewerId.get(reviewer.reviewer_evaluation_id) || reviewer.reviewer_rubric_evaluations,
        }, evaluationDepth, reportJob?.evaluation_profile_id))
      })

      const allEvaluations = [...agentEvaluations, ...legacyEvaluations.map((evaluation) => ({
        ...evaluation,
        evaluation_depth: 'fast' as const,
      }))]
      setEvaluations(allEvaluations)

      const { data: assignmentsData } = await supabase
        .from('assignments')
        .select('assignment_id, assignment_type, status, judges(judge_id, name, title, firm)')
        .eq('deck_id', resolvedParams.id)

      setAssignmentCount(assignmentsData?.length || 0)
      const pendingAi = (assignmentsData as AssignmentWithJudgeLite[] | null)?.filter(
        (a) => a.status === 'pending' && ((a.assignment_type || 'ai') === 'ai')
      ).length || 0
      setPendingAiAssignmentCount(pendingAi)
      setFailedAssignments((assignmentsData as AssignmentWithJudgeLite[] | null)?.filter((a) => a.status === 'failed') || [])
    } catch (error) {
      console.error('Error fetching results:', error)
    } finally {
      setLoading(false)
    }
  }, [resolvedParams.id])

  useEffect(() => {
    if (!authorized) return
    fetchResults()
  }, [authorized, fetchResults])

  useEffect(() => {
    if (!authorized) return
    if (deck?.status === 'evaluating') {
      const id = setInterval(() => { fetchResults() }, 3000)
      return () => clearInterval(id)
    }
  }, [authorized, deck?.status, fetchResults])

  useEffect(() => {
    if (!authorized || defaultProviderLoadedRef.current) return
    const load = async () => {
      try {
        const response = await authFetch('/api/settings/evaluation')
        if (!response.ok) return
        const data = await response.json()
        if (isKnownLLMProvider(data.defaultLlmProvider)) setSelectedLLMProvider(data.defaultLlmProvider)
      } catch { /* use default */ } finally {
        defaultProviderLoadedRef.current = true
      }
    }
    void load()
  }, [authorized])

  useEffect(() => {
    if (!authorized || !autoGenerateRequested || !deck || loading || generating) return
    if (autoGenerateTriggeredRef.current) return
    if (deck.status === 'assigned' && pendingAiAssignmentCount > 0) {
      autoGenerateTriggeredRef.current = true
      void handleGenerateEvaluations()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoGenerateRequested, authorized, deck, generating, loading, pendingAiAssignmentCount])

  const handleGenerateEvaluations = async () => {
    if (!deck) return
    setGenerating(true)
    try {
      const response = await authFetch('/api/evaluations/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deck_id: deck.deck_id, llm_provider: selectedLLMProvider }),
      })
      if (!response.ok) throw new Error('Failed to generate evaluations')
      await fetchResults()
    } catch (error) {
      console.error('Error generating evaluations:', error)
    } finally {
      setGenerating(false)
    }
  }

  const openReEvaluationModal = () => {
    const availableProfileId = evaluationProfiles.some((profile) => profile.profile_id === currentReportProfileId)
      ? currentReportProfileId
      : SYSTEM_PROFILE_ID
    setSelectedReEvaluationProfileId(availableProfileId)
    setReEvaluationDepth(selectedEvaluation?.evaluation_depth === 'detailed' ? 'detailed' : 'fast')
    setShowReEvaluation(true)
  }

  const handleReEvaluate = async () => {
    if (!deck) return
    setReEvaluating(true)
    try {
      const response = await authFetch('/api/evaluations/re-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: deck.deck_id,
          llm_provider: selectedLLMProvider,
          use_same_judges: selectedReEvaluationProfileId === currentReportProfileId,
          visual_analysis: false,
          evaluation_depth: reEvaluationDepth,
          evaluation_profile_id: selectedReEvaluationProfileId,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to re-evaluate')
      }
      setShowReEvaluation(false)
      toast.success(payload.message || 'Re-evaluation started')
      setTimeout(() => { fetchResults() }, 2000)
    } catch (error) {
      console.error('Error re-evaluating:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to re-evaluate')
    } finally {
      setReEvaluating(false)
    }
  }

  const handleResumeFailedEvaluations = async () => {
    if (!deck || failedAssignments.length === 0) return
    setReEvaluating(true)
    try {
      const response = await authFetch('/api/evaluations/re-evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deck_id: deck.deck_id,
          llm_provider: selectedLLMProvider,
          use_same_judges: true,
          visual_analysis: false,
          resume_failed_only: true,
        }),
      })
      if (!response.ok) {
        const err = await response.json()
        throw new Error(err.error || 'Failed to resume')
      }
      setTimeout(() => { fetchResults() }, 2000)
    } catch (error) {
      console.error('Error resuming failed evaluations:', error)
    } finally {
      setReEvaluating(false)
    }
  }

  const exportToCSV = () => {
    if (evaluations.length === 0 || !deck) return
    const headers = [
      'Judge ID', 'Judge Name', 'Title', 'Firm', 'Years in VC',
      'Overall Score', 'Recommend Vote', 'Decision',
      'Feedback Pros', 'Feedback Cons', 'Recommendations',
      'Rubric Scores', 'Rubric Rows',
    ]
    const rows = evaluations.map((e) => [
      e.assignments?.judges?.judge_id || '',
      e.assignments?.judges?.name || '',
      e.assignments?.judges?.title || '',
      e.assignments?.judges?.firm || '',
      e.assignments?.judges?.years_in_vc || '',
      e.overall_score,
      legacyVoteLabel(e.recommend_vote, e.pass_fail),
      e.pass_fail ? 'Pass' : 'Fail',
      e.feedback_pros,
      e.feedback_cons,
      e.feedback_recommendations,
      JSON.stringify(Object.fromEntries((e.visual_evidence || []).map((row) => [row.rubric_id, row.score ?? null]))),
      JSON.stringify(e.visual_evidence || []),
    ])
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    const fileLabel = deck.teams?.team_name?.trim()
      || deck.branch_name?.trim()
      || 'Independent'
    a.download = `results-${fileLabel}-${deck.version}-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  const resetVersionForm = () => {
    setBranchName('')
    setBranchNotes('')
    setBranchFile(null)
    if (versionInputRef.current) versionInputRef.current.value = ''
  }

  const openAddVersionModal = () => {
    setBranchName(getNextVersionName(versions.length))
    setBranchNotes('')
    setBranchFile(null)
    if (versionInputRef.current) versionInputRef.current.value = ''
    setShowAddVersion(true)
  }

  const handleAddVersion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!deck) return
    if (!branchName.trim()) {
      toast.error('Name this version')
      return
    }
    if (!branchFile) {
      toast.error('Choose a PDF or image file')
      return
    }

    setAddingVersion(true)
    try {
      const contentType = resolveFileContentType(branchFile)
      if (contentType !== 'pdf' && contentType !== 'image') {
        toast.error('Choose a PDF or image file')
        return
      }

      const extension = branchFile.name.split('.').pop() || (contentType === 'image' ? 'png' : 'pdf')
      const baseName = branchFile.name.replace(`.${extension}`, '')
      const fileName = `admin-versions/${deck.deck_id}/${contentType}s/${Date.now()}-${safeFilePart(baseName)}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, branchFile)

      if (uploadError) throw new Error(uploadError.message || 'Upload failed')

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const response = await authFetch(`/api/user/team-submissions/${deck.deck_id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version_name: branchName.trim(),
          notes: branchNotes.trim() || null,
          file_url: urlData.publicUrl,
          content_type: contentType,
          requested_evaluation_mode: deck.requested_evaluation_mode || 'ai',
        }),
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not create version')

      resetVersionForm()
      setShowAddVersion(false)
      toast.success('Version created')
      router.push(`/admin/decks/${payload.version_id}/results`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create version')
    } finally {
      setAddingVersion(false)
    }
  }

  if (checking) return <PageLoader label="Checking access" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading results" />
  if (!deck) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8">
        <div className="mx-auto max-w-4xl">
          <p className="mb-4 text-sm font-semibold text-[#454745]">Deck not found.</p>
          <Link href="/admin/submissions"><Button variant="outline">Back to submissions</Button></Link>
        </div>
      </div>
    )
  }

  const deckName = deck.team_id && deck.teams?.team_name?.trim() ? deck.teams.team_name.trim() : null
  const teamName = deck.cohort_id && deck.cohorts?.name?.trim() ? deck.cohorts.name.trim() : 'Independent'
  const selectedVersionName = formatVersionName(deck.branch_name, deck.branch_order)
  const deckTitle = deckName
    || (deck.branch_name && deck.branch_name !== 'Main branch'
      ? deck.branch_name
      : compactFileName(deck.file_url))
  const selectedReportModeLabel = getEvaluationReportModeLabel(
    selectedEvaluation?.evaluation_depth || getReportModeFromEvidence(selectedEvaluation?.visual_evidence)
  )

  return (
    <div className="min-h-screen bg-[#fbfcf8] text-[#0e0f0c]">
      <section className="bg-[#0e0f0c] px-5 py-5 text-white sm:px-8 lg:px-10">
        <div className="mx-auto w-full max-w-[1760px]">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <Link href="/admin/submissions" className="inline-flex items-center gap-1.5 text-sm font-black text-white/55 transition hover:text-white">
                <ArrowLeft className="size-4" />
                Current results
              </Link>
              <h1 className="mt-4 max-w-[760px] text-4xl font-black leading-[0.9] text-white md:text-6xl">
                {deckTitle}
              </h1>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge className="border-transparent bg-white text-[#0e0f0c] hover:bg-white">
                  {selectedVersionName}
                </Badge>
                <Badge className="border-transparent bg-white text-[#0e0f0c] hover:bg-white">
                  {selectedReportModeLabel}
                </Badge>
                <Badge className="border-transparent bg-white/12 text-white hover:bg-white/12">
                  Team: {teamName}
                </Badge>
                <Badge
                  className={`border-transparent ${
                    deck.status === 'completed'
                      ? 'bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]'
                      : deck.status === 'failed'
                        ? 'bg-[#f6ecd2] text-[#5f4200] hover:bg-[#f6ecd2]'
                        : 'bg-white text-[#0e0f0c] hover:bg-white'
                  }`}
                >
                  {deck.status}
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={openAddVersionModal} className="border-white/20 bg-transparent text-white transition hover:scale-[1.05] hover:bg-white hover:text-[#0e0f0c] active:scale-[0.95]">
                <Plus className="size-4" />
                New version
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url} className="border-white/20 bg-transparent text-white transition hover:scale-[1.05] hover:bg-white hover:text-[#0e0f0c] active:scale-[0.95] disabled:scale-100 disabled:opacity-50">
                <FileText className="size-4" />
                Deck
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowVersionsPanel(true)} className="border-white/20 bg-transparent text-white transition hover:scale-[1.05] hover:bg-white hover:text-[#0e0f0c] active:scale-[0.95]">
                <Layers3 className="size-4" />
                Versions
              </Button>
              {evaluations.length > 0 && (
                <>
                  <Button type="button" variant="outline" onClick={() => setShowRawData(true)} className="border-white/20 bg-transparent text-white transition hover:scale-[1.05] hover:bg-white hover:text-[#0e0f0c] active:scale-[0.95]">
                    <Braces className="size-4" />
                    Raw data
                  </Button>
                  <Button variant="outline" onClick={exportToCSV} className="border-white/20 bg-transparent text-white transition hover:scale-[1.05] hover:bg-white hover:text-[#0e0f0c] active:scale-[0.95]">
                    <Download className="size-4" />
                    Export
                  </Button>
                </>
              )}
              {evaluations.length > 0 && deck.status !== 'evaluating' && (
                <Button
                  onClick={openReEvaluationModal}
                  disabled={reEvaluating}
                  className="border-[#9fe870] bg-[#9fe870] text-[#163300] transition hover:scale-[1.05] hover:bg-[#9fe870] active:scale-[0.95] disabled:scale-100 disabled:opacity-80"
                >
                  <RotateCcw className={reEvaluating ? 'size-4 animate-spin' : 'size-4'} />
                  {reEvaluating ? 'Re-evaluating' : 'Re-evaluate'}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      <main className="px-5 py-5 sm:px-8 lg:px-10">
        <div className="mx-auto w-full max-w-[1760px] space-y-5">

        {/* Generate evaluations panel */}
        {deck.status === 'assigned' && pendingAiAssignmentCount > 0 && (
          <Card className="rounded-[26px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black">Generate evaluations</h2>
                  <p className="mt-1 text-sm font-semibold text-[#454745]">
                    {pendingAiAssignmentCount} pending AI assignment{pendingAiAssignmentCount !== 1 ? 's' : ''} ready to run.
                  </p>
                </div>
                <Button
                  onClick={handleGenerateEvaluations}
                  disabled={generating}
                  className="shrink-0 rounded-full px-6 font-black"
                >
                  <RefreshCw className={generating ? 'size-4 animate-spin' : 'size-4'} />
                  {generating ? 'Generating...' : `Generate ${pendingAiAssignmentCount} evaluation${pendingAiAssignmentCount !== 1 ? 's' : ''}`}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluating spinner */}
        {deck.status === 'evaluating' && (
          <Card className="rounded-[26px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="grid size-10 animate-spin place-items-center rounded-full border-2 border-[#9fe870] border-t-transparent" />
              <div>
                <div className="text-base font-black">Evaluations in progress</div>
                <div className="text-sm font-semibold text-[#454745]">This usually takes a few minutes. Page refreshes automatically.</div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Failed — no assignments */}
        {deck.status === 'failed' && assignmentCount === 0 && (
          <Card className="rounded-[26px] border-[#f4c7c7] bg-[#fde8e8]">
            <CardContent className="p-5">
              <h3 className="text-base font-black text-[#8a1f1f]">Text extraction failed</h3>
              <p className="mt-1 text-sm font-semibold text-[#8a1f1f]">
                {deck.extracted_text || 'Could not extract text from the PDF. Please upload a text-based PDF.'}
              </p>
              <Link href="/admin/upload">
                <Button className="mt-4 rounded-full font-black" variant="outline">Upload new PDF</Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Failed — partial run */}
        {deck.status === 'failed' && assignmentCount > 0 && (
          <Card className="rounded-[26px] border-[#f0dda0] bg-[#fff7d6]">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-black text-[#5a4700]">Evaluation run incomplete</h3>
                  <p className="mt-1 text-sm font-semibold text-[#5a4700]">
                    {failedAssignments.length} failed · {evaluations.length} completed
                  </p>
                </div>
                <Button
                  onClick={handleResumeFailedEvaluations}
                  disabled={reEvaluating}
                  className="shrink-0 rounded-full font-black"
                  variant="outline"
                >
                  <RefreshCw className={reEvaluating ? 'size-4 animate-spin' : 'size-4'} />
                  {reEvaluating ? 'Resuming...' : 'Resume failed only'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluation workspace */}
        {evaluations.length > 0 && (
          <EvaluationResultsView
            reports={resultReports}
            selectedReportId={selectedEvaluation?.evaluation_id || selectedEvaluationId}
            onReportSelect={setSelectedEvaluationId}
          />
        )}

        {/* No evaluations yet */}
        {evaluations.length === 0 && deck.status !== 'assigned' && deck.status !== 'evaluating' && deck.status !== 'failed' && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-8">
              <h2 className="text-2xl font-black">Evaluation report</h2>
              <p className="mt-2 text-sm font-semibold text-[#454745]">
                No evaluations have been generated yet. Assign judges then generate evaluations.
              </p>
              <Link href={`/admin/decks/${resolvedParams.id}/assign`}>
                <Button className="mt-5 rounded-full font-black">Assign judges</Button>
              </Link>
            </CardContent>
          </Card>
        )}

        {/* Failed assignments */}
        {failedAssignments.length > 0 && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="p-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[rgba(14,15,12,0.10)]">
                <div>
                  <h2 className="text-xl font-black text-[#8a1f1f]">Failed evaluations</h2>
                  <p className="mt-1 text-sm font-semibold text-[#454745]">
                    {failedAssignments.length} assignment{failedAssignments.length !== 1 ? 's' : ''} did not complete.
                  </p>
                </div>
                <Button
                  onClick={handleResumeFailedEvaluations}
                  disabled={reEvaluating}
                  variant="outline"
                  className="shrink-0 rounded-full font-black"
                >
                  <RefreshCw className={reEvaluating ? 'size-4 animate-spin' : 'size-4'} />
                  {reEvaluating ? 'Resuming...' : 'Resume failed'}
                </Button>
              </div>
              <div className="mt-4 space-y-2">
                {failedAssignments.map((assignment) => (
                  <div
                    key={assignment.assignment_id}
                    className="flex items-center justify-between gap-4 rounded-[18px] bg-[#fde8e8] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-black text-[#8a1f1f]">
                        {assignment.judges?.name || 'Unknown judge'}
                      </div>
                      {(assignment.judges?.title || assignment.judges?.firm) && (
                        <div className="mt-0.5 text-xs font-semibold text-[#8a1f1f]/70">
                          {[assignment.judges?.title, assignment.judges?.firm].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <Badge variant="outline" className="shrink-0 rounded-full border-[#f4c7c7] bg-white font-black text-[#8a1f1f]">
                      Failed
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Assign judges CTA if no assignments at all */}
        {assignmentCount === 0 && deck.status === 'uploaded' && (
          <Card className="rounded-[28px] border-[rgba(14,15,12,0.10)] bg-white">
            <CardContent className="grid gap-4 p-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div>
                <h2 className="text-xl font-black">No judges assigned</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">
                  Assign judges to this deck to begin the evaluation process.
                </p>
              </div>
              <Link href={`/admin/decks/${resolvedParams.id}/assign`}>
                <Button className="rounded-full font-black">
                  <UsersRound className="size-4" />
                  Assign judges
                </Button>
              </Link>
            </CardContent>
          </Card>
        )}
        </div>
      </main>

      {showDeckPanel ? (
        <DeckModal branch={selectedBranch} onClose={() => setShowDeckPanel(false)} />
      ) : null}

      {showVersionsPanel ? (
        <SubmissionDetailDrawer title="Versions" onClose={() => setShowVersionsPanel(false)}>
          <BranchRail
            branches={versions}
            selectedBranchId={deck.deck_id}
            onSelect={(branchId) => {
              setShowVersionsPanel(false)
              if (branchId !== deck.deck_id) router.push(`/admin/decks/${branchId}/results`)
            }}
          />
        </SubmissionDetailDrawer>
      ) : null}

      {showAddVersion ? (
        <AddVersionModal
          branchName={branchName}
          branchNotes={branchNotes}
          branchFile={branchFile}
          inputRef={versionInputRef}
          adding={addingVersion}
          onNameChange={setBranchName}
          onNotesChange={setBranchNotes}
          onFileChange={setBranchFile}
          onCancel={() => setShowAddVersion(false)}
          onSubmit={handleAddVersion}
        />
      ) : null}

      {showReEvaluation ? (
        <ReEvaluationModal
          profiles={evaluationProfiles}
          selectedProfileId={selectedReEvaluationProfileId}
          currentProfileId={currentReportProfileId}
          evaluationDepth={reEvaluationDepth}
          starting={reEvaluating}
          onProfileChange={setSelectedReEvaluationProfileId}
          onEvaluationDepthChange={setReEvaluationDepth}
          onCancel={() => setShowReEvaluation(false)}
          onStart={handleReEvaluate}
        />
      ) : null}

      {showRawData ? (
        <RawDataModal
          deck={deck}
          versions={versions}
          reports={resultReports}
          evaluations={evaluations}
          onClose={() => setShowRawData(false)}
        />
      ) : null}
    </div>
  )
}
