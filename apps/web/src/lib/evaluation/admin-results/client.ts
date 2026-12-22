import type { SupabaseClient } from '@supabase/supabase-js'
import { createUploadAttempt } from '@/lib/workspace/uploads'
import type { LLMProvider } from '@/lib/types'
import { isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { resolveFileContentType, safeFilePart } from '@/lib/workspace/materials'
import { storedDeckUrl } from '@/lib/workspace/presentation-convert'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'
import type { EvaluationReport } from '@/lib/evaluation/reports/contracts'
import type {
  AgentReport,
  AgentRubricEvaluationRow,
  DeckVersionRow,
  VersionLegacyEvaluationRow,
  EvaluationWithJudge,
} from '@/lib/evaluation/reports/admin-contracts'
import { asOne } from '@/lib/evaluation/reports/relations'
import { toBranchPayload } from '@/lib/evaluation/reports/admin-read'
import type {
  DeckWithTeam,
  DeckQueryRow,
  AssignmentWithJudgeLite,
  EvaluationDepth,
  EvaluationProfileOption,
} from './contracts'
import { SYSTEM_PROFILE_OPTION } from './config'
import {
  normalizeAdminDeck,
  adminVersionRows,
  addAdminAgentVersionReports,
  addAdminLegacyVersionReports,
  adminDetailEvaluations,
  adminAssignmentSummary,
} from './read'

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type Receivers = {
  deck: (deck: DeckWithTeam) => void
  versions: (versions: BranchPayload[]) => void
  profiles: (profiles: EvaluationProfileOption[]) => void
  evaluations: (evaluations: EvaluationWithJudge[]) => void
  assignments: (summary: ReturnType<typeof adminAssignmentSummary>) => void
}
type Dependencies = {
  db: SupabaseClient
  request: Request
  now?: () => number
}
type ReEvaluationInput = {
  profileId: string
  depth: EvaluationDepth
  useSameJudges: boolean
}
type VersionDraft = { name: string; notes: string; file: File }

export function createAdminResultsClient({ db, request, now = Date.now }: Dependencies) {
  function post(url: string, body: unknown) {
    return request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  }
  return {
    async loadResults(deckId: string, receive: Receivers) {
      const { data: deckData, error: deckError } = await db
        .from('decks')
        .select('*, teams(team_name), cohorts(name)')
        .eq('deck_id', deckId)
        .single()

      if (deckError) throw deckError

      const normalizedDeck = normalizeAdminDeck(deckData as DeckQueryRow)
      receive.deck(normalizedDeck)

      const rootDeckId = normalizedDeck.branch_created_from_deck_id || normalizedDeck.deck_id
      let versionQuery = db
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
      const versionRows = adminVersionRows(normalizedDeck, versionRowsData as DeckVersionRow[] | null)

      const versionDeckIds = versionRows.map((row) => row.deck_id)
      const latestReportByDeckId = new Map<string, EvaluationReport | null>()

      if (versionDeckIds.length > 0) {
        const { data: versionAgentReports } = await db
          .from('evaluation_reports')
          .select(`
            report_id,
            deck_id,
            average_score,
            decision,
            created_at,
            evaluation_jobs (
              evaluation_depth,
              evaluation_profile_id,
              model_snapshot
            )
          `)
          .in('deck_id', versionDeckIds)
          .order('created_at', { ascending: false })

        addAdminAgentVersionReports(latestReportByDeckId, versionAgentReports as AgentReport[] | null)

        const { data: versionLegacyEvaluations } = await db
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

        addAdminLegacyVersionReports(latestReportByDeckId, versionLegacyEvaluations as VersionLegacyEvaluationRow[] | null)
      }

      receive.versions(versionRows.map((row) => toBranchPayload(row, latestReportByDeckId.get(row.deck_id) || null)))

      const { data: evaluationsData } = await db
        .from('evaluations')
        .select(`
          *,
          assignments!inner (
            assignment_id,
            judges (judge_id, name, title, firm, years_in_vc, expertise, personality)
          )
        `)
        .eq('assignments.deck_id', deckId)

      const legacyEvaluations = (evaluationsData || []) as EvaluationWithJudge[]

      const { data: agentReportsData } = await db
        .from('evaluation_reports')
        .select(`
          report_id,
          created_at,
          evaluation_jobs (
            evaluation_depth,
            evaluation_profile_id,
            model_snapshot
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
        .eq('deck_id', deckId)
        .order('created_at', { ascending: false })

      const agentReports = (agentReportsData || []) as AgentReport[]
      const reportProfileIds = Array.from(new Set(
        agentReports
          .map((report) => asOne(report.evaluation_jobs)?.evaluation_profile_id)
          .filter((profileId): profileId is string => typeof profileId === 'string' && profileId.length > 0)
      ))
      const profileRowsById = new Map<string, EvaluationProfileOption>()

      if (normalizedDeck.submitted_by_user_id) {
        const { data: ownerProfileRows, error: ownerProfilesError } = await db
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
        const { data: reportProfileRows, error: reportProfilesError } = await db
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

      receive.profiles([SYSTEM_PROFILE_OPTION, ...profileRowsById.values()])

      const reviewerIds = agentReports
        .flatMap((report) => report.reviewer_evaluations || [])
        .map((reviewer) => reviewer.reviewer_evaluation_id)
      let storedRubricRows: AgentRubricEvaluationRow[] | null = null

      if (reviewerIds.length > 0) {
        const { data: rubricRows } = await db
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

        storedRubricRows = rubricRows as AgentRubricEvaluationRow[] | null
      }

      receive.evaluations(adminDetailEvaluations(agentReports, legacyEvaluations, storedRubricRows))

      const { data: assignmentsData } = await db
        .from('assignments')
        .select('assignment_id, assignment_type, status, judges(judge_id, name, title, firm)')
        .eq('deck_id', deckId)

      receive.assignments(adminAssignmentSummary(assignmentsData as AssignmentWithJudgeLite[] | null))
    },
    async loadDefaultProvider(): Promise<LLMProvider | null> {
      const response = await request('/api/settings/evaluation')
      if (!response.ok) return null
      const data = await response.json()
      return isKnownLLMProvider(data.defaultLlmProvider) ? data.defaultLlmProvider : null
    },
    async generate(deckId: string, provider: LLMProvider) {
      const response = await post('/api/evaluations/generate', { deck_id: deckId, llm_provider: provider })
      if (!response.ok) throw new Error('Failed to generate evaluations')
    },
    async reEvaluate(deckId: string, provider: LLMProvider, input: ReEvaluationInput) {
      const response = await post('/api/evaluations/re-evaluate', {
        deck_id: deckId,
        llm_provider: provider,
        use_same_judges: input.useSameJudges,
        visual_analysis: false,
        evaluation_depth: input.depth,
        evaluation_profile_id: input.profileId,
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Failed to re-evaluate')
      return payload as { message?: string }
    },
    async resumeFailed(deckId: string, provider: LLMProvider) {
      const response = await post('/api/evaluations/re-evaluate', {
        deck_id: deckId,
        llm_provider: provider,
        use_same_judges: true,
        visual_analysis: false,
        resume_failed_only: true,
      })
      if (!response.ok) {
        const payload = await response.json()
        throw new Error(payload.error || 'Failed to resume')
      }
    },
    async createVersion(deck: DeckWithTeam, draft: VersionDraft) {
      const contentType = resolveFileContentType(draft.file)
      if (contentType !== 'pdf' && contentType !== 'image') {
        throw new Error('Choose a PDF, PowerPoint (.pptx) or image file')
      }

      const extension = draft.file.name.split('.').pop() || (contentType === 'image' ? 'png' : 'pdf')
      const baseName = draft.file.name.replace(`.${extension}`, '')
      const uploads = createUploadAttempt(db.storage.from('pitch-decks'))
      const fileName = await uploads.upload(`admin-versions/${deck.deck_id}/${contentType}s/${now()}-${safeFilePart(baseName)}.${extension}`, draft.file)

      const { data: urlData } = db.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const fileUrl = await storedDeckUrl(request, { path: fileName, url: urlData.publicUrl, name: draft.file.name })
      return uploads.persist<{ version_id: string }>(() => request(`/api/user/team-submissions/${deck.deck_id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version_name: draft.name.trim(),
          notes: draft.notes.trim() || null,
          file_url: fileUrl,
          content_type: contentType,
          requested_evaluation_mode: deck.requested_evaluation_mode || 'ai',
        }),
      }), 'version_id', 'Could not create version')
    },
  }
}

export type AdminResultsClient = ReturnType<typeof createAdminResultsClient>
