import { csvTable } from '@/lib/exports/csv'

export const MAX_COMPETITOR_COMPARISONS = 5
export const COMPETITOR_FIELD_LIMITS = {
  companyName: 120,
  sourceUrl: 2000,
  companySummary: 1000,
  similarity: 1000,
  difference: 1000,
  nextTest: 1000,
} as const

export type CompetitorDraft = Record<keyof typeof COMPETITOR_FIELD_LIMITS, string>
export type CompetitorComparison = CompetitorDraft & { id: string; updatedAt: string }
export type CompetitorFieldErrors = Partial<Record<keyof CompetitorDraft, string>>

export function emptyCompetitorDraft(): CompetitorDraft {
  return { companyName: '', sourceUrl: '', companySummary: '', similarity: '', difference: '', nextTest: '' }
}

export function competitorStorageKey(actorId: string, versionId: string) {
  return `trieval-competitors-v1:${encodeURIComponent(actorId)}:${encodeURIComponent(versionId)}`
}

export function validateCompetitorDraft(value: CompetitorDraft) {
  const draft = emptyCompetitorDraft()
  const errors: CompetitorFieldErrors = {}
  for (const field of Object.keys(COMPETITOR_FIELD_LIMITS) as Array<keyof CompetitorDraft>) {
    draft[field] = typeof value[field] === 'string' ? value[field].trim() : ''
    if (field !== 'nextTest' && !draft[field]) errors[field] = 'Enter this detail.'
    if (draft[field].length > COMPETITOR_FIELD_LIMITS[field]) errors[field] = `Use ${COMPETITOR_FIELD_LIMITS[field]} characters or fewer.`
  }
  if (draft.sourceUrl && !errors.sourceUrl) {
    try {
      const url = new URL(draft.sourceUrl)
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('Invalid source')
      draft.sourceUrl = url.href
      if (draft.sourceUrl.length > COMPETITOR_FIELD_LIMITS.sourceUrl) errors.sourceUrl = 'Use a shorter source link.'
    } catch {
      errors.sourceUrl = 'Enter a full http or https source link without login details.'
    }
  }
  return { draft, errors, valid: Object.keys(errors).length === 0 }
}

export function readCompetitorComparisons(serialized: string | null): CompetitorComparison[] {
  if (serialized === null) return []
  if (serialized.length > 80_000) throw new Error('Saved comparisons are too large to read.')
  const stored = JSON.parse(serialized)
  if (stored?.version !== 1 || !Array.isArray(stored.entries) || stored.entries.length > MAX_COMPETITOR_COMPARISONS) {
    throw new Error('Saved comparisons have an unsupported format.')
  }
  const ids = new Set<string>()
  const names = new Set<string>()
  return stored.entries.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('A saved comparison could not be read.')
    const row = entry as CompetitorComparison
    if (Object.keys(COMPETITOR_FIELD_LIMITS).some((field) => typeof row[field as keyof CompetitorDraft] !== 'string')) {
      throw new Error('A saved comparison is incomplete.')
    }
    const { draft, valid } = validateCompetitorDraft(row)
    const name = draft.companyName.toLowerCase()
    if (!valid || typeof row.id !== 'string' || !row.id.trim() || row.id.length > 100 || ids.has(row.id) || names.has(name)
      || typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt))) {
      throw new Error('A saved comparison is invalid or duplicated.')
    }
    ids.add(row.id)
    names.add(name)
    return { ...draft, id: row.id, updatedAt: row.updatedAt }
  })
}

export function serializeCompetitorComparisons(entries: CompetitorComparison[]) {
  return JSON.stringify({ version: 1, entries })
}

export function competitorComparisonsCsv(entries: CompetitorComparison[]) {
  return csvTable(
    ['Company', 'Source', 'What they do', 'Similarity', 'Difference to test', 'Next test', 'Notes updated'],
    entries.map((entry) => [entry.companyName, entry.sourceUrl, entry.companySummary, entry.similarity, entry.difference, entry.nextTest, entry.updatedAt]),
  )
}
