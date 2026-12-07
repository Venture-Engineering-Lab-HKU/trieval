import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import React from 'react'
import { PDFParse } from 'pdf-parse'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Offline: real PDF bytes are rendered and read back. This is not a browser
// download, visual acceptance or a check of any deployed environment.
const fontBase = path.resolve(import.meta.dirname, '../public/fonts/report')
const { buildReportPdfModel, reportPdfFileName } = loadWebSource('lib/evaluation/reports/report-pdf-model.ts')
const { renderEvaluationReportPdf } = loadWebSource('components/evaluation/evaluation-report-pdf.tsx')

const ownedRubric = (patch = {}) => ({
  rubric_id: 'investor_readiness', rubric_name: 'Investor Readiness', score: 6.4, recommendation: 'borderline',
  judge_specific_take: 'Maya weighs market scale most.', strengths: ['Named pilot partner'], concerns: ['No source for the market size'],
  recommendations: ['Provide stronger evidence for Market scale: No source for the market size'],
  criterion_scores: { market_scale: 4, business_model: null }, criterion_reasoning: { market_scale: 'No source for the market size' },
  slide_references: [{ slide_number: 'page-3' }], error: 'INTERNAL-ERROR', ...patch,
})
const owned = (id, name, rubric = {}) => ({
  evaluation_id: id, judge_name: `${name} (Seed investor)`, judge_personality: 'INTERNAL-PERSONALITY', reviewer_model: 'INTERNAL-MODEL',
  overall_score: 9.7, pass_fail: true, recommend_vote: 'Y', created_at: '2026-12-05T04:00:00Z',
  comments: 'INTERNAL-COMPATIBILITY-COMMENT', raw_response: { pipeline: 'judge_owned_shared_evidence' }, visual_evidence: [ownedRubric(rubric)],
})
const legacy = (patch = {}) => ({
  evaluation_id: 'l1', judge_name: 'Grace Lee', judge_title: 'Professor', assignment_type: 'human', overall_score: 72.5, pass_fail: false,
  created_at: '2026-11-01T04:00:00Z', comments: 'Clear pitch → strong demo', feedback_pros: 'Credible U.S. pilot. Good team.',
  feedback_cons: 'Margins unproven', feedback_recommendations: 'Show unit economics', criterion_scores: { team_fit: 80 }, ...patch,
})
const input = (reports, patch = {}) => ({ title: 'GreenLoop', versionName: 'Final deck', teamName: 'ENTR 3010', reports, ...patch })
async function pdfText(value) {
  const blob = await renderEvaluationReportPdf(buildReportPdfModel(value), fontBase)
  assert.equal(blob.type, 'application/pdf')
  const parser = new PDFParse({ data: new Uint8Array(await blob.arrayBuffer()) })
  const result = await parser.getText()
  await parser.destroy()
  return { text: result.text.replace(/\s+/g, ' '), pages: result.total }
}

test('shared judge-owned findings are grouped once with every judge opinion retained', () => {
  const model = buildReportPdfModel(input([owned('a', 'Maya'), owned('b', 'Daniel', { score: 3.1, judge_specific_take: 'Daniel weighs the ask most.' })]))
  assert.equal(model.categories.length, 1)
  const [category] = model.categories
  assert.equal(category.groups.length, 1)
  assert.deepEqual(category.groups[0].judges, ['Maya', 'Daniel'])
  assert.deepEqual(category.groups[0].findings.actions, ['Provide stronger evidence for Market scale'])
  assert.deepEqual(category.opinions.map(item => [item.judge, item.score, item.take]), [['Maya', '6.4', 'Maya weighs market scale most.'], ['Daniel', '3.1', 'Daniel weighs the ask most.']])
  assert.deepEqual(model.matrix.rows, [{ judge: 'Maya', scores: ['6.4'] }, { judge: 'Daniel', scores: ['3.1'] }])
  assert.equal(model.improvements.length, 1)
})
test('different judge-owned findings stay attributed instead of being merged', () => {
  const model = buildReportPdfModel(input([owned('a', 'Maya'), owned('b', 'Daniel', { concerns: ['Another run'] })]))
  assert.deepEqual(model.categories[0].groups.map(group => group.judges), [['Maya'], ['Daniel']])
})
test('judge-owned PDF withholds aggregates and internal fields, and numbers its pages', async () => {
  const { text } = await pdfText(input([owned('a', 'Maya')]))
  for (const expected of ['GreenLoop', 'Final deck', 'ENTR 3010', '5 December 2026', 'Named pilot partner', 'No source for the market size', 'Page 3', 'Page 1 of']) assert.ok(text.includes(expected), expected)
  assert.doesNotMatch(text, /INTERNAL|9\.7|Recommended|undefined|null|NaN/)
})
test('unavailable scores stay unavailable rather than becoming zero', () => {
  const model = buildReportPdfModel(input([owned('a', 'Maya', { score: null })]))
  assert.equal(model.matrix.rows[0].scores[0], '-')
  assert.deepEqual(model.categories[0].groups[0].findings.criteria.map(item => item.score), ['4.0', '-'])
})
test('human and older reports keep their own score, decision and full feedback without an invented scale', async () => {
  const { text } = await pdfText(input([legacy()]))
  for (const expected of ['Grace Lee', 'Professor', '72.5', 'Not recommended', 'Clear pitch → strong demo', 'Credible U.S. pilot. Good team.', 'Margins unproven', 'Show unit economics', 'Team fit', '80.0']) assert.ok(text.includes(expected), expected)
  assert.doesNotMatch(text, /\/10|Out of 10|without a rubric narrative/)
})
test('Traditional and Simplified Chinese survive in the PDF', async () => {
  const { text } = await pdfText(input([legacy({ comments: '創辦人張偉展示了試點數據，嘅喺咗啲。张伟团队' })], { title: '綠循環' }))
  for (const expected of ['綠循環', '創辦人張偉展示了試點數據', '嘅喺咗啲', '张伟团队']) assert.ok(text.replace(/ /g, '').includes(expected), expected)
})
test('feedback longer than a page continues instead of being cut off', async () => {
  const long = Array.from({ length: 1500 }, (_, index) => `word${index}`).join(' ')
  const rubric = { rubric_id: 'proof', rubric_name: 'Proof', score: 5, concerns: [`${long} concernend`], criterion_scores: { sources: 5 }, criterion_reasoning: { sources: `${long} reasonend` } }
  const { text, pages } = await pdfText(input([legacy({ comments: `${long} commentend`, visual_evidence: [rubric] })]))
  for (const expected of ['commentend', 'concernend', 'reasonend']) assert.ok(text.includes(expected), expected)
  assert.ok(pages > 3)
  const shared = { criterion_reasoning: { market_scale: `${long} reasonend` }, judge_specific_take: `${long} takeend`, recommendations: [`${long} actionend`] }
  const judgeOwned = await pdfText(input([owned('a', 'Maya', shared)]))
  for (const expected of ['reasonend', 'takeend', 'actionend']) assert.ok(judgeOwned.text.includes(expected), expected)
})
test('a ten-judge report keeps every finding and opinion across all page breaks', async () => {
  const filler = 'The claim is stated but its source, sample size and period are not given. '
  const ids = ['investor_readiness', 'evidence_traction', 'narrative_emotion', 'risk_execution', 'visual_deck_quality']
  const marks = []
  const mark = (name, repeat) => { const id = `mark${marks.length}${name}`; marks.push(id); return `${filler.repeat(repeat)}${id}` }
  const shared = ids.map((id, index) => ownedRubric({
    rubric_id: id, rubric_name: `Category ${index}`, visual_grounding: mark('ground', index), strengths: [mark('strength', 2)], concerns: [mark('concern', 1), mark('concern', 3)],
    recommendations: [mark('action', 1)], criterion_scores: { a: 2, b: 4, c: 6 }, criterion_reasoning: { a: mark('reason', 2), b: mark('reason', 1), c: mark('reason', 4) },
  }))
  const reports = Array.from({ length: 10 }, (_, judge) => ({
    ...owned(`j${judge}`, `Judge${judge}`), visual_evidence: shared.map(rubric => ({ ...rubric, judge_specific_take: mark('take', 1 + judge % 3) })),
  }))
  const { text, pages } = await pdfText(input(reports))
  assert.deepEqual(marks.filter(id => !text.includes(id)), [])
  for (let page = 1; page <= pages; page += 1) assert.ok(text.includes(`Page ${page} of ${pages}`))
})
test('file names keep names in any script and drop path characters', () => {
  const date = new Date('2026-12-07T00:00:00Z')
  assert.equal(reportPdfFileName('綠循環 / "Loop"', 'V1: final', date), 'evaluation-綠循環_Loop-V1_final-2026-12-07.pdf')
  assert.equal(reportPdfFileName('../..', ' ', date), 'evaluation-submission-version-2026-12-07.pdf')
})

function dialog(download) {
  const events = []
  const state = []
  let cursor = 0
  const { ExportResultsDialog } = loadWebSource('components/submissions/export-results-dialog.tsx', {
    react: { ...React,
      useState: initial => { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value }] },
      useRef: initial => { const i = cursor++; if (!(i in state)) state[i] = { current: initial }; return state[i] } },
    sonner: { toast: { error: message => events.push(['error', message]) } },
    '@/lib/evaluation/reports/report-pdf-download': { downloadReportPdf: download },
  })
  const report = input([legacy()])
  const render = () => { cursor = 0; return ExportResultsDialog({ report, onExportCsv: () => events.push('csv'), onClose: () => events.push('close') }) }
  const buttons = value => !React.isValidElement(value) ? Array.isArray(value) ? value.flatMap(buttons) : [] : [...(value.props.onClick ? [value] : []), ...buttons(value.props.children)]
  return { events, report, render, buttons: () => buttons(render()) }
}
test('export dialog keeps the CSV command and closes afterwards', () => {
  const view = dialog(async () => {})
  view.buttons()[2].props.onClick()
  assert.deepEqual(view.events, ['csv', 'close'])
})
test('export dialog creates one PDF per request and stays open while working', async () => {
  let finish
  const calls = []
  const view = dialog(value => { calls.push(value); return new Promise(resolve => { finish = resolve }) })
  const pdf = view.buttons()[1]
  pdf.props.onClick(); pdf.props.onClick()
  assert.deepEqual(calls, [view.report])
  assert.equal(view.render().props.dismissible, false)
  assert.ok(view.buttons().every(button => button.props.disabled))
  finish(); await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(view.events, ['close'])
})
test('a failed PDF reports the problem, stays open and can be retried', async t => {
  t.mock.method(console, 'error', () => {})
  const view = dialog(async () => { throw new Error('font unavailable') })
  view.buttons()[1].props.onClick(); await new Promise(resolve => setImmediate(resolve))
  assert.equal(view.events.length, 1)
  assert.match(view.events[0][1], /Could not create the PDF/)
  assert.ok(view.buttons().every(button => !button.props.disabled))
})
