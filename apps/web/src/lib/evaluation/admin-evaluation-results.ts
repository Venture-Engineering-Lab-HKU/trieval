import type { SupabaseClient } from '@supabase/supabase-js'
import { adminDeckEvaluationSummaries } from './reports/summary-read'
import type { AdminDeckEvaluationSummary, AgentReportRow, LegacyEvaluationRow } from './reports/summary-read'
export type { AdminEvaluationSource, AdminDeckEvaluationSummary } from './reports/summary-read'

export async function fetchAdminDeckEvaluationSummaries(
  db: SupabaseClient,
  deckIds: string[]
): Promise<Map<string, AdminDeckEvaluationSummary>> {
  const uniqueDeckIds = Array.from(new Set(deckIds.filter(Boolean)))
  const summaries = new Map<string, AdminDeckEvaluationSummary>()
  if (uniqueDeckIds.length === 0) return summaries

  const [{ data: agentReports, error: reportError }, { data: legacyEvaluations, error: legacyError }] = await Promise.all([
    db
      .from('evaluation_reports')
      .select(`
        deck_id,
        average_score,
        pass_count,
        reviewer_count,
        created_at,
        evaluation_jobs!inner (
          model_snapshot,
          rubric_snapshot,
          status
        )
      `)
      .in('deck_id', uniqueDeckIds)
      .in('evaluation_jobs.status', ['completed', 'partial'])
      .order('created_at', { ascending: false }),
    db
      .from('evaluations')
      .select(`
        overall_score,
        pass_fail,
        created_at,
        metrics_config,
        assignments!inner (
          deck_id
        )
      `)
      .in('assignments.deck_id', uniqueDeckIds)
      .order('created_at', { ascending: false }),
  ])

  if (reportError || legacyError) throw new Error('Evaluation summaries unavailable')

  return adminDeckEvaluationSummaries(agentReports as AgentReportRow[] | null, legacyEvaluations as LegacyEvaluationRow[] | null)
}
