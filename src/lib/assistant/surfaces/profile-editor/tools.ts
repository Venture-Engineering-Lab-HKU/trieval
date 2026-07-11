import { profileFromSurface } from '@/lib/assistant/surfaces/profile-editor/adapter'
import { validatePatch, validateProfile } from '@/lib/assistant/surfaces/profile-editor/validators'
import { failure, patch, success } from '@/lib/assistant/tools/results'
import type { ToolDefinition } from '@/lib/assistant/tools/types'

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export const profileEditorTools: ToolDefinition[] = [
  {
    name: 'read_profile',
    label: 'Read profile',
    description: 'Read the current visible profile editor state.',
    execute: (_args, context) => success({ data: profileFromSurface(context.surfaceContext) }),
  },
  {
    name: 'update_profile_details',
    label: 'Update profile details',
    description: 'Update low-risk profile fields: name, description, and purpose.',
    execute: (args) => {
      const nextPatch = {
        ...(text(args.name) ? { name: text(args.name) } : {}),
        ...(text(args.description) ? { description: text(args.description) } : {}),
        ...(text(args.purpose) ? { purpose: text(args.purpose) } : {}),
      }
      if (!Object.keys(nextPatch).length) return failure('No profile detail fields were provided.')
      return patch(nextPatch, 'Profile details updated.')
    },
  },
  {
    name: 'update_rubric',
    label: 'Update rubric',
    description: 'Replace the profile rubric after human approval.',
    execute: (args) => {
      const nextPatch = {
        rubricName: text(args.rubricName) || 'Evaluation rubric',
        rubricDescription: text(args.rubricDescription),
        metrics: Array.isArray(args.metrics) ? args.metrics : [],
        rejectionReasons: text(args.rejectionReasons),
      }
      const errors = validatePatch(nextPatch)
      if (errors.length) return failure(errors.join(' '))
      return patch(nextPatch, 'Rubric updated.')
    },
  },
  {
    name: 'update_evaluator_prompt',
    label: 'Update evaluator prompt',
    description: 'Replace evaluator prompt fields after human approval.',
    execute: (args) => {
      const nextPatch = {
        promptName: text(args.promptName) || 'Evaluator instructions',
        promptDescription: text(args.promptDescription),
        promptTemplate: text(args.promptTemplate),
        visualPromptTemplate: text(args.visualPromptTemplate),
        guidancePrompt: text(args.guidancePrompt),
      }
      const errors = validatePatch(nextPatch)
      if (errors.length) return failure(errors.join(' '))
      return patch(nextPatch, 'Evaluator prompt updated.')
    },
  },
  {
    name: 'update_judges',
    label: 'Update judges',
    description: 'Replace the profile judge group after human approval.',
    execute: (args) => {
      const nextPatch = {
        judges: Array.isArray(args.judges) ? args.judges : [],
      }
      const errors = validatePatch(nextPatch)
      if (errors.length) return failure(errors.join(' '))
      if (!nextPatch.judges.length) return failure('Judge group cannot be empty.')
      return patch(nextPatch, 'Judge group updated.')
    },
  },
  {
    name: 'validate_profile',
    label: 'Validate profile',
    description: 'Validate the current visible profile editor state.',
    execute: (_args, context) => success({ data: validateProfile(profileFromSurface(context.surfaceContext)) }),
  },
]
