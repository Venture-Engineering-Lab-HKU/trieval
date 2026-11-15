// Check an owner-written judge against the owner's own ratings.
//
// No model calls. Inputs are a judge run (judge-runner.ts) and a golden set the
// owner rated by hand. The report answers the questions that decide whether a
// judge can be trusted: does it rank decks the way the owner does, criterion by
// criterion; does it give the same deck the same score twice; does it agree
// with the owner's head-to-head picks; and do its scores pile up on one number.

import type { CustomJudgeSpec } from './judge-spec'
import type { CustomJudgeRun } from './judge-runner'

export type GoldenDeck = {
  deck: string
  /** Owner's overall rating on the golden set's scale. */
  overall?: number
  /** Owner's per-criterion ratings, keyed by criterion id. */
  scores?: Record<string, number>
  would_back?: boolean
}

export type GoldenPair = { a: string; b: string; winner: string }

export type GoldenSet = {
  rater: string
  /** Scale the owner rated on. Default 1-10. A 1-5 scale is rescaled for gaps; ranks are unaffected. */
  scale?: { min: number; max: number }
  decks: GoldenDeck[]
  pairs?: GoldenPair[]
}

export type AgreementRow = {
  target: string
  n: number
  spearman: number | null
  mean_abs_gap: number | null
  /** Judge minus owner, on the 1-10 scale. Positive means the judge is more generous. */
  bias: number | null
}

export type RepeatRow = { target: string; decks: number; mean_abs_change: number | null; same_level_rate: number | null }

export type CalibrationThresholds = {
  min_overall_spearman: number
  max_repeat_change: number
  min_pair_agreement: number
}

/**
 * Starting thresholds, not research results. A judge that ranks ten decks with
 * Spearman 0.6 against its owner, moves under 0.75 points on a re-read and wins
 * 70% of the owner's pairs is good enough to try on new decks.
 */
export const DEFAULT_THRESHOLDS: CalibrationThresholds = {
  min_overall_spearman: 0.6,
  max_repeat_change: 0.75,
  min_pair_agreement: 0.7,
}

export type CalibrationReport = {
  spec_id: string
  rater: string
  decks_rated: number
  decks_judged: number
  agreement: AgreementRow[]
  backing: { n: number; agree: number } | null
  pairs: { n: number; agree: number; ties: number; misses: GoldenPair[] } | null
  repeat_consistency: RepeatRow[]
  magnets: { score: number; share: number }[]
  unjudgeable: { deck: string; criterion_id: string; reason: string }[]
  failed_cells: number
  weakest_criterion: string | null
  verdict: { ready: boolean; reasons: string[] }
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const round = (value: number | null, digits = 2) => value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits

function ranks(values: number[]): number[] {
  const order = values.map((value, index) => [value, index] as const).sort((a, b) => a[0] - b[0])
  const output = new Array<number>(values.length)
  for (let start = 0; start < order.length;) {
    let end = start
    while (end + 1 < order.length && order[end + 1][0] === order[start][0]) end += 1
    for (let k = start; k <= end; k += 1) output[order[k][1]] = (start + end) / 2
    start = end + 1
  }
  return output
}

function pearson(x: number[], y: number[]): number | null {
  if (x.length < 3) return null
  const mx = mean(x)
  const my = mean(y)
  let sxy = 0
  let sxx = 0
  let syy = 0
  x.forEach((value, index) => {
    sxy += (value - mx) * (y[index] - my)
    sxx += (value - mx) ** 2
    syy += (y[index] - my) ** 2
  })
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}

export const spearman = (x: number[], y: number[]) => pearson(ranks(x), ranks(y))

function rescaler(scale: GoldenSet['scale']) {
  const min = scale?.min ?? 1
  const max = scale?.max ?? 10
  if (max <= min) throw new Error('Golden set scale max must be above min')
  return (value: number) => 1 + ((value - min) / (max - min)) * 9
}

/** Mean judge score per deck and target ("overall" or a criterion id), over repeats. */
function judgeMeans(run: CustomJudgeRun) {
  const sums = new Map<string, Map<string, number[]>>()
  const push = (deck: string, target: string, value: number) => {
    if (!sums.has(deck)) sums.set(deck, new Map())
    const byTarget = sums.get(deck)!
    if (!byTarget.has(target)) byTarget.set(target, [])
    byTarget.get(target)!.push(value)
  }
  for (const deckRun of run.runs) {
    if (deckRun.overall !== null) push(deckRun.deck, 'overall', deckRun.overall)
    for (const judgement of deckRun.judgements) if (judgement.score !== null) push(deckRun.deck, judgement.criterion_id, judgement.score)
  }
  return (deck: string, target: string) => {
    const values = sums.get(deck)?.get(target)
    return values && values.length > 0 ? mean(values) : null
  }
}

function backingFor(run: CustomJudgeRun, deck: string): boolean | null {
  const votes = run.runs.filter((entry) => entry.deck === deck && entry.would_back !== null).map((entry) => entry.would_back)
  if (votes.length === 0) return null
  return votes.filter(Boolean).length * 2 >= votes.length
}

function findMagnets(run: CustomJudgeRun): { score: number; share: number }[] {
  const counts = new Map<number, number>()
  let total = 0
  for (const deckRun of run.runs) {
    for (const judgement of deckRun.judgements) {
      if (judgement.score === null) continue
      const bucket = Math.round(judgement.score * 2) / 2
      counts.set(bucket, (counts.get(bucket) || 0) + 1)
      total += 1
    }
  }
  if (total < 10) return []
  const magnets: { score: number; share: number }[] = []
  for (const [score, count] of counts) {
    const neighbours = [score - 0.5, score + 0.5].map((value) => counts.get(value) || 0)
    const share = count / total
    if (share >= 0.25 && count >= 3 * Math.max(1, mean(neighbours))) magnets.push({ score, share: round(share)! })
  }
  return magnets.sort((a, b) => b.share - a.share)
}

export function calibrateCustomJudge(input: {
  spec: CustomJudgeSpec
  run: CustomJudgeRun
  golden: GoldenSet
  thresholds?: Partial<CalibrationThresholds>
}): CalibrationReport {
  const { spec, run, golden } = input
  const thresholds = { ...DEFAULT_THRESHOLDS, ...input.thresholds }
  const toTen = rescaler(golden.scale)
  const judged = judgeMeans(run)
  const judgedDecks = new Set(run.runs.map((entry) => entry.deck))

  const targets = ['overall', ...spec.criteria.map((criterion) => criterion.id)]
  const agreement: AgreementRow[] = targets.map((target) => {
    const judgeValues: number[] = []
    const humanValues: number[] = []
    for (const deck of golden.decks) {
      const human = target === 'overall' ? deck.overall : deck.scores?.[target]
      const judge = judged(deck.deck, target)
      if (typeof human !== 'number' || judge === null) continue
      judgeValues.push(judge)
      humanValues.push(toTen(human))
    }
    const n = judgeValues.length
    const gaps = judgeValues.map((value, index) => value - humanValues[index])
    return {
      target,
      n,
      spearman: round(n >= 3 ? spearman(judgeValues, humanValues) : null),
      mean_abs_gap: round(n ? mean(gaps.map(Math.abs)) : null),
      bias: round(n ? mean(gaps) : null),
    }
  })

  const backingRows = golden.decks
    .filter((deck) => typeof deck.would_back === 'boolean')
    .map((deck) => ({ human: deck.would_back, judge: backingFor(run, deck.deck) }))
    .filter((row) => row.judge !== null)
  const backing = backingRows.length ? { n: backingRows.length, agree: backingRows.filter((row) => row.human === row.judge).length } : null

  let pairs: CalibrationReport['pairs'] = null
  if (golden.pairs?.length) {
    let n = 0
    let agree = 0
    let ties = 0
    const misses: GoldenPair[] = []
    for (const pair of golden.pairs) {
      const a = judged(pair.a, 'overall')
      const b = judged(pair.b, 'overall')
      if (a === null || b === null) continue
      n += 1
      if (a === b) { ties += 1; misses.push(pair); continue }
      const pick = a > b ? pair.a : pair.b
      if (pick === pair.winner) agree += 1
      else misses.push(pair)
    }
    pairs = n ? { n, agree, ties, misses } : null
  }

  const repeatConsistency: RepeatRow[] = targets.map((target) => {
    const changes: number[] = []
    const sameLevel: number[] = []
    for (const deck of judgedDecks) {
      const deckRuns = run.runs.filter((entry) => entry.deck === deck)
      if (deckRuns.length < 2) continue
      if (target === 'overall') {
        const values = deckRuns.map((entry) => entry.overall).filter((value): value is number => value !== null)
        if (values.length >= 2) changes.push(Math.max(...values) - Math.min(...values))
        continue
      }
      const cells = deckRuns.flatMap((entry) => entry.judgements.filter((judgement) => judgement.criterion_id === target && judgement.score !== null))
      if (cells.length < 2) continue
      const scores = cells.map((cell) => cell.score as number)
      changes.push(Math.max(...scores) - Math.min(...scores))
      sameLevel.push(new Set(cells.map((cell) => cell.level)).size === 1 ? 1 : 0)
    }
    return {
      target,
      decks: changes.length,
      mean_abs_change: round(changes.length ? mean(changes) : null),
      same_level_rate: target === 'overall' ? null : round(sameLevel.length ? mean(sameLevel) : null),
    }
  })

  const unjudgeable = run.runs.flatMap((entry) => entry.judgements
    .filter((judgement) => !judgement.judgeable)
    .map((judgement) => ({ deck: entry.deck, criterion_id: judgement.criterion_id, reason: judgement.reason })))
  const failedCells = run.runs.reduce((sum, entry) => sum + entry.errors.length, 0)

  const criterionRows = agreement.filter((row) => row.target !== 'overall' && row.spearman !== null)
  const weakest = criterionRows.length ? [...criterionRows].sort((a, b) => (a.spearman as number) - (b.spearman as number))[0].target : null

  const reasons: string[] = []
  const overallRow = agreement[0]
  if (overallRow.spearman === null) reasons.push('Rate at least 3 judged decks overall to measure ranking agreement')
  else if (overallRow.spearman < thresholds.min_overall_spearman) {
    reasons.push(`Ranks decks differently from ${golden.rater} (Spearman ${overallRow.spearman}, needs ${thresholds.min_overall_spearman})`)
  }
  const overallRepeat = repeatConsistency[0]
  if (overallRepeat.mean_abs_change === null) reasons.push('Run with --repeats 2 or more to measure consistency')
  else if (overallRepeat.mean_abs_change > thresholds.max_repeat_change) {
    reasons.push(`Same deck moves ${overallRepeat.mean_abs_change} points between reads (needs ${thresholds.max_repeat_change} or less)`)
  }
  if (pairs && pairs.agree / pairs.n < thresholds.min_pair_agreement) {
    reasons.push(`Agrees with ${pairs.agree} of ${pairs.n} head-to-head picks (needs ${Math.round(thresholds.min_pair_agreement * 100)}%)`)
  }
  if (findMagnets(run).length) reasons.push('Scores pile up on one number; spread the anchor scores')
  if (failedCells > 0) reasons.push(`${failedCells} judge call(s) failed; rerun before trusting the numbers`)

  return {
    spec_id: spec.id,
    rater: golden.rater,
    decks_rated: golden.decks.length,
    decks_judged: judgedDecks.size,
    agreement,
    backing,
    pairs,
    repeat_consistency: repeatConsistency,
    magnets: findMagnets(run),
    unjudgeable,
    failed_cells: failedCells,
    weakest_criterion: weakest,
    verdict: { ready: reasons.length === 0, reasons },
  }
}

export function formatCalibrationReport(report: CalibrationReport): string {
  const fmt = (value: number | null) => value === null ? '—' : String(value)
  const lines = [
    `Judge ${report.spec_id} vs ${report.rater}: ${report.decks_judged} decks judged, ${report.decks_rated} rated`,
    '',
    'Agreement (judge vs owner, 1-10 scale)',
    'target                 n  spearman  abs gap  bias',
    ...report.agreement.map((row) => `${row.target.padEnd(20)} ${String(row.n).padStart(3)}  ${fmt(row.spearman).padStart(8)}  ${fmt(row.mean_abs_gap).padStart(7)}  ${fmt(row.bias).padStart(5)}`),
    '',
    'Repeat consistency (same deck, same judge)',
    ...report.repeat_consistency.map((row) => `${row.target.padEnd(20)} change ${fmt(row.mean_abs_change)}  same level ${fmt(row.same_level_rate)}`),
  ]
  if (report.backing) lines.push('', `Backing calls match: ${report.backing.agree} of ${report.backing.n}`)
  if (report.pairs) lines.push(`Head-to-head picks match: ${report.pairs.agree} of ${report.pairs.n}${report.pairs.ties ? ` (${report.pairs.ties} ties)` : ''}`)
  if (report.magnets.length) lines.push(`Score magnets: ${report.magnets.map((magnet) => `${magnet.score} (${Math.round(magnet.share * 100)}%)`).join(', ')}`)
  if (report.unjudgeable.length) lines.push(`Flagged as not judgeable: ${report.unjudgeable.map((entry) => `${entry.deck}/${entry.criterion_id}`).join(', ')}`)
  if (report.weakest_criterion) lines.push(`Weakest criterion: ${report.weakest_criterion}. Change that rubric first, one line at a time.`)
  lines.push('', report.verdict.ready ? 'Verdict: ready to try on new decks.' : `Verdict: not ready.\n${report.verdict.reasons.map((reason) => `- ${reason}`).join('\n')}`)
  return lines.join('\n')
}
