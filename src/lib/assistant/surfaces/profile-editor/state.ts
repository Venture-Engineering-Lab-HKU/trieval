import type { ProfileJudge, ProfilePatch } from '@/lib/assistant/runtime/state'
import type { EvaluationMetric } from '@/lib/types'

export type ProfileEditorState = ProfilePatch & {
  profile_id?: string | null
  source_type?: 'system' | 'custom'
  rubric_version_id?: string | null
  prompt_version_id?: string | null
  metrics: EvaluationMetric[]
  judges: ProfileJudge[]
}

export type ProfileEditorValidation = {
  valid: boolean
  errors: string[]
  warnings: string[]
}

export type ProfileEditorToolArgs =
  | { name?: string; description?: string; purpose?: string }
  | {
      rubricName?: string
      rubricDescription?: string
      metrics?: EvaluationMetric[]
      rejectionReasons?: string
    }
  | {
      promptName?: string
      promptDescription?: string
      promptTemplate?: string
      visualPromptTemplate?: string
      guidancePrompt?: string
    }
  | {
      judges?: ProfileJudge[]
    }
