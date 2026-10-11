'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { EditorSectionHeader } from './profile-editor-parts'
import { REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS } from '@/lib/evaluation/prompt-template'
import { FileText } from 'lucide-react'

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
    <div className="mx-auto max-w-[1280px] space-y-5">
      <EditorSectionHeader
        title="Evaluator prompt"
        subtitle="Main instructions sent to every AI judge with the submitted evidence and rubric."
        action={
          <div className={cn(
            'flex items-center gap-2 rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-semibold',
            promptReady ? 'bg-success-surface text-success' : 'bg-warning/20 text-warning-foreground'
          )}
          >
            <FileText className="size-4" />
            {promptReady ? 'Ready' : `${missingPromptPlaceholders.length} variables missing`}
          </div>
        }
      />
      <div className="grid min-w-0 gap-4 rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm lg:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Instruction name</span>
          <Input
            value={draft.promptName}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, promptName: event.target.value })}
            className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Instruction note</span>
          <Input
            value={draft.promptDescription}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, promptDescription: event.target.value })}
            className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
      </div>
      <label className="space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evaluator prompt template</span>
        <Textarea
          value={draft.promptTemplate}
          disabled={lockedSystem}
          onChange={(event) => setDraft({ ...draft, promptTemplate: event.target.value })}
          className="min-h-[320px] rounded-[var(--radius-control)] border-transparent bg-muted/40 font-mono text-sm leading-6 text-foreground shadow-sm placeholder:text-muted-foreground focus-visible:ring-ring/15"
        />
        <span className="block text-xs font-semibold leading-5 text-muted-foreground">
          Required runtime variables: {REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS.map((placeholder) => `{{${placeholder}}}`).join(', ')}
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
            className="min-h-[144px] rounded-[var(--radius-control)] border-transparent bg-muted/40 font-mono text-sm shadow-sm"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Extra guidance</span>
          <Textarea
            value={draft.guidancePrompt}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, guidancePrompt: event.target.value })}
            placeholder="Optional: add tone, evidence, or scoring rules that apply across all judges."
            className="min-h-[144px] rounded-[var(--radius-control)] border-transparent bg-muted/40 font-semibold shadow-sm"
          />
        </label>
      </div>
    </div>
  )
}
