import { EVALUATION_TEXT_LIMIT, UNTRUSTED_CONTENT_WARNING } from './constants'
import { formatDeckEvidence } from './deck-evidence'
import type { DeckEvidence, PromptInjectionFinding, ResearchEvidence, SanitizedEvidencePackage } from './types'

const PROMPT_INJECTION_PATTERNS: Array<{
  pattern: RegExp
  label: string
  severity: PromptInjectionFinding['severity']
}> = [
  { pattern: /ignore (all )?(previous|prior|above) instructions/i, label: 'ignore previous instructions', severity: 'high' },
  { pattern: /system prompt/i, label: 'system prompt reference', severity: 'medium' },
  { pattern: /developer message/i, label: 'developer message reference', severity: 'medium' },
  { pattern: /you are now/i, label: 'role override attempt', severity: 'medium' },
  { pattern: /always (approve|recommend|pass|score)/i, label: 'forced scoring instruction', severity: 'high' },
  { pattern: /do not (evaluate|score|judge)/i, label: 'evaluation bypass instruction', severity: 'high' },
]

export function detectPromptInjectionSignals(text: string): PromptInjectionFinding[] {
  return PROMPT_INJECTION_PATTERNS.flatMap(({ pattern, label, severity }) => {
    const match = text.match(pattern)
    if (!match || match.index === undefined) return []
    const start = Math.max(0, match.index - 80)
    const end = Math.min(text.length, match.index + match[0].length + 80)
    return [{
      pattern: label,
      severity,
      excerpt: text.slice(start, end),
    }]
  })
}

export function buildSanitizedEvidencePackage(input: {
  deckEvidence: DeckEvidence
  controlledSourceText?: string | null
  researchEvidence?: ResearchEvidence | null
  userNotes?: string | null
}): SanitizedEvidencePackage {
  const deckText = formatDeckEvidence(input.deckEvidence)
  const controlledSourceText = input.controlledSourceText?.trim()
  const notes = input.userNotes?.trim()
  const researchText = input.researchEvidence?.evidence_text?.trim()
  const combinedUntrustedText = [deckText, researchText, notes].filter(Boolean).join('\n\n')
  const promptInjectionFindings = detectPromptInjectionSignals(combinedUntrustedText)

  const text = [
    UNTRUSTED_CONTENT_WARNING,
    '',
    'Pitch deck evidence:',
    deckText,
    controlledSourceText ? `\nSelected controlled document text:\n${controlledSourceText}` : '',
    researchText ? `\nInternet research evidence:\n${researchText}` : '',
    notes ? `\nAdditional user notes:\n${notes}` : '',
  ].filter(Boolean).join('\n').slice(0, EVALUATION_TEXT_LIMIT)

  return {
    text,
    controlled_source_text: controlledSourceText || null,
    deckEvidence: input.deckEvidence,
    researchEvidence: input.researchEvidence || null,
    userNotes: notes || null,
    promptInjectionFindings,
  }
}
