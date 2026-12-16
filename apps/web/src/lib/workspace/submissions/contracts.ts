import type { CustomerEvaluationMode } from '../branches'
import type { EvaluationReport, PanelSummary } from '@/lib/evaluation/reports/contracts'
export type { EvaluationReport } from '@/lib/evaluation/reports/contracts'

export type BranchPayload = {
  branch_id: string
  branch_name: string
  branch_notes?: string | null
  branch_order: number
  branch_created_from_deck_id?: string | null
  status: string
  file_url?: string | null
  cohort_id?: string | null
  content_type?: string | null
  source_type?: string | null
  requested_evaluation_mode: CustomerEvaluationMode
  request_notes?: string | null
  created_at: string
  latest_report: EvaluationReport | null
  reports: EvaluationReport[]
  /** The deck summary of a Jev question-panel report; absent for every other report. */
  panel_summary?: PanelSummary | null
}
