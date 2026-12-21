import { PANEL_JUDGES, PANEL_PARTS, PANEL_QUESTIONS, QUESTION_PANEL_BANK_VERSION, type PanelJudge, type PanelQuestion } from './questions'

// A question bank is everything the Jev question panel needs to score: the
// rubric parts, the questions under them, and the judges (each judge's weights
// for the shared questions and the judge's own questions).
//
// The default bank is the tested one (questions.ts). A template's bank is
// written once from its criteria and judges (template-bank.ts) and saved with
// each job, so a finished report can always be read and re-scored.

export type BankPart = {
  id: string
  name: string
  description?: string
  /**
   * The part's share of every judge's overall score (0 to 1, the parts add up
   * to 1), from the template's criterion weights. Absent in the default bank,
   * where each judge's own question weights set the share.
   */
  weight?: number
}

export type QuestionBank = {
  /** Saved on each job and report. */
  version: string
  /** What is judged, in a few words, for the writer ("pitch deck"). */
  subject: string
  parts: readonly BankPart[]
  questions: readonly PanelQuestion[]
  judges: readonly PanelJudge[]
  /** The questions every judge answers, in bank order. */
  sharedQuestionIds: readonly string[]
}

const ALL_DEFAULT_OWN = new Set(PANEL_JUDGES.flatMap((judge) => judge.ownQuestionIds))

export const DEFAULT_QUESTION_BANK: QuestionBank = {
  version: QUESTION_PANEL_BANK_VERSION,
  subject: 'pitch deck',
  parts: PANEL_PARTS,
  questions: PANEL_QUESTIONS,
  judges: PANEL_JUDGES,
  sharedQuestionIds: PANEL_QUESTIONS.filter((question) => !ALL_DEFAULT_OWN.has(question.id)).map((question) => question.id),
}

const INDEX = new WeakMap<QuestionBank, Map<string, PanelQuestion>>()

/** A question of the bank; throws for an id the bank does not hold. */
export function bankQuestion(bank: QuestionBank, id: string): PanelQuestion {
  let index = INDEX.get(bank)
  if (!index) {
    index = new Map(bank.questions.map((question) => [question.id, question]))
    INDEX.set(bank, index)
  }
  const question = index.get(id)
  if (!question) throw new Error(`Unknown panel question: ${id}`)
  return question
}

export function bankPartName(bank: QuestionBank, partId: string): string {
  return bank.parts.find((part) => part.id === partId)?.name ?? partId
}

/** True when the parts carry template weights rather than each judge's own. */
export function hasPartWeights(bank: QuestionBank): boolean {
  return bank.parts.length > 0 && bank.parts.every((part) => typeof part.weight === 'number' && part.weight >= 0)
}

/** The bank's judges for these judge ids, in the order given. */
export function bankJudgesFor(bank: QuestionBank, judgeIds: readonly string[]): PanelJudge[] {
  return judgeIds.map((judgeId) => {
    const judge = bank.judges.find((candidate) => candidate.judgeId === judgeId)
    if (!judge) throw new Error(`Judge ${judgeId} has no questions in the Jev question panel`)
    return judge
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * A bank read back from a job snapshot, checked so a damaged snapshot fails
 * loudly instead of scoring wrongly. Null when the value is not a bank.
 */
export function readQuestionBank(value: unknown): QuestionBank | null {
  if (!isRecord(value)) return null
  const { version, subject, parts, questions, judges, sharedQuestionIds } = value
  if (typeof version !== 'string' || !Array.isArray(parts) || !Array.isArray(questions) || !Array.isArray(judges) || !Array.isArray(sharedQuestionIds)) return null
  const partIds = new Set<string>()
  for (const part of parts) {
    if (!isRecord(part) || typeof part.id !== 'string' || typeof part.name !== 'string') return null
    partIds.add(part.id)
  }
  const questionIds = new Set<string>()
  for (const question of questions) {
    if (!isRecord(question) || typeof question.id !== 'string' || typeof question.part !== 'string' || !partIds.has(question.part)) return null
    if (typeof question.question !== 'string' || typeof question.label !== 'string') return null
    if (!Array.isArray(question.levels) || question.levels.length < 2 || !question.levels.every((level) => typeof level === 'string')) return null
    questionIds.add(question.id)
  }
  if (!sharedQuestionIds.every((id) => typeof id === 'string' && questionIds.has(id))) return null
  for (const judge of judges) {
    if (!isRecord(judge) || typeof judge.judgeId !== 'string' || typeof judge.key !== 'string') return null
    if (!Array.isArray(judge.ownQuestionIds) || !judge.ownQuestionIds.every((id) => typeof id === 'string' && questionIds.has(id))) return null
    if (!isRecord(judge.sharedWeights) || !Object.entries(judge.sharedWeights).every(([id, weight]) => questionIds.has(id) && typeof weight === 'number')) return null
  }
  return {
    version,
    subject: typeof subject === 'string' && subject.trim() ? subject : 'submission',
    parts: parts as BankPart[],
    questions: questions as PanelQuestion[],
    judges: judges as PanelJudge[],
    sharedQuestionIds: sharedQuestionIds as string[],
  }
}
