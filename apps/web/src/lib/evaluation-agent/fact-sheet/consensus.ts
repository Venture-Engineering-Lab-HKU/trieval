import { FACT_QUESTIONS, FACT_SECTIONS, FACT_SHEET_VERSION } from './questions'
import { neutralWeights, weightedScore } from './scoring'
import type {
  FactAgreement,
  FactReaderId,
  FactReaderVote,
  FactResult,
  FactRunAnswer,
  FactSectionRun,
  FactSheet,
  JevReading,
} from './types'

// Turns many readings into one fact sheet.
// 1. Each run's answer is already quote-checked (a missing quote drops it one step).
// 2. Per reader: the lower median of its runs, so one odd run cannot lift a fact.
// 3. Across readers: the same answer is "agreed"; different answers mark the
//    fact "disputed". Jev, when it ran, picks the reader answer nearest its own
//    probability-weighted option; without Jev the lower answer is kept. Jev
//    never adds an answer of its own, so every kept answer is one a reader
//    gave after the quote check.

/** Middle value; with an even count, the lower of the two middle values. */
export function lowerMedian(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.floor((sorted.length - 1) / 2)]
}

function answersFor(runs: FactSectionRun[], reader: FactReaderId, questionId: string): FactRunAnswer[] {
  return runs
    .filter((run) => run.ok && run.reader === reader)
    .sort((left, right) => left.run - right.run)
    .flatMap((run) => {
      const answer = run.answers[questionId]
      return answer && answer.final !== null && answer.option !== null ? [answer] : []
    })
}

/** The reader answer nearest Jev's expected option; a tie goes to the lower answer. */
export function nearestToJev(readerValues: number[], expected: number): number {
  return [...readerValues].sort((left, right) => Math.abs(left - expected) - Math.abs(right - expected) || left - right)[0]
}

function agreementFor(values: number[]): FactAgreement {
  if (values.length === 0) return 'missing'
  if (values.length === 1) return 'single'
  return values.every((value) => value === values[0]) ? 'agreed' : 'disputed'
}

export function buildFactSheet(
  runs: FactSectionRun[],
  readers: FactReaderId[],
  runsPerReader: number,
  jev: JevReading | null = null,
): FactSheet {
  const facts: FactResult[] = FACT_QUESTIONS.map((question) => {
    const answersByReader = readers.map((reader) => ({ reader, answers: answersFor(runs, reader, question.id) }))
    const votes: FactReaderVote[] = answersByReader.map(({ reader, answers }) => {
      const finals = answers.map((answer) => answer.final as number)
      return { reader, runs: finals, value: lowerMedian(finals) }
    })
    const readerValues = votes.flatMap((vote) => vote.value === null ? [] : [vote.value])
    const agreement = agreementFor(readerValues)
    const jevAnswer = jev?.ok ? jev.answers[question.id] ?? null : null
    const settledBy = agreement === 'disputed' ? (jevAnswer ? 'jev' : 'lower') : null
    const value = !readerValues.length
      ? null
      : settledBy === 'jev' && jevAnswer ? nearestToJev(readerValues, jevAnswer.expected) : Math.min(...readerValues)

    const allAnswers = answersByReader.flatMap(({ answers }) => answers)
    const surelyAbsent = allAnswers.length >= 2 && allAnswers.every((answer) => answer.option === 0)
    const quoted = allAnswers.filter((answer) => (answer.option ?? 0) > 0)
    const supporting = value !== null && value > 0
      ? allAnswers.find((answer) => answer.final === value && answer.quoteFound && answer.quote)
      : undefined

    return {
      id: question.id,
      section: question.section,
      label: question.label,
      optionCount: question.options.length,
      value,
      answer: value === null ? null : question.options[value],
      fraction: value === null ? null : value / (question.options.length - 1),
      agreement,
      settledBy,
      jev: jevAnswer,
      surelyAbsent,
      quote: supporting?.quote || null,
      votes,
      quotesChecked: quoted.length,
      quotesMissed: quoted.filter((answer) => !answer.quoteFound).length,
    }
  })

  const weights = neutralWeights()
  const sections = FACT_SECTIONS.map((section) => ({
    id: section.id,
    name: section.name,
    score: weightedScore(facts.filter((fact) => fact.section === section.id), weights).score,
  }))
  const count = (agreement: FactAgreement) => facts.filter((fact) => fact.agreement === agreement).length
  // Jev's own score: the same neutral weights over its probability-weighted options.
  const jevFacts = jev?.ok
    ? facts.map((fact) => ({ ...fact, fraction: fact.jev ? fact.jev.expected / (fact.optionCount - 1) : null }))
    : null

  return {
    version: FACT_SHEET_VERSION,
    readers,
    runsPerReader,
    facts,
    sections,
    score: weightedScore(facts, weights).score,
    jevScore: jevFacts ? weightedScore(jevFacts, weights).score : null,
    stats: {
      facts: facts.length,
      agreed: count('agreed'),
      disputed: count('disputed'),
      single: count('single'),
      missing: count('missing'),
      settledByJev: facts.filter((fact) => fact.settledBy === 'jev').length,
      surelyAbsent: facts.filter((fact) => fact.surelyAbsent).length,
      quotesChecked: facts.reduce((total, fact) => total + fact.quotesChecked, 0),
      quotesMissed: facts.reduce((total, fact) => total + fact.quotesMissed, 0),
      calls: runs.length,
      failedCalls: runs.filter((run) => !run.ok).length,
    },
  }
}
