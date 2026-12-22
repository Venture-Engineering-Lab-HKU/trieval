import { resolveFileContentType, safeFilePart } from '../materials'
import { storedDeckUrl } from '../presentation-convert'
import { createUploadAttempt, type WorkspaceUploadStorage } from '../uploads'
import type { BranchPayload } from './contracts'
import type {
  EvaluationDepth, EvaluationJobEvent, EvaluationJobPayload, ReviewerOption,
  ReviewerSelection, SubmissionPayload,
} from './team-submission-detail'

type CommandResponse = { error?: string; message?: string }
type JobStartResponse = CommandResponse & { job_id: string; status?: EvaluationJobPayload['status'] }

type VersionStorage = WorkspaceUploadStorage & {
  getPublicUrl: (path: string) => { data: { publicUrl: string } }
}

async function commandResponse<T extends CommandResponse>(response: Response, fallback: string): Promise<T> {
  const payload = await response.json().catch(() => ({})) as T
  if (!response.ok) throw new Error(payload.error || fallback)
  return payload
}

// Dependency injection keeps request/storage contracts testable without Supabase or providers.
// This client never decides resource authorization; the existing APIs do that.
export function createTeamSubmissionClient({ request, storage, now = Date.now }: {
  request: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  storage: VersionStorage
  now?: () => number
}) {
  return {
    async loadSubmission(deckId: string) {
      const response = await request(`/api/user/team-submissions/${deckId}`)
      if (!response.ok) throw new Error('Failed to load')
      const payload = await response.json() as { submission?: SubmissionPayload | null; branches?: BranchPayload[] }
      return { submission: payload.submission || null, branches: payload.branches || [] }
    },

    async loadReviewers(url: string): Promise<ReviewerOption[]> {
      const response = await request(url)
      if (!response.ok) throw new Error('Failed to load reviewers')
      const payload = await response.json() as { data?: ReviewerOption[] }
      if (!Array.isArray(payload.data)) throw new Error('Invalid reviewer response')
      return payload.data
    },

    async createVersion(deckId: string, draft: { name: string; notes: string; file: File }) {
      const contentType = resolveFileContentType(draft.file)
      if (contentType !== 'pdf' && contentType !== 'image') throw new Error('Choose a PDF, PowerPoint (.pptx) or image file')
      const extension = draft.file.name.split('.').pop() || (contentType === 'image' ? 'png' : 'pdf')
      const baseName = draft.file.name.replace(`.${extension}`, '')
      const uploads = createUploadAttempt(storage)
      const fileName = await uploads.upload(`user-team-versions/${deckId}/${contentType}s/${now()}-${safeFilePart(baseName)}.${extension}`, draft.file)
      const { data } = storage.getPublicUrl(fileName)
      const fileUrl = await storedDeckUrl(request, { path: fileName, url: data.publicUrl, name: draft.file.name })
      return uploads.persist<{ version_id: string }>(() => request(`/api/user/team-submissions/${deckId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version_name: draft.name.trim(),
          notes: draft.notes.trim() || null,
          file_url: fileUrl,
          content_type: contentType,
          requested_evaluation_mode: 'ai',
        }),
      }), 'version_id', 'Could not create version')
    },

    async loadJob(jobId: string) {
      const response = await request(`/api/user/evaluation-jobs/${jobId}`)
      if (!response.ok) throw new Error('Failed to load evaluation progress')
      const payload = await response.json() as { job?: EvaluationJobPayload | null; events?: EvaluationJobEvent[] }
      return { job: payload.job || null, events: payload.events || [] }
    },

    async runEvaluation(branchId: string, input: {
      depth: EvaluationDepth; selection: ReviewerSelection; judgeIds: string[]; differentJudges: boolean; notes: string
    }) {
      const response = await request(`/api/user/team-versions/${branchId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'standard',
          evaluation_depth: input.depth,
          reviewer_selection: input.selection,
          judge_ids: input.selection === 'manual' ? input.judgeIds : [],
          avoid_previous_judges: input.differentJudges,
          user_notes: input.notes.trim() || null,
        }),
      })
      return commandResponse<JobStartResponse>(response, 'Could not run evaluation')
    },

    async retryEvaluation(jobId: string) {
      const response = await request(`/api/user/evaluation-jobs/${jobId}/retry`, { method: 'POST' })
      return commandResponse<CommandResponse>(response, 'Could not retry evaluation')
    },

    async removeVersion(branchId: string) {
      const response = await request(`/api/user/team-versions/${branchId}`, { method: 'DELETE' })
      return commandResponse<CommandResponse>(response, 'Could not remove version')
    },

    async renameStartup(cohortId: string, teamId: string, name: string) {
      const response = await request(`/api/cohorts/${cohortId}/startups/${teamId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      return commandResponse<CommandResponse & { name?: string }>(response, 'Could not rename the startup')
    },
  }
}
