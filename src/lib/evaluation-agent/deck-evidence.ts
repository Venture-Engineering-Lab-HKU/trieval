import type { DeckEvidence } from './types'

export function formatDeckEvidence(evidence: DeckEvidence): string {
  return [
    `Startup: ${evidence.startup_name}`,
    `Summary: ${evidence.summary}`,
    `Problem: ${evidence.problem}`,
    `Solution: ${evidence.solution}`,
    `Market: ${evidence.market}`,
    `Business model: ${evidence.business_model}`,
    `Traction: ${evidence.traction}`,
    `Team: ${evidence.team}`,
    `Financials: ${evidence.financials}`,
    `Ask: ${evidence.ask}`,
    `Visual quality: ${evidence.visual_quality}`,
    `Chart quality: ${evidence.chart_quality}`,
    `Strengths: ${(evidence.strengths || []).join('; ') || 'Not stated'}`,
    `Risks: ${(evidence.risks || []).join('; ') || 'Not stated'}`,
    `Missing information: ${(evidence.missing_information || []).join('; ') || 'Not stated'}`,
  ].join('\n')
}

export function normalizeDeckEvidence(value: Partial<DeckEvidence>): DeckEvidence {
  const text = (input: unknown, fallback = 'Not stated') =>
    typeof input === 'string' && input.trim() ? input.trim() : fallback
  const list = (input: unknown) =>
    Array.isArray(input)
      ? input.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []

  return {
    startup_name: text(value.startup_name, 'Unknown'),
    summary: text(value.summary),
    problem: text(value.problem),
    solution: text(value.solution),
    market: text(value.market),
    business_model: text(value.business_model),
    traction: text(value.traction),
    team: text(value.team),
    financials: text(value.financials),
    ask: text(value.ask),
    visual_quality: text(value.visual_quality),
    chart_quality: text(value.chart_quality),
    strengths: list(value.strengths),
    risks: list(value.risks),
    missing_information: list(value.missing_information),
  }
}
