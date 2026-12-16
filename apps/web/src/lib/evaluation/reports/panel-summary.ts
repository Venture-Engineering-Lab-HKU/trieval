import type { EvaluationResultsReport, JudgePanelNotes, PanelPoint, PanelSummary } from './contracts'
import type { AgentReportRow } from './submission-contracts'
import { asOne } from './relations'

// Reads what a Jev question-panel report saved for its summary view: the deck
// summary in the job's evidence ledger and each judge's points in the judge's
// raw response. Every other report has neither and reads as null or empty.
// Saved JSON is checked field by field; a malformed point is left out.

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

export function readPanelPoint(value: unknown): PanelPoint | null {
  const point = record(value)
  const title = text(point?.title)
  const detail = text(point?.detail)
  if (!point || !title || !detail) return null
  const slide = count(point.slide)
  return {
    title,
    detail,
    quote: text(point.quote),
    slide: slide ? slide : null,
    fix: text(point.fix),
    part: text(point.part),
  }
}

function readPoints(value: unknown): PanelPoint[] {
  return Array.isArray(value) ? value.map(readPanelPoint).filter((point): point is PanelPoint => point !== null) : []
}

/** The deck summary saved under the ledger's `question_panel.report.deck`. */
export function readPanelSummary(value: unknown): PanelSummary | null {
  const deck = record(value)
  const verdict = text(deck?.verdict)
  const panelScore = typeof deck?.panelScore === 'number' && Number.isFinite(deck.panelScore) ? deck.panelScore : null
  const judges = count(deck?.judges)
  const backers = count(deck?.backers)
  if (!deck || !verdict || panelScore === null || !judges || backers === null || backers > judges) return null
  return {
    verdict,
    panelScore,
    backers,
    judges,
    headline: text(deck.headline),
    strengths: readPoints(deck.strengths),
    concerns: readPoints(deck.concerns),
    moreFixes: readPoints(deck.moreFixes).filter((point) => point.fix),
  }
}

/** The summary of the agent report a submission version shows, when it has one. */
export function submissionPanelSummary(report: AgentReportRow | null): PanelSummary | null {
  if (!report?.reviewer_evaluations?.length) return null
  const evidence = asOne(asOne(report.evaluation_jobs)?.evaluation_evidence)
  return readPanelSummary(evidence?.panel_summary)
}

export function judgePanelNotes(report: EvaluationResultsReport): JudgePanelNotes {
  const raw = record(report.raw_response)
  const points = record(raw?.points)
  return {
    lens: text(raw?.lens),
    strengths: readPoints(points?.strengths),
    concerns: readPoints(points?.concerns),
  }
}
