import type {
  GroupDetailsPayload,
  DeckRow,
  JudgeOption,
  LegacyEvaluationRow,
  AgentReviewerRow,
  AgentReportRow,
  AssignmentLite,
  DeckResultDetails,
  ReviewerResult,
} from './contracts'
import { asOne } from '@/lib/evaluation/reports/relations'
import { joinFeedback as joinList } from '@/lib/evaluation/reports/feedback'

export const STATUS_LABELS: Record<string, string> = {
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

export function statusLabel(status: string) {
  return STATUS_LABELS[status] || status
}

export function formatScore(value?: number | null) {
  return value === null || value === undefined ? '-' : value.toFixed(1)
}

export function compactLabel(value: string, max = 22) {
  if (!value) return 'Untitled'
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}...`
}

export function formatPanelMode(mode: GroupDetailsPayload['group']['judge_assignment_mode']) {
  if (mode === 'all') return 'All judges'
  if (mode === 'fixed') return 'Fixed panel'
  return 'Auto assigned'
}

export function formatPdfSize(file?: File | null) {
  if (!file) return 'PDF'
  return `${(file.size / 1024 / 1024).toFixed(2)} MB`
}

export function deckEmbedUrl(url?: string | null) {
  if (!url) return null
  const separator = url.includes('#') ? '&' : '#'
  return `${url}${separator}view=FitH&toolbar=0&navpanes=0`
}

export function getJudgeSubtitle(judge: JudgeOption | GroupDetailsPayload['judges'][number]) {
  const parts = [judge.title, judge.firm].filter(Boolean)
  return parts.length > 0 ? parts.join(' / ') : judge.expertise || 'Reviewer persona'
}

export function compactFeedback(value?: string | null, max = 190) {
  if (!value?.trim()) return 'No written note provided.'
  const cleaned = value.trim()
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}...` : cleaned
}

export function getCriterionRows(scores?: Record<string, number> | null) {
  return Object.entries(scores || {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => Number(b[1]) - Number(a[1]))
}

export function formatCriterionLabel(label: string) {
  return label.replaceAll('_', ' ')
}

export function mapLegacyEvaluation(row: LegacyEvaluationRow): ReviewerResult {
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

export function mapAgentReviewer(row: AgentReviewerRow): ReviewerResult {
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

export function comparisonGroupAnalytics(payload: GroupDetailsPayload | null) {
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
}


// All stored agent panels first, then legacy rows. Unlike summary reads, this
// drawer intentionally does not select only the latest report or deduplicate.
export function comparisonDeckResults(deckId: string, agentReports: AgentReportRow[] | null, legacyRows: LegacyEvaluationRow[] | null, assignments: AssignmentLite[] | null): DeckResultDetails {
  const evaluations = (agentReports || []).flatMap(report => (report.reviewer_evaluations || []).map(mapAgentReviewer))
  const rows = assignments || []
  return { deckId, evaluations: [...evaluations, ...(legacyRows || []).map(mapLegacyEvaluation)], assignmentCount: rows.length, failedCount: rows.filter(row => row.status === 'failed').length }
}
