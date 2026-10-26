import type { CompetitorComparison } from '../competitor-comparison'
import type { GrowthCompetitor } from './contracts'
import { csvTable } from '@/lib/exports/csv'

export function upgradeLocalComparison(entry: CompetitorComparison): GrowthCompetitor {
  return { ...entry, kind: 'Direct', pricing: 'Not recorded', origin: 'manual', researchId: '', sources: [] }
}
export function mergeLocalComparisons(saved: GrowthCompetitor[], local: CompetitorComparison[]) {
  const merged = [...saved]
  for (const entry of local) {
    if (merged.some(row => row.companyName.trim().toLowerCase() === entry.companyName.trim().toLowerCase())) continue
    merged.push(upgradeLocalComparison(entry))
  }
  if (merged.length > 5) throw new Error('Import would exceed five comparisons. Export the browser notes and make room before importing. Nothing was removed.')
  return merged
}

export function growthCompetitorsCsv(entries: GrowthCompetitor[]) {
  return csvTable(['Company', 'Type', 'Company source', 'What they do', 'Overlap', 'Difference to test', 'Next test', 'Pricing', 'Origin', 'Research run', 'Evidence sources', 'Source excerpts', 'Updated'],
    entries.map(entry => [entry.companyName, entry.kind, entry.sourceUrl, entry.companySummary, entry.similarity,
      entry.difference, entry.nextTest, entry.pricing, entry.origin, entry.researchId,
      entry.sources.map(source => `${source.url} (checked ${source.checkedAt})`).join('\n'), entry.sources.map(source => source.quote).filter(Boolean).join('\n'), entry.updatedAt]))
}
