import type { DeckWithTeam, DeckQueryRow, AssignmentWithJudgeLite } from './contracts'
import type { AgentReport, AgentRubricEvaluationRow, DeckVersionRow, VersionLegacyEvaluationRow, EvaluationWithJudge } from '@/lib/evaluation/reports/admin-contracts'
import type { EvaluationReport, EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import { asOne } from '@/lib/evaluation/reports/relations'
import { mapAgentReviewerToEvaluation, makeVersionReportFromAgent, makeVersionReportFromLegacy } from '@/lib/evaluation/reports/admin-read'
import {
  isJudgeOwnedEvaluationJob,
  isJudgeOwnedReportPayload,
  withoutJudgeOwnedReviewerAggregates,
} from '@/lib/evaluation/reports/report-contract'
import { getEvaluationReportModeLabel, getReportModeFromEvidence, normalizeEvaluationReportMode } from '@/lib/evaluation/evaluation-report-mode'
import { formatVersionName } from '@/lib/versions/version-format'

export function compactFileName(url?: string | null) {
  if (!url) return 'deck'
  try {
    const pathname = new URL(url).pathname
    return decodeURIComponent(pathname.split('/').pop() || 'deck')
  } catch {
    return url.split('/').pop() || 'deck'
  }
}

export function normalizeAdminDeck(deckData: DeckQueryRow): DeckWithTeam {
  return {
    ...deckData,
    teams: Array.isArray(deckData.teams) ? deckData.teams[0] : deckData.teams,
    cohorts: Array.isArray(deckData.cohorts) ? deckData.cohorts[0] : deckData.cohorts,
  }
}

export function adminVersionRows(normalizedDeck: DeckWithTeam, rawRows: DeckVersionRow[] | null, now = () => new Date().toISOString()) {
  const versionRows = ([...((rawRows || []) as DeckVersionRow[])]).sort((left, right) =>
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
      created_at: normalizedDeck.created_at || now(),
      branch_name: normalizedDeck.branch_name,
      branch_notes: normalizedDeck.branch_notes,
      branch_order: normalizedDeck.branch_order,
      branch_created_from_deck_id: normalizedDeck.branch_created_from_deck_id,
      cohort_id: normalizedDeck.cohort_id,
      content_type: normalizedDeck.content_type,
      source_type: normalizedDeck.source_type,
    })
  }

  return versionRows
}

// Called at their original hydration stages, before the next SDK read.
export function addAdminAgentVersionReports(latestReportByDeckId: Map<string, EvaluationReport | null>, versionAgentReports: AgentReport[] | null) {
  for (const report of ((versionAgentReports || []) as AgentReport[])) {
    if (!report.deck_id || latestReportByDeckId.has(report.deck_id)) continue
    if (isJudgeOwnedEvaluationJob(report.evaluation_jobs)) {
      latestReportByDeckId.set(report.deck_id, null)
      continue
    }
    const latest = makeVersionReportFromAgent(report)
    if (latest) latestReportByDeckId.set(report.deck_id, latest)
  }
}

export function addAdminLegacyVersionReports(latestReportByDeckId: Map<string, EvaluationReport | null>, versionLegacyEvaluations: VersionLegacyEvaluationRow[] | null) {
  for (const evaluation of ((versionLegacyEvaluations || []) as VersionLegacyEvaluationRow[])) {
    const assignment = asOne(evaluation.assignments)
    const deckId = assignment?.deck_id
    if (!deckId || latestReportByDeckId.has(deckId)) continue
    latestReportByDeckId.set(deckId, makeVersionReportFromLegacy(evaluation))
  }
}

export function adminDetailEvaluations(agentReports: AgentReport[], legacyEvaluations: EvaluationWithJudge[], rubricRows: AgentRubricEvaluationRow[] | null) {
  const rubricRowsByReviewerId = new Map<string, AgentRubricEvaluationRow[]>()
  for (const row of ((rubricRows || []) as AgentRubricEvaluationRow[])) {
    const current = rubricRowsByReviewerId.get(row.reviewer_evaluation_id) || []
    current.push(row)
    rubricRowsByReviewerId.set(row.reviewer_evaluation_id, current)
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
  return allEvaluations
}

export function adminAssignmentSummary(assignmentsData: AssignmentWithJudgeLite[] | null) {
  return {
    assignmentCount: assignmentsData?.length || 0,
    pendingAiAssignmentCount: assignmentsData?.filter(a => a.status === 'pending' && (a.assignment_type || 'ai') === 'ai').length || 0,
    failedAssignments: assignmentsData?.filter(a => a.status === 'failed') || [],
  }
}

export function adminResultsHeading(deck: DeckWithTeam, selectedEvaluation: EvaluationWithJudge | null) {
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

  return { deckTitle, teamName, selectedVersionName, selectedReportModeLabel }
}

export function adminResultsRawData(deck: DeckWithTeam, versions: BranchPayload[], reports: EvaluationResultsReport[], evaluations: EvaluationWithJudge[]) {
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
      score: version.latest_report && !isJudgeOwnedReportPayload(version.latest_report)
        ? version.latest_report.overall_score
        : null,
      file_url: version.file_url,
      content_type: version.content_type,
    })),
    selected_version_reports: reports.map((report) => withoutJudgeOwnedReviewerAggregates(report)),
    selected_version_source_rows: evaluations.map((evaluation) => withoutJudgeOwnedReviewerAggregates(evaluation)),
  }
  return payload
}
