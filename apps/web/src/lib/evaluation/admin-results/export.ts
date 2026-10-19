import type { EvaluationWithJudge } from '@/lib/evaluation/reports/admin-contracts'
import type { DeckWithTeam } from './contracts'
import { csvCell } from '@/lib/exports/csv'
import { isJudgeOwnedReportPayload } from '@/lib/evaluation/reports/report-contract'

function legacyVoteLabel(value?: 'Y' | 'N' | null, passFail?: boolean) {
  if (value === 'Y') return 'Yes'
  if (value === 'N') return 'No'
  return passFail ? 'Yes' : 'No'
}

// Admin columns differ from submission CSV; preserve undefined stringification,
// zero-year omission and visual-rubric scores rather than substituting a schema.
export function adminResultsCsv(evaluations: EvaluationWithJudge[]) {
  const headers = [
    'Judge ID', 'Judge Name', 'Title', 'Firm', 'Years in VC',
    'Overall Score', 'Recommend Vote', 'Decision',
    'Feedback Pros', 'Feedback Cons', 'Recommendations',
    'Rubric Scores', 'Rubric Rows',
  ]
  const rows = evaluations.map((e) => {
    const judgeOwned = isJudgeOwnedReportPayload(e)
    return [
      e.assignments?.judges?.judge_id || '',
      e.assignments?.judges?.name || '',
      e.assignments?.judges?.title || '',
      e.assignments?.judges?.firm || '',
      e.assignments?.judges?.years_in_vc || '',
      judgeOwned ? '' : e.overall_score,
      judgeOwned ? '' : legacyVoteLabel(e.recommend_vote, e.pass_fail),
      judgeOwned ? '' : e.pass_fail ? 'Pass' : 'Fail',
      e.feedback_pros,
      e.feedback_cons,
      e.feedback_recommendations,
      JSON.stringify(Object.fromEntries((e.visual_evidence || []).map((row) => [row.rubric_id, row.score ?? null]))),
      JSON.stringify(e.visual_evidence || []),
    ]
  })
  const csv = [headers, ...rows].map(r => r.map(c => csvCell(typeof c === 'number' ? c : String(c))).join(',')).join('\n')
  return csv
}

export function adminResultsCsvFileName(deck: DeckWithTeam, date = new Date()) {
  const fileLabel = deck.teams?.team_name?.trim()
    || deck.branch_name?.trim()
    || 'Independent'
  return `results-${fileLabel}-${deck.version}-${date.toISOString().split('T')[0]}.csv`
}
