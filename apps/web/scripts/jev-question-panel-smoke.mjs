// Scores one PDF or PowerPoint (.pptx) deck with the production 'jev-questions' method, end to end, with
// the real providers and no database: Jev reads the text and slide images,
// code scores the 10 default judges, DeepSeek writes the words.
// Costs about $0.01 per deck (Jev about $0.002, DeepSeek about $0.008 at peak price).
//
//   pnpm run smoke:jev-question-panel [path/to/deck.pdf or deck.pptx]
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
console.log(`DeepSeek: ${writer.error ? `failed (${writer.error})` : writer.skipped ? `skipped (${writer.skipped})` : `${writer.requests} requests, ${writer.points_written} points (${writer.quotes_found} with a quote found in the deck), ${writer.comments_written} comments, $${writerCost.toFixed(4)} at peak price`}`)
const deck = result.ledger.report.deck
const point = (item) => `${item.title}: ${item.detail}${item.slide ? ` [slide ${item.slide}]` : ''}${item.quote ? ` "${item.quote}"` : ''}`
console.log(`\nPanel score: ${result.summary.average_score}/10, ${deck.verdict}, ${deck.backers} of ${deck.judges} judges would back it  (${((Date.now() - started) / 1000).toFixed(1)} s in all)`)
if (deck.headline) console.log(deck.headline)
console.log('\nStrengths:')
for (const item of deck.strengths) console.log(`  + ${point(item)}`)
console.log('Concerns:')
for (const item of deck.concerns) console.log(`  - ${point(item)}\n    Fix: ${item.fix}`)
console.log('More fixes:')
for (const item of deck.moreFixes) console.log(`  * ${item.title}: ${item.fix}`)
for (const evaluation of result.reviewerEvaluations) {
  const parts = evaluation.rubric_evaluations.map((rubric) => `${rubric.rubric_name} ${rubric.overall_score?.toFixed(1)}`).join(', ')
  const own = result.ledger.report.judges[evaluation.raw_response.judge_key]
  console.log(`\n${evaluation.judge.name} (${evaluation.raw_response.lens}): ${evaluation.overall_score.toFixed(1)}/10 (${parts})${evaluation.pass_fail ? ', would back it' : ''}`)
  console.log(`  "${own.comment}"`)
  for (const item of own.strengths) console.log(`  + ${point(item)}`)
  for (const item of own.concerns) console.log(`  - ${point(item)}\n    Fix: ${item.fix}`)
}
for (const note of reader.notes) console.log(`Note: ${note}`)
