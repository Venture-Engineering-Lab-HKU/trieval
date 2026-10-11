'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Loader2, Save } from 'lucide-react'

type Props = Pick<
  TeamSettingsController,
  'saving'
  | 'instructionSection'
  | 'setInstructionSection'
  | 'instructionSections'
  | 'selectedInstruction'
  | 'savePrompt'
>

export function TeamInstructionsSettings({
  saving,
  instructionSection,
  setInstructionSection,
  instructionSections,
  selectedInstruction,
  savePrompt,
}: Props) {
  return (
    <div className="grid min-w-0 gap-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
      <aside className="h-fit rounded-[var(--radius-panel)] border border-border bg-muted/40 p-2">
        {instructionSections.map((section) => (
          <Button variant="ghost" size="sm"
            key={section.key}
            type="button"
            aria-pressed={instructionSection === section.key}
            onClick={() => setInstructionSection(section.key)}
            className={["inline-block h-auto min-w-0 whitespace-normal", `w-full rounded-[var(--radius-control)] p-4 text-left transition ${
              instructionSection === section.key
                ? 'bg-primary text-primary-foreground'
                : 'bg-card text-foreground hover:bg-secondary'
            }`].join(" ")}
          >
            <span className="block text-sm font-semibold">{section.title}</span>
            <span className={`mt-1 block text-xs font-semibold leading-5 ${
              instructionSection === section.key ? 'text-primary-foreground' : 'text-muted-foreground'
            }`}>
              {section.description}
            </span>
          </Button>
        ))}
      </aside>

      <section className="rounded-[var(--radius-panel)] border border-border bg-card p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <h3 className="text-2xl font-semibold tracking-tight">{selectedInstruction.title}</h3>
            <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-muted-foreground">
              {selectedInstruction.description}
            </p>
          </div>
          {selectedInstruction.required ? (
            <span className="w-fit rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-success">
              Required: {selectedInstruction.required}
            </span>
          ) : (
            <span className="w-fit rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              Optional
            </span>
          )}
        </div>

        <Textarea
          aria-label={`${selectedInstruction.title} instructions`}
          value={selectedInstruction.value}
          onChange={(event) => selectedInstruction.onChange(event.target.value)}
          rows={selectedInstruction.rows}
          className="mt-5 min-h-[460px] rounded-[var(--radius-control)] bg-muted/40 text-sm font-semibold leading-6"
          placeholder="Write the instruction text for this team."
        />

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-semibold leading-5 text-muted-foreground">
            These instructions are saved at team level and reused for future evaluations.
          </p>
          <Button type="button" onClick={savePrompt} disabled={saving} className="rounded-full font-semibold">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save AI instructions
          </Button>
        </div>
      </section>
    </div>
  )
}
