import type { EvaluationResultsReport, RubricView } from './contracts'
import { isJudgeOwnedReportPayload } from './report-contract'
import { pitchImprovementGuidance } from './pitch-improvement-guidance'
import {
  arrayText, buildPitchImprovementPlan, evidenceReferenceLabel, formatScore, recommendationLabel,
  reportRubrics, reviewerIdentity, sentenceCase, sortRubrics, uniqueText,
} from './results-view'

export type ReportPdfInput = {
  title: string
  versionName: string
  teamName?: string | null
  reports: EvaluationResultsReport[]
}

export type ReportPdfFindings = {
  criteria: Array<{ name: string; score: string; reasoning: string | null }>
  strengths: string[]
  concerns: string[]
  actions: string[]
  grounding: string | null
  references: string[]
}

export type ReportPdfModel = ReturnType<typeof buildReportPdfModel>

// Placeholders the shared view projection uses when a narrative is missing.
const EMPTY_TAKEAWAYS = new Set(['No summary returned.', 'Criterion score returned without a rubric narrative.'])

function criterionName(rubricId: string, criterionId: string) {
  return pitchImprovementGuidance(rubricId, criterionId)?.criterionName || sentenceCase(criterionId)
}

function findings(rubric: RubricView): ReportPdfFindings {
  const reasons = Object.values(rubric.criterionReasoning).map((reason) => reason.trim()).filter(Boolean)
  const ids = [...new Set([...Object.keys(rubric.criterionScores), ...Object.keys(rubric.criterionReasoning)])]
  return {
    // A lone criterion that is the category itself is the older score-only format.
    criteria: ids.filter((id) => id !== rubric.id || rubric.criterionReasoning[id]).map((id) => ({
      name: criterionName(rubric.id, id),
      score: formatScore(rubric.criterionScores[id]),
      reasoning: rubric.criterionReasoning[id]?.trim() || null,
    })),
    strengths: uniqueText(rubric.strengths, Infinity),
    concerns: uniqueText(rubric.concerns, Infinity),
    // Stored actions often repeat a criterion's reason, which is printed beside its score.
    actions: uniqueText(rubric.actions.map((action) => {
      const reason = reasons.find((item) => action.trim().endsWith(`: ${item}`))
      return reason ? action.trim().slice(0, -(reason.length + 2)) : action
    }), Infinity),
    grounding: rubric.visualGrounding?.trim() || null,
    references: uniqueText(rubric.slideReferences.map(evidenceReferenceLabel), Infinity),
  }
}

function takeaway(rubric: RubricView) {
  return EMPTY_TAKEAWAYS.has(rubric.takeaway) || rubric.takeaway === rubric.visualGrounding?.trim()
    || [...rubric.strengths, ...rubric.concerns, ...rubric.actions].some((item) => item.trim() === rubric.takeaway)
    ? null
    : rubric.takeaway
}

function judgeOwnedCategories(entries: JudgeEntry[]) {
  const rubrics = sortRubrics([...new Map(entries.flatMap((entry) => entry.rubrics).map((rubric) => [rubric.id, rubric])).values()])
  return rubrics.map(({ id, name }) => {
    // Judges share one evidence ledger, so identical findings are printed once.
    const groups = new Map<string, { judges: string[]; findings: ReportPdfFindings }>()
    const opinions = entries.flatMap((entry) => {
      const rubric = entry.rubrics.find((item) => item.id === id)
      if (!rubric) return []
      const value = findings(rubric)
      const key = JSON.stringify(value)
      const group = groups.get(key)
      if (group) group.judges.push(entry.name)
      else groups.set(key, { judges: [entry.name], findings: value })
      return [{
        judge: entry.name,
        role: entry.role,
        score: formatScore(rubric.score),
        take: takeaway(rubric),
      }]
    })
    return { id, name, groups: [...groups.values()], opinions }
  })
}

type JudgeEntry = { report: EvaluationResultsReport; name: string; role: string | null; rubrics: RubricView[] }

/**
 * Pure projection of already-saved reports for the shareable PDF. Like the CSV, it
 * never prints judge-owned compatibility aggregates, raw payloads, model names or
 * judge prompts, and it does not infer a score scale from observed values.
 */
export function buildReportPdfModel({ title, versionName, teamName, reports }: ReportPdfInput) {
  const entries: JudgeEntry[] = reports.map((report, index) => ({
    report, ...reviewerIdentity(report, index), rubrics: reportRubrics(report),
  }))
  const owned = entries.filter((entry) => isJudgeOwnedReportPayload(entry.report))
  const individual = entries.filter((entry) => !isJudgeOwnedReportPayload(entry.report))
  const categories = judgeOwnedCategories(owned)
  const dates = reports.map((report) => new Date(report.created_at || '').getTime()).filter(Number.isFinite)

  return {
    title: title.trim() || 'Submission',
    versionName,
    teamName: teamName?.trim() || null,
    evaluatedAt: dates.length ? new Date(Math.max(...dates)) : null,
    judgeCount: reports.length,
    improvements: buildPitchImprovementPlan(owned.map((entry) => entry.report)).map((item) => ({
      ...item, references: uniqueText(item.slideReferences.map(evidenceReferenceLabel), Infinity),
    })),
    matrix: {
      categories: categories.map((category) => category.name),
      rows: owned.map((entry) => ({
        judge: entry.name,
        scores: categories.map((category) => formatScore(entry.rubrics.find((rubric) => rubric.id === category.id)?.score)),
      })),
    },
    categories,
    judgeReports: individual.map(({ report, name, role, rubrics }) => ({
      id: report.evaluation_id,
      name,
      role: [role, report.judge_firm].filter(Boolean).join(' · ') || null,
      overallScore: formatScore(report.overall_score),
      decision: report.pass_fail ? 'Recommended' : 'Not recommended',
      comment: report.comments?.trim() || null,
      strengths: report.feedback_pros?.trim() || null,
      concerns: report.feedback_cons?.trim() || null,
      actions: report.feedback_recommendations?.trim() || null,
      rejectionReasons: arrayText(report.rejection_reasons),
      rubrics: rubrics.map((rubric) => ({
        id: rubric.id,
        name: sentenceCase(rubric.name),
        score: formatScore(rubric.score),
        recommendation: recommendationLabel(rubric.recommendation),
        takeaway: takeaway(rubric),
        findings: findings(rubric),
      })),
    })),
  }
}

export function reportPdfFileName(title: string, versionName: string, date = new Date()) {
  // Keep letters in any script: students' names must survive in the file name.
  const part = (value: string) => value.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '_').replace(/^[_.]+|_+$/g, '').slice(0, 80)
  return `evaluation-${part(title) || 'submission'}-${part(versionName) || 'version'}-${date.toISOString().split('T')[0]}.pdf`
}
