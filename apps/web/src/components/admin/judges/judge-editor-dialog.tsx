'use client'

import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { OptionCards } from '@/components/ui/option-cards'
import { Dialog } from '@/components/ui/dialog'
import { SectionHeading } from '@/components/layout/section-heading'
import { COMPARISON_TRACKS, type ComparisonTrack } from '@/lib/workspace/comparison-track'
import type { JudgeEditorState, JudgeEditorUpdater, JudgeSaveMode } from '@/lib/evaluation/judge-editor-contracts'

export function JudgeEditorDialog({ editor, saveMode, selectedJudgeId, saving, readReady, onUpdate, onToggleTrack, onReset, onSave, onClose }: {
  editor: JudgeEditorState
  saveMode: JudgeSaveMode
  selectedJudgeId: string | null
  saving: boolean
  readReady: boolean
  onUpdate: JudgeEditorUpdater
  onToggleTrack: (track: ComparisonTrack) => void
  onReset: () => void
  onSave: () => void
  onClose: () => void
}) {
  const profileFields = [
    ['judge_id', 'Judge ID'], ['name', 'Name'], ['role_label', 'Role label'], ['title', 'Title'],
    ['firm', 'Firm'], ['expertise', 'Expertise'], ['personality', 'Personality'],
  ] as const
  const traits = [['strictness', 'Strictness'], ['risk_tolerance', 'Risk tolerance'], ['experience_level', 'Experience']] as const
  const background = [['years_in_vc', 'Years in VC'], ['age', 'Age'], ['gender', 'Gender'], ['education', 'Education']] as const
  return <Dialog label="Judge editor" onClose={onClose} className="max-w-[1100px]">
    <div className="@container min-w-0 bg-card text-card-foreground" aria-busy={saving}>
      <div className="flex items-start justify-between gap-4 border-b border-border p-4 sm:p-6">
        <div className="min-w-0"><p className="text-xs font-semibold uppercase text-muted-foreground">{saveMode === 'create' ? 'Create persona' : 'Edit persona'}</p>
          <h2 className="mt-2 break-words text-xl font-semibold">{saveMode === 'create' ? 'New judge' : editor.name || selectedJudgeId}</h2></div>
        <Button type="button" variant="outline" size="icon" onClick={onClose} aria-label="Close judge editor"><X className="size-5" /></Button>
      </div>
      <div className="grid min-w-0 gap-5 p-4 @4xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] sm:p-6">
        <div className="min-w-0 space-y-5">
          <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <SectionHeading level={3} title="Profile" description="Identity and visible reviewer background." />
            <div className="grid min-w-0 gap-4 @xl:grid-cols-2">{profileFields.map(([key, label]) => <Field key={key} label={label}>
              {control => <Input {...control} value={editor[key]} onChange={event => onUpdate(key, event.target.value)} disabled={key === 'judge_id' && saveMode === 'edit'} />}
            </Field>)}</div>
            <Field label="Investment strategy">{control => <Textarea {...control} value={editor.investment_strategy} onChange={event => onUpdate('investment_strategy', event.target.value)} rows={4} />}</Field>
          </section>
          <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <SectionHeading level={3} title="Behavior" description="Controls matching and prompt tone for evaluation runs." />
            <div className="grid min-w-0 gap-4 @xl:grid-cols-3">{traits.map(([key, label]) => <Field key={key} label={label} hint="Rounded and clamped to 1–5 on save.">
              {control => <Input {...control} value={editor[key]} onChange={event => onUpdate(key, event.target.value)} />}
            </Field>)}</div>
            <Field label="Industry focus" hint="Comma-separated industries.">{control => <Input {...control} value={editor.industry_focus} onChange={event => onUpdate('industry_focus', event.target.value)} />}</Field>
          </section>
          <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <SectionHeading level={3} title="Pool" description="Controls whether this judge appears in the default reviewer pool." />
            <OptionCards label="Judge status" value={editor.status} onChange={value => onUpdate('status', value)} columnsClassName="md:grid-cols-2" options={[
              { value: 'active', label: 'Active', description: 'Available in the reviewer library.' },
              { value: 'archived', label: 'Archived', description: 'Excluded from the default pool.' },
            ]} />
            <Field label="Default pool">{control => <Button {...control} type="button" variant={editor.is_default_pool ? 'secondary' : 'outline'} aria-pressed={editor.is_default_pool} onClick={() => onUpdate('is_default_pool', !editor.is_default_pool)}>
              {editor.is_default_pool ? 'Included' : 'Not included'}
            </Button>}</Field>
            <Field label="Display order" hint="Optional number; blank values are saved as null.">{control => <Input {...control} value={editor.display_order} onChange={event => onUpdate('display_order', event.target.value)} />}</Field>
            <OptionCards label="Persona type" value={editor.persona_type} onChange={value => onUpdate('persona_type', value)} options={[
              { value: 'synthetic', label: 'Synthetic', description: 'An authored reviewer persona.' },
              { value: 'imported', label: 'Imported', description: 'A persona imported into this library.' },
              { value: 'legacy', label: 'Legacy', description: 'A retained legacy persona.' },
            ]} />
          </section>
          <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <SectionHeading level={3} title="Evaluator instructions" description="Use the profile builder by default. Add advanced instructions only when this evaluator needs special behavior." />
            <OptionCards label="Evaluator authoring mode" value={editor.authoring_mode} onChange={value => onUpdate('authoring_mode', value)} columnsClassName="md:grid-cols-2" options={[
              { value: 'form', label: 'Profile builder', description: 'Use structured persona fields.' },
              { value: 'prompt', label: 'Advanced instructions', description: 'Provide evaluator-specific instructions.' },
            ]} />
            {editor.authoring_mode === 'prompt' ? <Field label="Advanced evaluator instructions" hint="Required for advanced mode.">{control => <Textarea {...control} value={editor.prompt_override} onChange={event => onUpdate('prompt_override', event.target.value)} rows={10} className="font-mono" />}</Field> : null}
            <Field label="Internal notes">{control => <Textarea {...control} value={editor.form_notes} onChange={event => onUpdate('form_notes', event.target.value)} rows={4} />}</Field>
          </section>
        </div>
        <aside className="min-w-0 space-y-5" aria-label="Persona coverage and background">
          <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <SectionHeading level={3} title="Track coverage" description="Controls where this judge appears in comparison groups. At least one track is retained." />
            <div role="group" aria-label="Comparison tracks" className="flex flex-wrap gap-2">{COMPARISON_TRACKS.map(track => <Button key={track} type="button" variant={editor.comparison_tracks.includes(track) ? 'secondary' : 'outline'} aria-pressed={editor.comparison_tracks.includes(track)} onClick={() => onToggleTrack(track)}>{track}</Button>)}</div>
          </section>
          <section className="min-w-0 space-y-4 rounded-[var(--radius-control)] bg-muted/40 p-4">
            <SectionHeading level={3} title="Profile details" description="Optional demographic/background fields." />
            {background.map(([key, label]) => <Field key={key} label={label}>{control => <Input {...control} value={editor[key]} onChange={event => onUpdate(key, event.target.value)} />}</Field>)}
          </section>
        </aside>
      </div>
      {!readReady ? <p role="status" className="px-4 pb-4 text-sm text-muted-foreground sm:px-6">Saving is unavailable until the library loads successfully and the edited judge is still present. Your draft is retained.</p> : null}
      <div className="flex flex-wrap justify-end gap-3 border-t border-border p-4 sm:p-5">
        <Button type="button" variant="outline" onClick={onReset} disabled={saving}>Reset</Button>
        <Button type="button" onClick={onSave} disabled={saving || !readReady}>{saving ? 'Saving...' : saveMode === 'create' ? 'Create judge' : 'Save changes'}</Button>
      </div>
    </div>
  </Dialog>
}
