'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS } from '@/lib/evaluation/prompt-template'

type Props = Pick<
  ProfileEditorController,
  'missingPromptPlaceholders'
  | 'promptReady'
  | 'lockedSystem'
  | 'setDraft'
> & { draft: ProfileDraft }

export function ProfileInstructionsSection({
  draft,
  missingPromptPlaceholders,
  promptReady,
  lockedSystem,
  setDraft,
}: Props) {
  return (
    <div className="space-y-4">
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Instruction name</span>
          <Input
            value={draft.promptName}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, promptName: event.target.value })}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Instruction note</span>
          <Input
            value={draft.promptDescription}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, promptDescription: event.target.value })}
          />
        </label>
      </div>
      <label className="space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evaluator prompt template</span>
        <Textarea
          value={draft.promptTemplate}
          disabled={lockedSystem}
          onChange={(event) => setDraft({ ...draft, promptTemplate: event.target.value })}
          className="min-h-[240px] font-mono text-xs leading-5"
        />
        <span className="block text-xs font-semibold leading-5 text-muted-foreground">
          Sent to every AI judge with the evidence and rubric. Required variables: {REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS.map((placeholder) => `{{${placeholder}}}`).join(', ')}. {promptReady ? 'Prompt ready.' : `${missingPromptPlaceholders.length} variables missing.`}
        </span>
      </label>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visual evidence prompt</span>
          <Textarea
            value={draft.visualPromptTemplate}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, visualPromptTemplate: event.target.value })}
            placeholder="Optional instructions for reading slide visuals, screenshots, charts, diagrams, or product imagery."
            className="min-h-[110px] text-xs"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Extra guidance</span>
          <Textarea
            value={draft.guidancePrompt}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, guidancePrompt: event.target.value })}
            placeholder="Optional: add tone, evidence, or scoring rules that apply across all judges."
            className="min-h-[110px] text-xs"
          />
        </label>
      </div>
    </div>
  )
}
