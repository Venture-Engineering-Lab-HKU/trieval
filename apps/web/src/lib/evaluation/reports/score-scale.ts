const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** Shared report provenance: use persisted metadata, not observed scores, to identify a
 * scale. Direct material reviewers emit overall/rubric scores on 0–100.
 * Older jobs without explicit provenance remain unknown; do not guess 5/10. */
export function storedScoreMax(join: unknown): number | null {
  const job = Array.isArray(join) ? join[0] : join
  if (!record(job) || !record(job.model_snapshot)) return null
  const model = job.model_snapshot
  const direct = ['openai-direct-pdf-lab', 'gemini-direct-pdf-lab'].includes(String(model.reviewer_provider))
  const explicit = model.score_max
  if (explicit != null && (typeof explicit !== 'number' || !Number.isFinite(explicit) || explicit <= 0)) return null
  if (direct && explicit != null && explicit !== 100) return null
  return direct ? 100 : typeof explicit === 'number' ? explicit : null
}

export function commonScoreMax(rows: Array<{ score_max?: number | null; average_score?: number; overall_score?: number }>): number | null {
  if (!rows.length) return null
  const maximum = rows[0].score_max
  if (typeof maximum !== 'number' || !Number.isFinite(maximum) || maximum <= 0) return null
  return rows.every(row => row.score_max === maximum &&
    Number.isFinite(row.average_score ?? row.overall_score) &&
    (row.average_score ?? row.overall_score ?? -1) >= 0 &&
    (row.average_score ?? row.overall_score ?? Infinity) <= maximum) ? maximum : null
}
