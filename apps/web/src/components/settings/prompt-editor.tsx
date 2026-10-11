'use client'

import { useId, useRef, useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Eye } from 'lucide-react'
import { EVALUATOR_PROMPT_PLACEHOLDERS } from '@/lib/evaluation/prompt-template'

interface PromptEditorProps {
  value: string
  onChange: (value: string) => void
}

export function PromptEditor({ value, onChange }: PromptEditorProps) {
  const [showPreview, setShowPreview] = useState(false)
  const [showHelp, setShowHelp] = useState(true)
  const helpId = useId()
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const insertPlaceholder = (placeholder: string) => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const newValue = value.substring(0, start) + `{{${placeholder}}}` + value.substring(end)
    onChange(newValue)

    // Retain cursor insertion; do not focus an editor that has since unmounted.
    setTimeout(() => {
      if (textareaRef.current !== textarea) return
      textarea.focus()
      const newPosition = start + placeholder.length + 4
      textarea.setSelectionRange(newPosition, newPosition)
    }, 0)
  }

  return (
    <div className="@container min-w-0 space-y-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold">Evaluation Prompt Template</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Customize the prompt sent to the AI judge. Use placeholders to inject dynamic data.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => setShowHelp(!showHelp)} aria-expanded={showHelp} aria-controls={helpId}>
          {showHelp ? 'Hide' : 'Show'} Help
        </Button>
      </div>
      {showHelp ? <section id={helpId} className="min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4">
        <h4 className="text-sm font-semibold">Available Placeholders</h4>
        <div role="group" aria-label="Insert prompt placeholder" className="grid min-w-0 gap-3 @lg:grid-cols-2">
          {EVALUATOR_PROMPT_PLACEHOLDERS.map(placeholder => <Button key={placeholder.name} type="button" variant="outline"
            disabled={showPreview} onClick={() => insertPlaceholder(placeholder.name)}
            aria-label={`Insert {{${placeholder.name}}}`}
            className="h-auto min-h-11 max-w-full flex-wrap items-start justify-start whitespace-normal break-words p-3 text-left">
            <Badge variant={placeholder.required ? 'default' : 'secondary'} className="max-w-full break-all whitespace-normal">{`{{${placeholder.name}}}`}</Badge>
            <span className="min-w-0 flex-1 text-xs font-normal leading-5 text-muted-foreground">{placeholder.description}</span>
          </Button>)}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">{showPreview ? 'Switch to Edit to insert placeholders.' : 'Choose any placeholder to insert it at the cursor position.'}</p>
      </section> : null}
      <div role="group" aria-label="Prompt editor view" className="flex flex-wrap gap-2">
        <Button type="button" variant={showPreview ? 'outline' : 'default'} aria-pressed={!showPreview} onClick={() => setShowPreview(false)}>Edit</Button>
        <Button type="button" variant={showPreview ? 'default' : 'outline'} aria-pressed={showPreview} onClick={() => setShowPreview(true)}><Eye className="size-4" />Preview</Button>
      </div>
      {!showPreview ? <Field label="Evaluation prompt template" hint="Keep the required placeholders in your template. Saving remains a separate action.">
        {(control) => <Textarea {...control} ref={textareaRef} value={value} onChange={event => onChange(event.target.value)}
          rows={20} className="min-w-0 font-mono text-sm" placeholder="Enter your prompt template here..." />}
      </Field> : <section aria-label="Prompt template preview" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4">
        <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-words font-mono text-sm leading-6">{value || 'No prompt template defined'}</pre>
      </section>}
      <p className="text-xs text-muted-foreground">{value.length} characters</p>
    </div>
  )
}
