// Scores one PDF with the production 'jev-questions' method, end to end, with
// the real providers and no database: Jev reads the text and slide images,
// code scores the 10 default judges, DeepSeek writes the words.
// Costs about $0.005 per deck (Jev about $0.002, DeepSeek about $0.002).
//
//   pnpm run smoke:jev-question-panel [path/to/deck.pdf]
//
// Needs JEV_API_KEY and DEEPSEEK_API_KEY (from .env.local or the shell).
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '../src/lib/profiles/default-pitch-judges.ts'
import { questionPanelMaterial } from '../src/lib/evaluation-agent/question-panel/job.ts'
import { runQuestionPanel } from '../src/lib/evaluation-agent/question-panel/run.ts'
import { PANEL_JUDGES } from '../src/lib/evaluation-agent/question-panel/questions.ts'

const JEV_PRICE_PER_INPUT_TOKEN = 0.042 / 1e6
// DeepSeek's peak price; off-peak is half.
const DEEPSEEK_PRICE = { input: 0.3 / 1e6, output: 1.2 / 1e6 }

const filePath = resolve(process.cwd(), process.argv[2] || 'public/examples/blossomtech.pdf')
const started = Date.now()
const material = await questionPanelMaterial({ mimeType: 'application/pdf', bytes: new Uint8Array(await readFile(filePath)) })
const prepared = Date.now()
const judges = DEFAULT_PITCH_DECK_JUDGE_IDS.map((judgeId) => {
  const panelJudge = PANEL_JUDGES.find((judge) => judge.judgeId === judgeId)
  return { judge_id: judgeId, name: panelJudge.key, current_workload: 0, traits: { strictness: 3, risk_tolerance: 3, industry_focus: [] } }
})
const result = await runQuestionPanel({ judges, material, evaluationDepth: 'fast' })
const reader = result.ledger.reader
const writer = result.ledger.writer
const jevCost = (reader.usage?.inputTokens ?? 0) * JEV_PRICE_PER_INPUT_TOKEN
const writerCost = writer.usage ? writer.usage.inputTokens * DEEPSEEK_PRICE.input + writer.usage.outputTokens * DEEPSEEK_PRICE.output : 0

console.log(`Deck: ${filePath}`)
console.log(`Read: ${reader.text_characters} characters of text, ${reader.slide_images} slide images (${((prepared - started) / 1000).toFixed(1)} s)`)
console.log(`Jev: ${reader.served_model}, ${reader.questions} questions, ${reader.refused.length} unanswered, ${reader.usage?.inputTokens ?? '?'} input tokens, $${jevCost.toFixed(4)}`)
console.log(`DeepSeek: ${writer.error ? `failed (${writer.error})` : writer.skipped ? `skipped (${writer.skipped})` : `${writer.comments_written} comments, ${writer.recommendations_written} recommendations, $${writerCost.toFixed(4)} at peak price`}`)
console.log(`Panel score: ${result.summary.average_score}/10  (${((Date.now() - started) / 1000).toFixed(1)} s in all)`)
for (const evaluation of result.reviewerEvaluations) {
  const parts = evaluation.rubric_evaluations.map((rubric) => `${rubric.rubric_name} ${rubric.overall_score?.toFixed(1)}`).join(', ')
  console.log(`\n${evaluation.judge.name}: ${evaluation.overall_score.toFixed(1)}/10 (${parts})${evaluation.pass_fail ? ', would back it' : ''}`)
  console.log(`  "${evaluation.comments}"`)
}
console.log('\nRecommendations:')
for (const [index, text] of result.summary.recommendations.entries()) console.log(`  ${index + 1}. ${text}`)
for (const note of reader.notes) console.log(`Note: ${note}`)
