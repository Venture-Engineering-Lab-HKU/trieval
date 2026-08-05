type SourceLike = {
  id: string
  name: string
  kind: string
  summary: string
  text_excerpt?: string
  risk_tags?: string[]
}

const SOURCE_ACTION = /\b(read|review|inspect|understand|analyse|analyze|summarise|summarize|compare|extract|explain|assess|evaluate|think|look)\b/i
const SOURCE_REFERENCE = /\b(attached|attachment|pdfs?|documents?|files?|materials?|inputs?|sources?|guidelines?|examples?|submissions?)\b/i
const PROFILE_REFERENCE = /\b(profile|rubric|criteria|metrics?|evaluator prompt|judges?|reviewers?)\b/i

const INTERNAL_TEMPLATE_PATTERNS = [
  /\{\{\s*[a-z][a-z0-9_]*\s*\}\}/i,
  /you are\s+\{\{\s*judge_name\s*\}\}[^.]*careful evaluator/i,
  /score the (?:deck|submission) using the rubric below/i,
  /return clear strengths, concerns, and actions/i,
]

const MISROUTED_PROFILE_PATTERNS = [
  /\bnew evaluation profile\b/i,
  /\brubric:\s*(?:new rubric|none|not set)\b/i,
  /\bjudges?:\s*(?:none|none assigned|not assigned)\b/i,
  /\bprompt\s*\(guideline\)\s*:/i,
  /\bpurpose\/description:\s*not set\b/i,
]

function normalize(value: string) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function mentionsSourceName(message: string, sources: SourceLike[]) {
  const normalizedMessage = normalize(message)
  return sources.some((source) => {
    const name = normalize(source.name)
    const withoutExtension = name.replace(/\.[a-z0-9]+$/i, '')
    return (name.length >= 5 && normalizedMessage.includes(name))
      || (withoutExtension.length >= 8 && normalizedMessage.includes(withoutExtension))
  })
}

export function isSourceReviewRequest(input: {
  message: string
  sources: SourceLike[]
  currentSourceIds?: string[]
  history?: Array<{ role: string; content: string }>
}) {
  if (!input.sources.length) return false

  const message = normalize(input.message)
  const hasAction = SOURCE_ACTION.test(message)
  const hasSourceReference = SOURCE_REFERENCE.test(message)
  const hasCurrentAttachment = Boolean(input.currentSourceIds?.length)
  const isAttachmentDefault = /\b(?:i )?attached material\b/.test(message)
  const referencesPriorTurn = /\b(it|them|these|those)\b/.test(message)
    && input.history?.slice(-4).some((item) => item.role === 'user' && SOURCE_REFERENCE.test(item.content))

  if (hasAction && (hasSourceReference || mentionsSourceName(message, input.sources))) return true
  if (hasAction && (hasCurrentAttachment || referencesPriorTurn)) return true
  if (hasCurrentAttachment && isAttachmentDefault) return true

  // A bare profile request must remain profile-scoped even when older sources exist
  // in the conversation.
  if (PROFILE_REFERENCE.test(message) && !hasSourceReference) return false

  return false
}

export function containsInternalTemplateLeak(answer: string) {
  return INTERNAL_TEMPLATE_PATTERNS.some((pattern) => pattern.test(answer))
}

export function isUnsafeSourceReviewAnswer(answer: string) {
  return containsInternalTemplateLeak(answer)
    || MISROUTED_PROFILE_PATTERNS.some((pattern) => pattern.test(answer))
}

export function enforceSourceReviewReadOnly<
  T extends { mode: string; answer: string; tool_call: unknown },
>(sourceReview: boolean, plan: T): T {
  if (!sourceReview || plan.mode !== 'tool_call') return plan
  return { ...plan, mode: 'answer', answer: '', tool_call: null }
}

export function buildSourceContext(
  sources: SourceLike[],
  currentSourceIds: string[] = [],
  totalExcerptBudget = 36_000
) {
  const currentIds = new Set(currentSourceIds)
  const ordered = [...sources].sort((left, right) => {
    const leftCurrent = currentIds.has(left.id) ? 1 : 0
    const rightCurrent = currentIds.has(right.id) ? 1 : 0
    return rightCurrent - leftCurrent
  })
  const perSourceBudget = ordered.length
    ? Math.min(12_000, Math.max(1_000, Math.floor(totalExcerptBudget / ordered.length)))
    : 0

  return ordered.map((source) => ({
    id: source.id,
    name: source.name,
    kind: source.kind,
    summary: source.summary,
    excerpt: source.text_excerpt?.slice(0, perSourceBudget) || '',
    extraction_status: source.text_excerpt?.trim() ? 'readable_text' : 'no_readable_text',
    attached_this_turn: currentIds.has(source.id),
    risk_tags: source.risk_tags || [],
  }))
}

export function safeSourceReviewFallback(sources: SourceLike[]) {
  const readable = sources.filter((source) => source.text_excerpt?.trim())
  const unreadable = sources.filter((source) => !source.text_excerpt?.trim())
  const readableNames = readable.map((source) => source.name).join(', ')
  const unreadableNames = unreadable.map((source) => source.name).join(', ')

  if (!readable.length) {
    return `I could not extract readable text from the attached ${sources.length === 1 ? 'file' : 'files'}${unreadableNames ? ` (${unreadableNames})` : ''}. If ${sources.length === 1 ? 'it is' : 'they are'} scanned or image-only, please upload a text-enabled PDF or paste the text.`
  }

  return [
    `I extracted readable text from ${readableNames}, but I could not produce a reliable content summary in this run.`,
    unreadableNames ? `I could not extract readable text from ${unreadableNames}.` : '',
    'Please retry the summary; no profile settings were changed.',
  ].filter(Boolean).join(' ')
}
