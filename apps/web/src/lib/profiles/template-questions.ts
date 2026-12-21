import type { QuestionBank } from '@/lib/evaluation-agent/question-panel/bank'

// What the template editor shows of a template's written questions: the
// shared questions under each scoring part, and for each judge how much every
// shared question matters plus the judge's own questions. Read-only.

export type TemplateQuestion = { id: string; part: string; label: string; question: string; levels: string[] }
export type QuestionImportance = 'critical' | 'important' | 'minor' | 'ignore'
export type TemplateQuestionJudge = {
  id: string
  name: string
  lens: string
  importance: Record<string, QuestionImportance>
  own: TemplateQuestion[]
}
export type TemplateQuestions = {
  parts: Array<{ id: string; name: string }>
  shared: TemplateQuestion[]
  judges: TemplateQuestionJudge[]
}
export type TemplateQuestionsRead =
  | { state: 'ready'; questions: TemplateQuestions }
  | { state: 'not-written' }

const importanceOf = (weight: number | undefined): QuestionImportance =>
  !weight ? 'ignore' : weight >= 9 ? 'critical' : weight >= 3 ? 'important' : 'minor'

export function templateQuestionsFromBank(bank: QuestionBank): TemplateQuestions {
  const byId = new Map(bank.questions.map(question => [question.id, question]))
  const plain = (id: string): TemplateQuestion | null => {
    const question = byId.get(id)
    return question ? { id: question.id, part: question.part, label: question.label, question: question.question, levels: [...question.levels] } : null
  }
  const present = (question: TemplateQuestion | null): question is TemplateQuestion => question !== null
  return {
    parts: bank.parts.map(part => ({ id: part.id, name: part.name })),
    shared: bank.sharedQuestionIds.map(plain).filter(present),
    judges: bank.judges.map(judge => ({
      id: judge.judgeId,
      name: judge.key,
      lens: judge.lens,
      importance: Object.fromEntries(bank.sharedQuestionIds.map(id => [id, importanceOf(judge.sharedWeights[id])])),
      own: judge.ownQuestionIds.map(plain).filter(present),
    })),
  }
}
