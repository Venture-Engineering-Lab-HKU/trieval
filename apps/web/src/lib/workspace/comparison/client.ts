import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveJudgeComparisonTracks } from '@/lib/workspace/comparison-track'
import { normalizeComparisonGroupJudgeAssignmentMode } from './config'
import type { SubmissionQueueItem } from '@/lib/workspace/comparison-group-submissions'
import type {
  GroupDetailsPayload,
  GroupListItem,
  JudgeOption,
  AgentReportRow,
  LegacyEvaluationRow,
  AssignmentLite,
  RunMode,
  ExportType,
} from './contracts'
import { comparisonDeckResults } from './read'
import { createUploadAttempt, persistUploadedMaterial } from '../uploads'

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
export function createComparisonClient(db: SupabaseClient, request: Request, now = Date.now) {
  function queryJudges() {
    return db
      .from('judges')
      .select('judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits')
      .order('current_workload', { ascending: true })
      .order('judge_id', { ascending: true })
  }
  function resolveJudges(data: JudgeOption[] | null) {
    return (data || []).map(judge => ({ ...judge, comparison_tracks: resolveJudgeComparisonTracks(judge) }))
  }
  const createSubmissionForQueueItem = async (
    item: SubmissionQueueItem, index: number, teamCache: Map<string, string>, groupId: string, defaultTeamName = ''
  ) => {
    const resolvedTeamName = item.teamName.trim() || defaultTeamName.trim()
    if (!resolvedTeamName) throw new Error('Submission name is required')
    if (!item.file) throw new Error('PDF file is missing')
    const uploads = createUploadAttempt(db.storage.from('pitch-decks'))
    const extension = item.originalFilename?.split('.').pop()?.toLowerCase() || 'pdf'
    const storagePath = await uploads.upload(
      `comparison-groups/${groupId}/pdfs/${now()}-${index}.${extension}`, item.file,
    )
    const { data: urlData } = db.storage.from('pitch-decks').getPublicUrl(storagePath)
    const deck = await persistUploadedMaterial(db, uploads, {
      kind: 'managed', title: resolvedTeamName, comparison_group_id: groupId,
      file_url: urlData.publicUrl, content_type: 'pdf', source_type: 'upload', version_name: 'Initial pitch',
    })
    teamCache.set(resolvedTeamName, deck.team_id)
    request(`/api/decks/${deck.deck_id}/extract-text`, { method: 'POST' }).catch((error) => {
      console.error(`Background extraction failed for ${deck.deck_id}:`, error)
    })
    return deck.deck_id
  }

  return {
    createPdfSubmission: createSubmissionForQueueItem,
    async loadGroup(groupId: string): Promise<GroupDetailsPayload> {
      const response = await request(`/api/comparison-groups/${groupId}`)
      if (!response.ok) throw new Error('Failed to load review group')
      return response.json()
    },
    async loadJudges() {
      const { data, error } = await queryJudges()
      if (error) return { data: [] as JudgeOption[], error }
      return { data: resolveJudges(data as JudgeOption[] | null), error: null }
    },
    async loadIndex(cohortId: string | null, receiveJudges: (judges: JudgeOption[]) => void): Promise<GroupListItem[]> {
      const url = cohortId ? `/api/comparison-groups?cohort_id=${cohortId}` : '/api/comparison-groups'
      const [judges, groupsResponse] = await Promise.all([queryJudges(), request(url)])
      if (judges.error) throw new Error('Failed to fetch judges')
      receiveJudges(resolveJudges(judges.data as JudgeOption[] | null))
      if (!groupsResponse.ok) throw new Error('Failed to fetch review groups')
      const payload = await groupsResponse.json()
      return ((payload.data || []) as GroupListItem[]).map(group => ({ ...group, judge_assignment_mode: normalizeComparisonGroupJudgeAssignmentMode(group.judge_assignment_mode) }))
    },
    async createGroup(body: {
      name: string
      track: GroupListItem['track']
      llm_provider: string
      judge_assignment_mode: GroupListItem['judge_assignment_mode']
      judge_ids?: string[]
    }): Promise<string> {
      const response = await request('/api/comparison-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Failed to create review group')
      }
      const payload = await response.json()
      const groupId = payload.group?.group_id as string
      if (!groupId) throw new Error('Review group creation did not return an id')
      return groupId
    },
    async run(groupId: string, mode: RunMode, judgeIds?: string[]) {
      const response = await request(`/api/comparison-groups/${groupId}/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, ...(judgeIds ? { judge_ids: judgeIds } : {}) }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Failed to start evaluation')
      return payload as { message?: string }
    },
    async exportCsv(groupId: string, type: ExportType) {
      const response = await request(`/api/comparison-groups/${groupId}/export?type=${type}`)
      if (!response.ok) throw new Error('Failed to export CSV')
      return response.blob()
    },
    async loadDeckResults(deckId: string) {
      const [{ data: legacyRows, error: legacyError }, { data: agentReports, error: agentError }, { data: assignments }] = await Promise.all([
        db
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
        db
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
        db
          .from('assignments')
          .select('assignment_id, status')
          .eq('deck_id', deckId),
      ])

      if (legacyError) throw legacyError
      if (agentError) throw agentError

      return comparisonDeckResults(deckId, agentReports as AgentReportRow[] | null, legacyRows as LegacyEvaluationRow[] | null, assignments as AssignmentLite[] | null)
    },
  }
}

export type ComparisonClient = ReturnType<typeof createComparisonClient>
