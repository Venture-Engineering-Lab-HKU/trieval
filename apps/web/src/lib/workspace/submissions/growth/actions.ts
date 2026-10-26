import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import { isJudgeOwnedReportPayload } from '@/lib/evaluation/reports/report-contract'
import { reportRubrics, evidenceReferenceLabel, humanizeKey } from '@/lib/evaluation/reports/results-view'
import { pitchImprovementGuidance } from '@/lib/evaluation/reports/pitch-improvement-guidance'
import type { GrowthAction } from './contracts'

function criterionReferences(report: EvaluationResultsReport, rubricId: string, criterionId: string): string[] {
  const raw = report.visual_evidence?.find(row => row.rubric_id === rubricId)?.raw_response
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
  const canonical = (raw as Record<string, unknown>).canonical_evidence
  if (!canonical || typeof canonical !== 'object' || Array.isArray(canonical)) return []
  const criteria = (canonical as Record<string, unknown>).criteria
  if (!Array.isArray(criteria)) return []
  const criterion = criteria.find(item => item && typeof item === 'object' && item.criterion_id === criterionId)
  const evidenceIds: unknown = criterion?.evidence_ids
  return Array.isArray(evidenceIds) ? evidenceIds.filter((value: unknown): value is string => typeof value === 'string') : []
}

export function newGrowthAction(input: Pick<GrowthAction, 'id' | 'title' | 'origin' | 'sourceId'> & Partial<GrowthAction>): GrowthAction {
  return { reason: '', nextStep: '', completion: '', category: '', criterionId: '', reportIds: [], references: [],
    priority: 'Medium', status: 'todo', owner: '', dueDate: '', notes: '', ...input }
}

/** One stable action per criterion. Null evidence is retained alongside assessed criteria.
 * The projection reads saved reports only; it never changes scores or calls a provider. */
export function evaluationActionCandidates(reports: EvaluationResultsReport[]): GrowthAction[] {
  const found = new Map<string, GrowthAction>()
  const unavailable = new Set<string>()
  for (const report of reports.filter(isJudgeOwnedReportPayload)) {
    for (const rubric of reportRubrics(report)) {
      const entries = Object.entries(rubric.criterionScores)
      if (!entries.length && rubric.score === null) entries.push(['source_material', null])
      for (const [criterionId, score] of entries) {
        if (score !== null && (!Number.isFinite(score) || score > 6)) continue
        const guidance = pitchImprovementGuidance(rubric.id, criterionId)
        const name = guidance?.criterionName || humanizeKey(criterionId)
        const recommendation = rubric.actions.find(item => item.split(':')[0].toLowerCase().includes(name.toLowerCase()))
        if (!guidance && score !== null && !recommendation) continue
        const id = `evaluation:${rubric.id}:${criterionId}`
        if (score === null) unavailable.add(id)
        const previous = found.get(id)
        const priority = score === null || score <= 4 ? 'High' : 'Medium'
        if (previous) {
          previous.reportIds = [...new Set([...previous.reportIds, report.evaluation_id])].slice(0, 20)
          if (priority === 'High') previous.priority = priority
          continue
        }
        const reason = rubric.criterionReasoning[criterionId] || (rubric.takeaway === 'No summary returned.' ? '' : rubric.takeaway)
        const specific = criterionReferences(report, rubric.id, criterionId)
        const references = specific.length ? specific.map(value => evidenceReferenceLabel({ slide_number: value }))
          : rubric.slideReferences.map(reference => { const label = evidenceReferenceLabel(reference); return label ? `Category reference: ${label}` : null })
        found.set(id, newGrowthAction({ id, origin: 'evaluation', sourceId: criterionId, criterionId,
          title: (score === null ? `Provide readable evidence for ${name}` : recommendation?.split(':')[0] || `Improve ${name.toLowerCase()}`).slice(0, 1000),
          reason: reason.slice(0, 2000), nextStep: (score === null ? 'Provide the missing source material and run the review again.' : guidance?.nextStep || recommendation?.slice(recommendation.indexOf(':') + 1).trim() || '').slice(0, 1600),
          completion: score === null ? 'The source is readable and this criterion can be assessed in the next review.' : 'Record the result of the suggested check and link the supporting evidence in your next version.',
          category: `${guidance?.focus || (score === null ? 'Source material' : 'Evaluation feedback')} · ${rubric.name}`.slice(0, 200), priority,
          reportIds: [report.evaluation_id], references: [...new Set(references.filter((v): v is string => !!v))].slice(0, 12),
        }))
      }
    }
  }
  return [...found.values()].sort((a, b) => Number(unavailable.has(b.id)) - Number(unavailable.has(a.id))
    || Number(b.priority === 'High') - Number(a.priority === 'High') || b.reportIds.length - a.reportIds.length || a.id.localeCompare(b.id))
}

/** Adding current feedback never overwrites edits, completion or older report provenance. */
export function mergeEvaluationActions(saved: GrowthAction[], candidates: GrowthAction[]) {
  const existing = new Map(saved.map(item => [item.id, item]))
  const result = saved.map(item => ({ ...item }))
  for (const candidate of candidates) {
    const previous = existing.get(candidate.id)
    if (previous) {
      const item = result.find(row => row.id === candidate.id)!
      item.reportIds = [...new Set([...previous.reportIds, ...candidate.reportIds])].slice(0, 20)
    } else if (result.length < 100) result.push(candidate)
  }
  return result
}
