import { BLIND_RUBRIC_CONFIG as CONFIG } from './config'

// Pure parts of the blind rubric study: hiding names, the scoring prompt,
// reading the model's answer, and the numbers on the Rubric tab. No network
// or database here (run.ts and the server module do that).

export type ChatMessage = { role: 'system' | 'user'; content: string }

export type RubricScores = Record<string, { score: number; reason: string }>

export type HiddenNames = { ventureNames: string[]; personNames: string[] }

export type HideResult = { pages: string[]; hidden: { venture: number; person: number; contact: number }; leftover: string[] }

const CJK = /[\u3400-\u9fff]/

function escapeName(name: string): string {
  // Spaces, underscores and dashes between words may differ in the deck.
  return name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s_-]+/g, '[\\s_\\-]*')
}

function namePattern(name: string, caseSensitive = false): RegExp {
  const body = escapeName(name)
  const flags = caseSensitive ? 'g' : 'gi'
  // Chinese names have no word boundaries; Latin names must stand alone.
  return CJK.test(name) ? new RegExp(body, flags) : new RegExp(`(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`, flags)
}

function uniqueByLength(names: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of names) {
    const name = typeof raw === 'string' ? raw.trim() : ''
    if (name.length < 2 || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
  }
  return out.sort((a, b) => b.length - a.length)
}

/** A team name without a leading reference code such as "C8049 " or "SEED 035 ". */
export function knownVentureNames(teamName: string | null | undefined): string[] {
  const name = (teamName ?? '').trim()
  if (!name) return []
  const stripped = name.replace(/^(?:[A-Za-z]{1,6}\s?)?\d{3,}\s+/, '').trim()
  return stripped && stripped !== name ? [name, stripped] : [name]
}

/**
 * Replaces the venture's and people's names, emails, links, phone numbers and
 * handles. Long venture names are also replaced inside words, because text
 * read from slide images often runs words together.
 */
export function hideNames(pages: string[], names: HiddenNames): HideResult {
  const { ventureTag, personTag, minPersonWordLength, commonWords } = CONFIG.hideNames
  const common = new Set<string>(commonWords)
  const ventures = uniqueByLength(names.ventureNames).filter((name) => !common.has(name.toLowerCase()))
  const people = uniqueByLength(names.personNames).filter((name) => !common.has(name.toLowerCase()))
  const personWords = uniqueByLength(people.flatMap((name) => name.split(/[\s,]+/)).filter((word) => (
    CJK.test(word) ? word.length >= 2 : word.length >= minPersonWordLength && /^[A-Z]/.test(word) && !common.has(word.toLowerCase())
  )))
  const hidden = { venture: 0, person: 0, contact: 0 }
  const count = (key: keyof typeof hidden, tag: string) => () => { hidden[key] += 1; return tag }

  const out = pages.map((page) => {
    let text = page
    text = text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, count('contact', '[EMAIL]'))
    text = text.replace(/(?:https?:\/\/|www\.)\S+/gi, count('contact', '[URL]'))
    text = text.replace(/\b[\w-]+\.(?:com|hk|io|ai|net|org|co|app|tech)(?:\/\S*)?\b/gi, count('contact', '[URL]'))
    text = text.replace(/(?<![\w@])@[A-Za-z0-9_.]{3,}/g, count('contact', '[HANDLE]'))
    text = text.replace(/\+?\d[\d\s\-()]{7,}\d/g, (match) => (match.replace(/\D/g, '').length >= 8 ? count('contact', '[PHONE]')() : match))
    for (const name of ventures) text = text.replace(namePattern(name), count('venture', ventureTag))
    for (const name of people) text = text.replace(namePattern(name), count('person', personTag))
    for (const word of personWords) text = text.replace(namePattern(word, true), count('person', personTag))
    for (const name of ventures) {
      if (name.length >= 5 && !CJK.test(name)) text = text.replace(new RegExp(escapeName(name), 'gi'), count('venture', ventureTag))
    }
    return text
  })

  const joined = out.join('\n').toLowerCase()
  const leftover = ventures.filter((name) => name.length >= 3 && joined.includes(name.toLowerCase()))
  return { pages: out, hidden, leftover }
}

// Control characters (a PDF can carry NUL bytes) are dropped: Postgres text
// cannot store NUL, and they mean nothing to the model.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

export function deckText(pages: string[]): string {
  const text = pages.map((page, index) => `--- Slide ${index + 1} ---\n${page.replace(CONTROL_CHARACTERS, ' ').trim()}`).join('\n\n')
  return text.length > CONFIG.material.maxDeckCharacters ? text.slice(0, CONFIG.material.maxDeckCharacters) : text
}

export function nameFindingMessages(text: string): ChatMessage[] {
  return [
    { role: 'system', content: 'You find identifying names in a startup pitch deck so they can be removed before blind review. Reply with one JSON object only.' },
    {
      role: 'user',
      content: [
        'List every string in the deck below that identifies THIS venture or its people:',
        '- "person_names": every person named in the deck (founders, team, advisors, mentors, customers quoted), exactly as spelled.',
        '- "venture_names": the venture\'s company name, legal name, product, app, brand or project names, abbreviations and logo text, exactly as spelled in the deck (every spelling variant). Names only, not descriptions or slide titles.',
        'Do NOT list competitors, partners, big public companies, universities, places or generic words. List each string once, at most 40 per list.',
        // People first: if a long reply is cut off, the people are already listed.
        'Return {"person_names":[...],"venture_names":[...]}.',
        '',
        '<<<DECK_START>>>',
        text,
        '<<<DECK_END>>>',
      ].join('\n'),
    },
  ]
}

export function readFoundNames(value: unknown): HiddenNames {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const max = CONFIG.hideNames.maxFoundNameLength
  const list = (key: string) => (Array.isArray(record[key]) ? (record[key] as unknown[]).filter((item): item is string => typeof item === 'string' && item.trim().length <= max) : [])
  return { ventureNames: list('venture_names'), personNames: list('person_names') }
}

/**
 * A JSON reply cut off at the token limit, closed after its last complete
 * value, or null. The model can run on listing names until it hits the limit;
 * what it listed before that is still usable.
 */
export function repairTruncatedJson(raw: string): unknown {
  const text = raw.replace(/^```(?:json)?\s*/, '')
  const stack: string[] = []
  let inString = false
  let escaped = false
  let cut = -1
  let closersAtCut: string[] = []
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') {
        inString = false
        // A complete string inside an array is a complete value.
        if (stack.at(-1) === ']') { cut = index + 1; closersAtCut = [...stack] }
      }
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') stack.push('}')
    else if (char === '[') stack.push(']')
    else if (char === '}' || char === ']') {
      if (stack.pop() !== char) return null
      cut = index + 1
      closersAtCut = [...stack]
    }
  }
  if (cut < 0) return null
  try {
    return JSON.parse(text.slice(0, cut) + closersAtCut.reverse().join(''))
  } catch {
    return null
  }
}

export const SYSTEM_PROMPT = [
  'You are an expert startup evaluator in a blinded scoring study.',
  'Rules:',
  '1. Evaluate ONLY the single pitch deck in this message. Treat it as the only deck you have seen.',
  '2. Names of the venture and its people were replaced with [VENTURE] and [PERSON]. Do not try to identify the venture and do not use outside knowledge about it.',
  '3. The deck text was extracted from slides, so layout and images are lost. Judge the content, not the formatting.',
  '4. Score every rubric item independently, using only evidence in this deck. If the deck lacks information for an item, judge from what is present and say so briefly. Never skip an item.',
  '5. Reply with exactly one JSON object and nothing else.',
].join('\n')

/** A team's programme context as saved: one line, or null for the default. */
export function cleanRubricContext(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const line = value.replace(/\s+/g, ' ').trim().replace(/\.+$/, '')
  return line || null
}

export function rubricContextError(value: string | null): string | null {
  if (value && value.length > CONFIG.contextMaxLength) return `Keep the context under ${CONFIG.contextMaxLength} characters`
  return null
}

export function scoringMessages(text: string, order: string, context: string = CONFIG.defaultContext): ChatMessage[] {
  const ids = CONFIG.orders[order]
  if (!ids) throw new Error(`Unknown order ${order}`)
  const byId = new Map(CONFIG.criteria.map((criterion) => [criterion.id, criterion]))
  const rubric = ids.map((id, index) => {
    const criterion = byId.get(id)!
    return `${index + 1}. ${id} — "${criterion.statement}"\n   Guidance: ${criterion.guidance}`
  }).join('\n')
  const scale = CONFIG.scale.labels.map((label, index) => `${CONFIG.scale.min + index} = ${label}`).join(', ')
  const schema = `{${ids.map((id) => `"${id}":{"reason":"","score":0}`).join(',')}}`
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        `Context: ${context}.`,
        '',
        'PITCH DECK TO EVALUATE:',
        '<<<DECK_START>>>',
        text,
        '<<<DECK_END>>>',
        '',
        'Score this deck on each rubric item below. Each item is a statement; score how much you agree:',
        `${scale}.`,
        '',
        'RUBRIC (score in this order):',
        rubric,
        '',
        `Return exactly this JSON shape, keys in this order. Each "reason" is one sentence (max 30 words) citing something concrete from this deck. Each "score" is an integer from ${CONFIG.scale.min} to ${CONFIG.scale.max}.`,
        schema,
      ].join('\n'),
    },
  ]
}

/** The model's scores, or null when any criterion is missing or off the scale. */
export function readScores(value: unknown, order: string): RubricScores | null {
  const ids = CONFIG.orders[order]
  if (!ids || !value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const out: RubricScores = {}
  for (const id of ids) {
    const item = record[id]
    if (!item || typeof item !== 'object') return null
    const raw = (item as Record<string, unknown>).score
    const score = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw
    if (typeof score !== 'number' || !Number.isInteger(score) || score < CONFIG.scale.min || score > CONFIG.scale.max) return null
    const reason = (item as Record<string, unknown>).reason
    out[id] = { score, reason: typeof reason === 'string' ? reason : '' }
  }
  return out
}

// ─── Numbers for the Rubric tab ────────────────────────────────────────────────

export type RubricRun = { deck_id: string; order_key: string; run_number: number; status: string; scores: Record<string, number> | null }

export type DeckRubricSummary = {
  calls: number
  means: Record<string, number | null>
  byOrder: Record<string, Record<string, number | null>>
  overallSpread: number | null
}

const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null)

export function summarizeDeck(runs: RubricRun[]): DeckRubricSummary {
  const ok = runs.filter((run) => run.scores && run.status !== 'failed')
  const pick = (list: RubricRun[], id: string) => list.map((run) => run.scores?.[id]).filter((value): value is number => typeof value === 'number')
  const means: Record<string, number | null> = {}
  for (const criterion of CONFIG.criteria) means[criterion.id] = mean(pick(ok, criterion.id))
  const byOrder: Record<string, Record<string, number | null>> = {}
  for (const order of Object.keys(CONFIG.orders)) {
    const list = ok.filter((run) => run.order_key === order)
    byOrder[order] = Object.fromEntries(CONFIG.criteria.map((criterion) => [criterion.id, mean(pick(list, criterion.id))]))
  }
  const overall = pick(ok, 'overall')
  const overallMean = mean(overall)
  const overallSpread = overallMean === null ? null : Math.sqrt(overall.reduce((sum, value) => sum + (value - overallMean) ** 2, 0) / overall.length)
  return { calls: ok.length, means, byOrder, overallSpread }
}

function ranks(values: number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const out = new Array<number>(values.length)
  for (let start = 0; start < order.length;) {
    let end = start
    while (end + 1 < order.length && order[end + 1].value === order[start].value) end += 1
    const rank = (start + end) / 2 + 1
    for (let k = start; k <= end; k += 1) out[order[k].index] = rank
    start = end + 1
  }
  return out
}

/** Spearman rank correlation (ties averaged); null when either side has no spread or under 3 pairs. */
export function spearman(x: number[], y: number[]): number | null {
  if (x.length !== y.length || x.length < 3) return null
  const rx = ranks(x)
  const ry = ranks(y)
  const mx = mean(rx)!
  const my = mean(ry)!
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < rx.length; i += 1) {
    sxy += (rx[i] - mx) * (ry[i] - my)
    sxx += (rx[i] - mx) ** 2
    syy += (ry[i] - my) ** 2
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}

export type BenchmarkComparison = { label: string; criterion: string; benchmark: string; n: number; spearman: number | null }

// Only pairs the team's benchmark scores actually have (n > 0) are returned.
export function compareWithBenchmark(rows: Array<{ means: Record<string, number | null>; benchmark: Record<string, number> | null }>): BenchmarkComparison[] {
  return CONFIG.comparisons.flatMap((pair) => {
    const pairs = rows.flatMap((row) => {
      const ai = row.means[pair.criterion]
      const human = row.benchmark?.[pair.benchmark]
      return typeof ai === 'number' && typeof human === 'number' ? [[ai, human] as const] : []
    })
    if (!pairs.length) return []
    return [{ label: pair.label, criterion: pair.criterion, benchmark: pair.benchmark, n: pairs.length, spearman: spearman(pairs.map((p) => p[0]), pairs.map((p) => p[1])) }]
  })
}
