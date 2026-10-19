import { safeFilePart } from '../materials'
import type { BranchPayload } from './contracts'
import { csvCell } from '@/lib/exports/csv'
import { isJudgeOwnedReportPayload } from '@/lib/evaluation/reports/report-contract'

// Preserve the personal/standalone-team routes' existing CSV schema and fallback values.
export function submissionVersionCsv(branch: BranchPayload): string {
  const headers = [
    'Judge ID',
    'Judge Name',
    'Title',
    'Firm',
    'Years in VC',
    'Overall Score',
    'Recommend Vote',
    'Decision',
    'Strengths',
    'Concerns',
    'Actions',
    'Comment',
    'Rubric Scores',
    'Rubric Rows',
  ]
  const rows = branch.reports.map((report) => {
    const judgeOwned = isJudgeOwnedReportPayload(report)
    return [
      report.judge_id || '',
      report.judge_name || '',
      report.judge_title || '',
      report.judge_firm || '',
      report.judge_years_in_vc || '',
      judgeOwned ? '' : report.overall_score,
      judgeOwned ? '' : report.recommend_vote === 'Y' ? 'Yes' : report.recommend_vote === 'N' ? 'No' : '',
      judgeOwned ? '' : report.pass_fail ? 'Recommended' : 'Not recommended',
      report.feedback_pros || '',
      report.feedback_cons || '',
      report.feedback_recommendations || '',
      report.comments || '',
      JSON.stringify(report.criterion_scores || {}),
      JSON.stringify(report.visual_evidence || []),
    ]
  })
  const csv = [headers, ...rows]
    .map(row => row.map(cell => csvCell(typeof cell === 'number' ? cell : String(cell))).join(','))
    .join('\n')
  return csv
}

export function submissionVersionCsvFileName(title: string, branchName: string, date = new Date()): string {
  return `results-${safeFilePart(title)}-${safeFilePart(branchName)}-${date.toISOString().split('T')[0]}.csv`
}
