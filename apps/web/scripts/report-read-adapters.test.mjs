import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

const evidence = loadWebSource('lib/evaluation/reports/evidence.ts')
const submission = loadWebSource('lib/evaluation/reports/submission-read.ts')
const admin = loadWebSource('lib/evaluation/reports/admin-read.ts')
const summary = loadWebSource('lib/evaluation/reports/summary-read.ts')
const view = loadWebSource('lib/evaluation/reports/results-view.ts')
const submissionView = loadWebSource('lib/evaluation/reports/submission-view.ts')
const { asOne } = loadWebSource('lib/evaluation/reports/relations.ts')
const stamp = '2026-01-01T10:00:00Z'
const metric = { id: 'proof', name: 'Proof', description: 'Traceable sources', weight: 100, order: 1, max_score: 10 }
const reviewer = (patch = {}) => ({ reviewer_evaluation_id: 'review-1', overall_score: 8, pass_fail: true, created_at: stamp, ...patch })
const agentReport = (patch = {}) => ({ report_id: 'panel-1', deck_id: 'deck-1', average_score: 8, decision: 'recommended', reviewer_count: 1, created_at: stamp,
  evaluation_jobs: { rubric_snapshot: { metrics: [metric] }, evaluation_depth: 'detailed', model_snapshot: { reviewer: 'fixture-model' } }, reviewer_evaluations: [reviewer()], ...patch })
const judgeOwnedJob = { rubric_snapshot: { metrics: [metric] }, evaluation_depth: 'detailed', model_snapshot: {
  reviewer: 'fixture-model', report_contract_version: 'judge-owned-pitch-report-v5', aggregation: 'none',
} }
const legacy = (patch = {}) => ({ evaluation_id: 'legacy-1', overall_score: 6, pass_fail: false, created_at: stamp, criterion_scores: { proof: 0 }, metrics_config: [metric],
  assignments: { assignment_id: 'assignment-1', deck_id: 'deck-1', status: 'completed', assignment_type: 'human', panel_name: 'Human panel' }, ...patch })
const result = (patch = {}) => ({ evaluation_id: 'review-1', overall_score: 8, pass_fail: true, created_at: stamp, ...patch })
const rubricRow = (patch = {}) => ({ rubric_id: 'proof', rubric_name: 'Proof', overall_score: 8, ...patch })
const deepFreeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value)) deepFreeze(child) } return value }

test('joined relation objects, arrays, empty arrays and null preserve first-row semantics', () => {
  const value = { id: 'first' }
  assert.equal(asOne(value), value)
  assert.equal(asOne([value, { id: 'ignored' }]), value)
  for (const absent of [[], null, undefined]) assert.equal(asOne(absent), null)
})

test('raw evidence retains distinct empty-array and raw-response policies', () => {
  for (const absent of [null, undefined, [], {}, { rows: null }]) {
    assert.equal(evidence.directVisualEvidenceFromRawResponse(absent, 'submission'), null)
    assert.equal(evidence.directVisualEvidenceFromRawResponse(absent, 'admin'), null)
  }
  assert.deepEqual(evidence.directVisualEvidenceFromRawResponse({ rows: [] }, 'submission'), [])
  assert.equal(evidence.directVisualEvidenceFromRawResponse({ rows: [] }, 'admin'), null)
  const raw = { rows: [{ rubric_id: 'proof', rubric_name: 'Proof', overall_score: 0, diagnostic: 'retained for admin' }] }
  const user = evidence.directVisualEvidenceFromRawResponse(raw, 'submission')[0]
  const administrator = evidence.directVisualEvidenceFromRawResponse(raw, 'admin')[0]
  assert.equal(user.score, 0)
  assert.ok(!Object.hasOwn(user, 'raw_response'))
  assert.equal(administrator.raw_response, raw.rows[0])
})

test('raw evidence filters field types without coercing scores, trimming retained text or dropping malformed rows', () => {
  const raw = deepFreeze({ rows: [{ strengths: ['  Proof  ', ' ', 3], concerns: ['Risk'], recommendations: [],
    overall_score: '9', scores: { zero: 0, absent: null, string: '3', invalid: NaN }, criterion_reasoning: { proof: 'Visible', bad: 8 },
    slide_references: [null, [], { slide_number: 'A', reason: 'Source' }, { slide_number: true, reason: 8 }] }, null] })
  const rows = evidence.directVisualEvidenceFromRawResponse(raw, 'submission')
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0].strengths, ['  Proof  '])
  assert.equal(rows[0].score, null)
  assert.deepEqual(rows[0].criterion_scores, { zero: 0, absent: null, invalid: NaN })
  assert.deepEqual(rows[0].criterion_reasoning, { proof: 'Visible' })
  assert.deepEqual(rows[0].slide_references, [{ slide_number: 'A', reason: 'Source' }, { slide_number: undefined, reason: undefined }])
  assert.equal(rows[1].rubric_id, 'rubric')
  assert.equal(rows[1].rubric_name, 'Rubric')
})

test('stored scalar zero/empty string override raw values while empty collections fall back', () => {
  const raw = { overall_score: 9, run_mode: 'full', recommendation: 'yes', strengths: ['Raw proof'], scores: { proof: 5 },
    criterion_reasoning: { proof: 'Raw explanation' }, slide_references: [{ slide_number: 2 }], repaired_json: true, error: 'Raw error', overall_visual_grounding: 'Raw ground' }
  const row = deepFreeze(rubricRow({ overall_score: 0, run_mode: '', recommendation: '', strengths: [], criterion_scores: {}, criterion_reasoning: {},
    slide_references: [], visual_grounding: '', repaired_json: false, error: '', raw_response: raw }))
  const mapped = evidence.visualEvidenceFromRubricRows([row], 'submission')[0]
  assert.equal(mapped.score, 0)
  assert.equal(mapped.run_mode, '')
  assert.equal(mapped.recommendation, '')
  assert.equal(mapped.visual_grounding, '')
  assert.equal(mapped.error, '')
  assert.equal(mapped.repaired_json, true)
  assert.deepEqual(mapped.strengths, ['Raw proof'])
  assert.deepEqual(mapped.criterion_scores, { proof: 5 })
  assert.deepEqual(mapped.criterion_reasoning, { proof: 'Raw explanation' })
  assert.deepEqual(mapped.slide_references, [{ slide_number: 2, reason: undefined }])
  assert.equal(mapped.raw_response, raw)
})

test('stored records and slide entries retain original precedence, including a blank slide object', () => {
  const row = rubricRow({ criterion_scores: { proof: 0 }, criterion_reasoning: { proof: '' }, strengths: ['Stored'],
    slide_references: [{}], raw_response: { strengths: ['Raw'], scores: { proof: 9 }, criterion_reasoning: { proof: 'Raw' }, slide_references: [{ slide_number: 10 }] } })
  const mapped = evidence.visualEvidenceFromRubricRows([row], 'admin')[0]
  assert.deepEqual(mapped.criterion_scores, { proof: 0 })
  assert.deepEqual(mapped.criterion_reasoning, { proof: '' })
  assert.deepEqual(mapped.strengths, ['Stored'])
  assert.deepEqual(mapped.slide_references, [{ slide_number: undefined, reason: undefined }])
})

test('submission stored evidence sorts alphabetically; admin retains storage order; neither mutates input', () => {
  const rows = deepFreeze([rubricRow({ rubric_name: 'Zed' }), rubricRow({ rubric_id: 'a', rubric_name: 'Alpha' })])
  assert.deepEqual(evidence.visualEvidenceFromRubricRows(rows, 'submission').map(r => r.rubric_name), ['Alpha', 'Zed'])
  assert.deepEqual(evidence.visualEvidenceFromRubricRows(rows, 'admin').map(r => r.rubric_name), ['Zed', 'Alpha'])
  assert.deepEqual(rows.map(r => r.rubric_name), ['Zed', 'Alpha'])
})

test('nonempty stored evidence takes precedence as a whole, not merged with raw rubric rows', () => {
  const raw = { rows: [{ rubric_id: 'raw-only', rubric_name: 'Raw', overall_score: 10 }] }
  for (const surface of ['submission', 'admin']) {
    assert.deepEqual(evidence.reportVisualEvidence([rubricRow()], raw, surface).map(r => r.rubric_id), ['proof'])
    assert.deepEqual(evidence.reportVisualEvidence([], raw, surface).map(r => r.rubric_id), ['raw-only'])
  }
})

test('submission latest agent reviewer panel suppresses legacy/human reviews without losing snapshots or identities', () => {
  const input = deepFreeze(agentReport({ reviewer_evaluations: [reviewer({ custom_judge_id: 'custom-1', judge_snapshot: { name: 'Scientist', role_label: 'Expert', years_in_vc: 0 },
    criterion_scores: { proof: 0 }, pros: ['One', '', 'Two'], cons: [], recommendations: [], raw_response: { rows: [] } })] }))
  const mapped = submission.submissionReportSet(input, [legacy()])
  assert.deepEqual(mapped.reports.map(r => r.evaluation_id), ['review-1'])
  const review = mapped.reports[0]
  assert.equal(review.judge_id, 'custom:custom-1')
  assert.equal(review.judge_name, 'Scientist (Expert)')
  assert.equal(review.judge_years_in_vc, 0)
  assert.equal(review.feedback_pros, 'One Two')
  assert.equal(review.feedback_cons, null)
  assert.equal(review.assignment_type, 'ai')
  assert.equal(review.metrics_config, input.evaluation_jobs.rubric_snapshot.metrics)
  assert.equal(review.evaluation_depth, 'detailed')
  assert.equal(review.reviewer_model, 'fixture-model')
  assert.deepEqual(review.criterion_scores, { proof: 0 })
  assert.equal(review.raw_response, input.reviewer_evaluations[0].raw_response)
  assert.equal(mapped.latest_report.evaluation_id, 'panel-1')
})

test('empty agent panel falls back to legacy/human reviewer list but retains its own panel average', () => {
  const mapped = submission.submissionReportSet(agentReport({ reviewer_evaluations: [], decision: 'partial', reviewer_count: 0 }), [legacy()])
  assert.equal(mapped.reports[0].assignment_id, 'assignment-1')
  assert.equal(mapped.reports[0].assignment_type, 'human')
  assert.equal(mapped.reports[0].panel_name, 'Human panel')
  assert.equal(mapped.latest_report.evaluation_id, 'panel-1')
  assert.equal(mapped.latest_report.pass_fail, false)
  assert.equal(mapped.latest_report.recommend_vote, 'N')
  assert.equal(mapped.latest_report.panel_name, '0 reviewers')
})

test('judge-owned reports publish judge rows without synthesizing a panel-average result', () => {
  const input = agentReport({
    evaluation_jobs: judgeOwnedJob,
    reviewer_evaluations: [reviewer({
      raw_response: { report_contract_version: 'judge-owned-pitch-report-v5', aggregation: 'none' },
      reviewer_rubric_evaluations: [rubricRow({ overall_score: 7.4 })],
    })],
  })
  const mapped = submission.submissionReportSet(input, [legacy()])
  assert.deepEqual(mapped.reports.map(row => row.evaluation_id), ['review-1'])
  assert.equal(mapped.latest_report.evaluation_id, 'review-1')
  assert.notEqual(mapped.latest_report.judge_name, 'Panel average')
  assert.equal(mapped.reports[0].visual_evidence[0].score, 7.4)
  assert.equal(admin.makeVersionReportFromAgent(input), null)
})

test('no agent report uses the first legacy record; no reports remains null, not a synthesized score', () => {
  const mapped = submission.submissionReportSet(null, [legacy(), legacy({ evaluation_id: 'older' })])
  assert.equal(mapped.latest_report, mapped.reports[0])
  assert.deepEqual(mapped.reports.map(r => r.evaluation_id), ['legacy-1', 'older'])
  assert.deepEqual(submission.submissionReportSet(null, []), { reports: [], latest_report: null })
})

test('submission relation arrays, zero experience and sparse legacy assignments keep original fallbacks', () => {
  const input = agentReport({ evaluation_jobs: [{ evaluation_depth: null, model_snapshot: { reviewer: 42 } }], reviewer_evaluations: [reviewer({
    judges: [{ judge_id: 'system', name: '  System  ', role_label: ' Advisor ', years_in_vc: 0 }], judge_snapshot: { name: 'Snapshot', years_in_vc: 9 }, judge_id: 'ignored',
  })] })
  const mapped = submission.submissionReportSet(input, [legacy()]).reports[0]
  assert.equal(mapped.judge_id, 'system')
  assert.equal(mapped.judge_name, 'System (Advisor)')
  assert.equal(mapped.judge_years_in_vc, 0)
  assert.equal(mapped.evaluation_depth, null)
  assert.equal(mapped.reviewer_model, null)
  const sparse = submission.submissionReportSet(null, [legacy({ assignments: [] })]).reports[0]
  assert.equal(sparse.assignment_id, null)
  assert.equal(sparse.assignment_type, null)
  assert.equal(sparse.judge_name, null)
})

test('admin reviewer adapter deliberately retains different punctuation, vote, identity and experience fallbacks', () => {
  const input = deepFreeze(reviewer({ custom_judge_id: 'custom-1', judge_snapshot: { name: 'Snapshot', years_in_vc: 9 },
    judges: [{ judge_id: 'system', name: 'System', years_in_vc: 0 }], pros: ['One', '', 'Two'], recommend_vote: null,
    reviewer_rubric_evaluations: [rubricRow({ run_mode: 'full' })] }))
  const mapped = admin.mapAgentReviewerToEvaluation(input, null, 'profile-1')
  assert.equal(mapped.feedback_pros, 'One. Two')
  assert.equal(mapped.assignments.judges.judge_id, 'system')
  assert.equal(mapped.assignments.judges.years_in_vc, 9)
  assert.equal(mapped.evaluation_depth, 'detailed')
  assert.equal(mapped.evaluation_profile_id, 'profile-1')
  assert.equal(mapped.recommend_vote, 'Y')
  assert.equal(admin.mapAgentReviewerToEvaluation(reviewer({ judge_snapshot: { judge_id: 'snapshot-id' } })).assignments.judges.judge_id, 'snapshot-id')
  assert.equal(admin.mapAgentReviewerToEvaluation(reviewer({ pass_fail: false })).recommend_vote, 'N')
})

test('admin display keeps modern zero scores but omits zero-valued legacy columns', () => {
  assert.deepEqual(admin.getDisplayScores({ criterion_scores: { zero: 0 }, score_novelty: 9 }), { zero: 0 })
  assert.deepEqual(admin.getDisplayScores({ criterion_scores: {}, score_novelty: 0, score_usefulness: 2, score_team: 0, score_story_design: 5 }), { usefulness: 2, presentation: 5 })
})

test('admin view conversion keeps its existing AI label and synthesizes a missing timestamp only there', () => {
  const before = Date.now()
  const mapped = admin.toEvaluationResultsReport({ evaluation_id: 'legacy', overall_score: 0, pass_fail: false, feedback_pros: '', feedback_cons: '', feedback_recommendations: '', assignments: { judges: { name: 'Person', judge_id: 'human' } } })
  assert.equal(mapped.assignment_type, 'ai')
  assert.equal(mapped.panel_name, 'Agent reviewer panel')
  assert.equal(mapped.raw_response, null)
  assert.ok(Date.parse(mapped.created_at) >= before && Date.parse(mapped.created_at) <= Date.now())
  assert.equal(admin.toEvaluationResultsReport({ ...mapped, assignments: undefined }).judge_name, 'Reviewer')
})

test('admin version adapters preserve average-only shape, partial decisions, missing scores and null criteria', () => {
  for (const invalid of [agentReport({ report_id: '' }), agentReport({ average_score: null }), agentReport({ average_score: '8' })]) assert.equal(admin.makeVersionReportFromAgent(invalid), null)
  const average = admin.makeVersionReportFromAgent(agentReport({ decision: 'partial', evaluation_jobs: [{ evaluation_depth: 'full' }] }))
  assert.equal(average.pass_fail, false)
  assert.equal(average.evaluation_depth, 'detailed')
  assert.equal(average.criterion_scores, null)
  assert.equal(average.feedback_pros, null)
  const old = admin.makeVersionReportFromLegacy(legacy())
  assert.equal(old.evaluation_depth, 'fast')
  assert.equal(old.recommend_vote, 'N')
  assert.equal(old.panel_name, 'Legacy evaluation')
  const branch = admin.toBranchPayload({ deck_id: 'version-1', status: 'uploaded', created_at: stamp, branch_order: 0 }, average)
  assert.equal(branch.branch_id, 'version-1')
  assert.equal(branch.branch_order, 1)
  assert.equal(branch.requested_evaluation_mode, 'ai')
  assert.deepEqual(branch.reports, [average])
  assert.deepEqual(admin.toBranchPayload({ deck_id: 'version-2' }, null).reports, [])
})

test('admin summary first agent row replaces all legacy totals regardless of relative timestamps', () => {
  const agents = deepFreeze([{ deck_id: 'deck-1', average_score: 7.126, pass_count: 2, reviewer_count: 3, created_at: 'older', evaluation_jobs: [{ rubric_snapshot: { metrics: [{ max_score: 100 }] } }] },
    { deck_id: 'deck-1', average_score: 10, pass_count: 3, reviewer_count: 3, created_at: 'ignored' }])
  const folded = summary.adminDeckEvaluationSummaries(agents, [legacy({ created_at: 'newer' })])
  assert.deepEqual(folded.get('deck-1'), { deck_id: 'deck-1', source: 'agent', latest_created_at: 'older', average_score: 7.13, pass_count: 2, evaluation_count: 3, pass_rate: '2/3', scale_max: 100 })
})

test('judge-owned reports suppress legacy and compatibility aggregates in deck summaries', () => {
  const agents = [{
    deck_id: 'deck-1', average_score: 7.1, pass_count: 8, reviewer_count: 10, created_at: stamp,
    evaluation_jobs: judgeOwnedJob,
  }]
  const folded = summary.adminDeckEvaluationSummaries(agents, [legacy()])
  assert.equal(folded.has('deck-1'), false)
})

test('legacy summary retains incremental rounding, first timestamp, last-row scale and boolean pass count', () => {
  const oldRows = deepFreeze([legacy({ overall_score: 1.004, pass_fail: true, created_at: 'first', metrics_config: [{ max_score: 100 }] }),
    legacy({ overall_score: 1.004, pass_fail: false, created_at: 'second' }), legacy({ overall_score: 1.01, pass_fail: false, assignments: [{ deck_id: 'deck-1' }] })])
  const folded = summary.adminDeckEvaluationSummaries(null, oldRows)
  assert.equal(folded.get('deck-1').average_score, 1)
  assert.equal(folded.get('deck-1').latest_created_at, 'first')
  assert.equal(folded.get('deck-1').scale_max, 10)
  assert.equal(folded.get('deck-1').pass_rate, '1/3')
  assert.equal(summary.adminDeckEvaluationSummaries(null, [legacy({ assignments: [] })]).size, 0)
})

test('summary numeric coercion, empty rows and zero reviewer counts retain existing display defaults', () => {
  assert.equal(summary.adminDeckEvaluationSummaries(null, null).size, 0)
  const folded = summary.adminDeckEvaluationSummaries([{ deck_id: 'deck-1', average_score: '8.456', pass_count: 'bad', reviewer_count: 0, created_at: stamp, evaluation_jobs: [] }], null)
  assert.equal(folded.get('deck-1').average_score, 8.46)
  assert.equal(folded.get('deck-1').pass_rate, '0/0')
  assert.equal(folded.get('deck-1').scale_max, 10)
})

test('read-view score scales and finite formatting remain distinct from submission score formatting', () => {
  assert.equal(view.scoreScale(10), 10)
  assert.equal(view.scoreScale(10.1), 100)
  assert.equal(view.scoreScale(null), 100)
  assert.equal(view.formatScore(0, 10), '0.0/10')
  assert.equal(view.formatScore(NaN), '-')
  assert.equal(submissionView.formatScore(NaN), 'NaN')
  assert.equal(view.scorePercent(20, 10), 100)
  assert.equal(view.scorePercent(-1, 10), 0)
  assert.equal(view.scoreLabel(7), 'Promising')
  assert.equal(view.scoreLabel(5.5), 'Borderline')
  assert.equal(view.formatVote('N', true), 'No')
})

test('report mode still prefers explicit depth and the first truthy evidence mode, not any detailed row', () => {
  assert.equal(view.reportModeLabel(result({ evaluation_depth: 'fast', visual_evidence: [{ run_mode: 'full' }] })), 'Fast report')
  assert.equal(view.reportModeLabel(result({ visual_evidence: [{ run_mode: 'unknown' }, { run_mode: 'full' }] })), 'Fast report')
  assert.equal(view.reportModeLabel(result({ visual_evidence: [{ run_mode: '' }, { run_mode: 'full' }] })), 'Detailed report')
})

test('rubric read view prefers visual evidence wholesale, orders known IDs and preserves null rubric scores', () => {
  const input = deepFreeze(result({ criterion_scores: { ignored: 9 }, visual_evidence: [
    { rubric_id: 'z', rubric_name: 'Zed', score: null }, { rubric_id: 'evidence_traction', rubric_name: 'Evidence', score: 0 },
    { rubric_id: 'investor_readiness', rubric_name: 'Investor', score: 8 }, { rubric_id: 'a', rubric_name: 'Alpha', strengths: ['Proof'] },
  ] }))
  const rows = view.reportRubrics(input)
  assert.deepEqual(rows.map(r => r.id), ['investor_readiness', 'evidence_traction', 'a', 'z'])
  assert.equal(rows[1].score, 0)
  assert.equal(rows[2].takeaway, 'Proof')
  assert.equal(rows[3].score, null)
  assert.deepEqual(view.reportRubrics(result({ criterion_scores: { novel_signal: 0 } }))[0], {
    id: 'novel_signal', name: 'novel signal', score: 0, recommendation: null, takeaway: 'Criterion score returned without a rubric narrative.',
    strengths: [], concerns: [], actions: [], visualGrounding: null, criterionScores: { novel_signal: 0 }, criterionReasoning: {}, slideReferences: [],
  })
})

test('report text precedence, deduplication and criterion-derived fallback notes keep original policy', () => {
  assert.deepEqual(view.uniqueText([' Proof ', 'proof', null, 'More\nproof']), ['Proof', 'More proof'])
  assert.deepEqual(view.reportStrengthItems(result({ feedback_pros: 'Explicit proof.', visual_evidence: [{ rubric_id: 'a', rubric_name: 'A', strengths: ['Ignored'] }] })), ['Explicit proof.'])
  const rubric = view.reportRubrics(result({ visual_evidence: [{ rubric_id: 'a', rubric_name: 'A', score: 4, judge_specific_take: 'Summary',
    criterion_scores: { weak: 2, strong: 9 }, criterion_reasoning: { weak: 'Missing source', strong: 'Proven demand' } }] }))[0]
  assert.deepEqual(view.rubricStrengthItems(rubric), ['Strong: Proven demand', 'Weak: Missing source'])
  assert.deepEqual(view.rubricConcernItems(rubric), ['Weak: Missing source', 'Strong: Proven demand'])
  assert.deepEqual(view.rubricActionItems(rubric), ['Improve weak: Missing source', 'Improve strong: Proven demand'])
  assert.deepEqual(view.reportConcernItems(result({ pass_fail: false, rejection_reasons: ['No proof'] })), ['No proof'])
  assert.deepEqual(view.reportActionItems(result({ pass_fail: false, rejection_reasons: ['No proof'] })), ['Address: No proof'])
})

test('pitch improvement plan deduplicates judges, prioritizes weak evidence and preserves grounded context', () => {
  const visual_evidence = [
    {
      rubric_id: 'investor_readiness', rubric_name: 'Investor readiness', score: 6,
      recommendations: ['Clarify the investment ask: State the amount, milestones, and use of funds'],
      criterion_scores: { investment_ask: 5.5 }, criterion_reasoning: { investment_ask: 'The use of funds is not connected to milestones.' },
      slide_references: [{ slide_number: 8 }, { slide_number: 8 }],
    },
    {
      rubric_id: 'evidence_traction', rubric_name: 'Evidence and traction', score: 3,
      recommendations: ['Provide stronger evidence for Customer traction: Add interviews, pilots, conversion data, or signed interest'],
      criterion_scores: { customer_traction: 3.25 }, criterion_reasoning: { customer_traction: 'The deck claims demand without showing customer evidence.' },
      slide_references: [{ slide_number: 'page-2' }],
    },
  ]
  const plan = view.buildPitchImprovementPlan([
    result({ visual_evidence }),
    result({ evaluation_id: 'review-2', visual_evidence }),
  ])

  assert.equal(plan.length, 2)
  assert.deepEqual(plan.map(item => [item.categoryId, item.priority]), [
    ['evidence_traction', 'High'],
    ['investor_readiness', 'Medium'],
  ])
  assert.equal(plan[0].action, 'Provide stronger evidence for Customer traction')
  assert.equal(plan[0].reason, 'Add interviews, pilots, conversion data, or signed interest')
  assert.deepEqual(plan[0].slideReferences, [{ slide_number: 'page-2' }])
  assert.equal(view.evidenceReferenceLabel(plan[0].slideReferences[0]), 'Page 2')
  assert.equal(view.evidenceReferenceLabel({ slide_number: 'slide-4' }), 'Slide 4')
})

test('pitch improvement plan handles unavailable evidence truthfully and respects its limit', () => {
  const plan = view.buildPitchImprovementPlan([result({ visual_evidence: [
    { rubric_id: 'risk_execution', rubric_name: 'Risk and execution', score: null, judge_specific_take: 'The category could not be assessed because the source was incomplete.' },
    { rubric_id: 'visual_deck_quality', rubric_name: 'Visual deck quality', score: 8 },
  ] })], 1)

  assert.deepEqual(plan, [{
    id: 'risk_execution',
    categoryId: 'risk_execution',
    categoryName: 'Risk and execution',
    action: 'Add the source evidence needed to assess risk and execution',
    reason: 'The category could not be assessed because the source was incomplete.',
    focus: 'Source material',
    nextStep: 'Provide the complete, readable source material and run the review again.',
    priority: 'High',
    slideReferences: [],
  }])
})

test('pitch feedback separates business evidence from presentation within the same category', () => {
  const planFor = (criterion, reason) => view.buildPitchImprovementPlan([deepFreeze(result({ visual_evidence: [{
    rubric_id: 'narrative_emotion', rubric_name: 'Narrative & Emotion', score: 3,
    criterion_scores: { [criterion]: 3.25 }, criterion_reasoning: { [criterion]: reason },
  }] }))])[0]
  const business = planFor('pain_urgency', 'The cost of the problem has no customer support in the pitch.')
  const presentation = planFor('clarity', 'The intended user is hard to identify.')

  assert.equal(business.focus, 'Business evidence')
  assert.match(business.nextStep, /Ask target customers/)
  assert.equal(presentation.focus, 'Pitch presentation')
  assert.match(presentation.nextStep, /plain language/)
  assert.equal(presentation.reason, 'The intended user is hard to identify.')
})

test('pitch feedback priorities bucket v5 and v6 criterion positions the same way', () => {
  const priorityAt = (position) => view.buildPitchImprovementPlan([result({ visual_evidence: [{
    rubric_id: 'narrative_emotion', rubric_name: 'Narrative & Emotion', score: 5,
    criterion_scores: { clarity: position }, criterion_reasoning: { clarity: 'The intended user is hard to identify.' },
  }] })])[0]?.priority
  // Anchor level 1 is 3.25 (v5) or 4 (v6); level 2 is 5.5 (v5) or 6 (v6).
  assert.deepEqual([3.25, 4, 5.5, 6].map(priorityAt), ['High', 'High', 'Medium', 'Medium'])
})

test('pitch feedback uses actual criterion labels and retains the explanation separately from the next step', () => {
  const [item] = view.buildPitchImprovementPlan([result({ visual_evidence: [{
    rubric_id: 'evidence_traction', rubric_name: 'Evidence & Traction', score: 4,
    criterion_scores: { quant_metrics: 3.25, customer_validation: 5.5 },
    criterion_reasoning: { quant_metrics: 'The numbers have no dates or denominators.' },
    recommendations: [
      'Provide stronger evidence for Customer validation: A customer quote is not a paid contract.',
      'Provide stronger evidence for Quantified metrics: The numbers have no dates or denominators.',
    ],
  }] })])

  assert.equal(item.action, 'Provide stronger evidence for Quantified metrics')
  assert.equal(item.reason, 'The numbers have no dates or denominators.')
  assert.match(item.nextStep, /source, date, unit and sample size/)
  assert.doesNotMatch(item.action + item.reason, /customer quote/)
})

test('pitch feedback does not pair a truncated recommendation list with an unrelated weakest criterion', () => {
  const [item] = view.buildPitchImprovementPlan([result({ visual_evidence: [{
    rubric_id: 'risk_execution', rubric_name: 'Risk & Execution', score: 4,
    criterion_scores: { gtm: 5.5, feasibility: 1 },
    criterion_reasoning: { feasibility: 'The core delivery mechanism is untested.' },
    recommendations: ['Provide stronger evidence for Go-to-market: Channels are untested.'],
  }] })])

  assert.equal(item.action, 'Improve operational feasibility')
  assert.equal(item.reason, 'The core delivery mechanism is untested.')
  assert.match(item.nextStep, /small prototype/)
  assert.doesNotMatch(item.action + item.reason + item.nextStep, /Channels are untested/)
})

test('pitch feedback matches the recommendation heading rather than a different criterion mentioned in its explanation', () => {
  const [item] = view.buildPitchImprovementPlan([result({ visual_evidence: [{
    rubric_id: 'narrative_emotion', rubric_name: 'Narrative & Emotion', score: 4,
    criterion_scores: { clarity: 1, pain_urgency: 5.5 },
    criterion_reasoning: { clarity: 'The user and product are not identifiable.' },
    recommendations: ['Provide stronger evidence for Pain and urgency: The pain lacks clarity about its cost.'],
  }] })])

  assert.equal(item.action, 'Improve clarity')
  assert.equal(item.focus, 'Pitch presentation')
  assert.equal(item.reason, 'The user and product are not identifiable.')
})

test('pitch feedback does not invent weaknesses for supported criteria or classify unknown criteria', () => {
  assert.deepEqual(view.buildPitchImprovementPlan([result({ visual_evidence: [{
    rubric_id: 'narrative_emotion', rubric_name: 'Narrative & Emotion', score: 8,
    criterion_scores: { clarity: 7.75 }, criterion_reasoning: { clarity: 'The explanation is clear and specific.' },
  }] })]), [])

  const [custom] = view.buildPitchImprovementPlan([result({ visual_evidence: [{
    rubric_id: 'custom', rubric_name: 'Custom criterion', score: 3,
    criterion_scores: { clarity: 3.25 }, recommendations: ['Review this with the founder'],
  }] })])
  assert.equal(custom.action, 'Review this with the founder')
  assert.equal(custom.focus, null)
  assert.equal(custom.nextStep, null)
})

test('text compaction policies stay separate and repeated rubric context is suppressed as before', () => {
  assert.equal(submissionView.compactText(' First. Second. Third.', 1), 'First.')
  assert.equal(view.compactText(' First. Second. Third.', 6), 'First....')
  assert.deepEqual(view.withoutRepeatedContext(['Evidence proof.', 'Other signal'], ['Evidence proof.']), ['Other signal'])
  assert.equal(submissionView.listText([], 'Fallback'), 'Fallback')
  assert.equal(submissionView.getReportReviewer(result({ assignment_type: 'human' })), 'Human reviewer')
  assert.equal(view.reviewerName(result(), 1), 'Reviewer 2')
})

test('submission criterion rows retain metric labels/order/scale and exclude nonfinite or nonnumeric scores', () => {
  const scores = deepFreeze({ proof: 0, custom: 25, missing: null, infinite: Infinity, string: '3' })
  const rows = submissionView.getCriterionRows(scores, [{ ...metric, max_score: 5 }])
  assert.deepEqual(rows.map(r => [r.id, r.value, r.maxScore]), [['custom', 25, 25], ['proof', 0, 5]])
  assert.deepEqual(submissionView.getCriterionRows(scores, [metric], 'order').map(r => r.id), ['proof', 'custom'])
  assert.deepEqual(submissionView.getCriterionRows(null), [])
})

// Read-only, scripted database boundary. It records every selected table/filter/
// join/order and cannot issue a write or connect to a service.
function databaseFixture(responses) {
  const queries = []
  const db = { from(table) {
    const next = responses.shift()
    assert.ok(next, `Unexpected table: ${table}`)
    assert.equal(table, next.table)
    const query = { table, steps: [] }; queries.push(query)
    const chain = new Proxy({}, { get(_, property) {
      if (property === 'then') return (resolve, reject) => Promise.resolve(next.result).then(resolve, reject)
      assert.ok(['select', 'eq', 'in', 'order', 'single'].includes(property), `Unexpected database operation: ${String(property)}`)
      return (...args) => { query.steps.push([property, ...args]); return chain }
    } })
    return chain
  } }
  return { db, queries, responses }
}
const ok = (table, data) => ({ table, result: { data, error: null } })
const fail = table => ({ table, result: { data: null, error: { message: 'Fixture error' } } })
const team = { team_id: 'team-1', team_name: 'Fixture submission', track: 'science', created_at: stamp }
const branch = { deck_id: 'deck-1', team_id: 'team-1', status: 'completed', branch_order: 1, branch_name: 'Version 1', created_at: stamp, requested_evaluation_mode: 'human', cohort_id: 'cohort-1', cohorts: [{ cohort_id: 'cohort-1', name: 'Cohort', evaluation_mode_policy: 'locked', locked_evaluation_mode: 'human' }] }
const roles = ['super_admin', 'team_admin', 'admin']
function routeFixture(kind, responses, { denied = false, canRead = true, role = 'team_admin' } = {}) {
  const db = databaseFixture(responses)
  const checks = []
  const auth = denied ? { response: Response.json({ error: 'Unauthorized' }, { status: 401 }) } : { user: { id: 'actor-1' }, role, supabase: db.db }
  const { GET } = loadWebSource(`app/api/user/${kind === 'personal' ? 'submissions' : 'team-submissions'}/[id]/route.ts`, {
    '@/lib/server-auth': { requireAuth: async () => { checks.push(['auth']); return auth }, requireRole: async (_, expected) => { checks.push(['roles', expected]); return auth },
      adminRoles: () => roles, createServiceRoleClient: () => { checks.push(['service-client']); return null } },
    '@/lib/workspace/cohort-utils': { getCohortUserAccess: async (...args) => { checks.push(['cohort-access', args[0], args[1]]); return { canRead } } },
  })
  return { ...db, checks, get: () => GET(new Request('https://fixture.invalid/api'), { params: Promise.resolve({ id: kind === 'personal' ? 'team-1' : 'deck-1' }) }) }
}

for (const kind of ['personal', 'team']) test(`${kind} report route rejects missing auth before database or adapter reads`, async () => {
  const fixture = routeFixture(kind, [], { denied: true })
  assert.equal((await fixture.get()).status, 401)
  assert.deepEqual(fixture.queries, [])
  if (kind === 'team') assert.deepEqual(fixture.checks, [['roles', ['user', 'entrepreneur', 'evaluator', ...roles]]])
})

for (const kind of ['personal', 'team']) test(`${kind} report route returns the same agent/human wire shape and context after authorized reads`, async () => {
  const responses = [ok('teams', team), ok('decks', [branch]), ok('evaluations', [legacy()]), ok('evaluation_reports', [agentReport({ reviewer_evaluations: [] })])]
  if (kind === 'team') responses.unshift(ok('decks', { deck_id: 'deck-1', team_id: 'team-1', cohort_id: 'cohort-1' }))
  const fixture = routeFixture(kind, responses)
  const response = await fixture.get()
  assert.equal(response.status, 200)
  const payload = await response.json()
  assert.equal(payload.submission.submission_id, 'team-1')
  assert.equal(payload.submission.team_context.team_id, 'cohort-1')
  assert.equal(payload.branches[0].reports[0].assignment_type, 'human')
  assert.equal(payload.branches[0].reports[0].assignment_id, 'assignment-1')
  assert.equal(payload.branches[0].latest_report.evaluation_id, 'panel-1')
  assert.equal(payload.branches[0].requested_evaluation_mode, 'human')
  const teamQuery = fixture.queries.find(q => q.table === 'teams')
  const branchQuery = fixture.queries.find(q => q.table === 'decks' && q.steps.some(s => s[0] === 'order'))
  if (kind === 'personal') {
    assert.ok(teamQuery.steps.some(s => s[0] === 'eq' && s[1] === 'owner_user_id' && s[2] === 'actor-1'))
    assert.ok(branchQuery.steps.some(s => s[0] === 'eq' && s[1] === 'submitted_by_user_id' && s[2] === 'actor-1'))
  } else {
    assert.ok(fixture.checks.some(c => c[0] === 'cohort-access' && c[1] === 'cohort-1' && c[2] === 'actor-1'))
    assert.ok(!branchQuery.steps.some(s => s[1] === 'submitted_by_user_id'))
  }
  assert.equal(fixture.responses.length, 0)
})

test('team cohort denial returns before team/version/report reads; super-admin retains its bypass', async () => {
  const denied = routeFixture('team', [ok('decks', { team_id: 'team-1', cohort_id: 'cohort-1' })], { canRead: false })
  assert.equal((await denied.get()).status, 403)
  assert.deepEqual(denied.queries.map(q => q.table), ['decks'])
  const bypass = routeFixture('team', [ok('decks', { team_id: 'team-1', cohort_id: 'cohort-1' }), ok('teams', team), ok('decks', [])], { role: 'super_admin', canRead: false })
  assert.equal((await bypass.get()).status, 200)
  assert.ok(!bypass.checks.some(c => c[0] === 'cohort-access'))
})

test('personal ownership failure stays not-found and empty versions do not read reports', async () => {
  const missing = routeFixture('personal', [fail('teams')])
  assert.equal((await missing.get()).status, 404)
  assert.equal(missing.queries.length, 1)
  const empty = routeFixture('personal', [ok('teams', team), ok('decks', [])])
  assert.deepEqual((await (await empty.get()).json()).branches, [])
  assert.deepEqual(empty.queries.map(q => q.table), ['teams', 'decks'])
})

test('personal starts both report reads on legacy failure; team retains its sequential short circuit', async () => {
  const personal = routeFixture('personal', [ok('teams', team), ok('decks', [branch]), fail('evaluations'), ok('evaluation_reports', [])])
  assert.equal((await personal.get()).status, 500)
  assert.deepEqual(personal.queries.map(q => q.table), ['teams', 'decks', 'evaluations', 'evaluation_reports'])
  const scoped = routeFixture('team', [ok('decks', { team_id: 'team-1' }), ok('teams', team), ok('decks', [branch]), fail('evaluations')])
  assert.equal((await scoped.get()).status, 500)
  assert.deepEqual(scoped.queries.map(q => q.table), ['decks', 'teams', 'decks', 'evaluations'])
})

test('agent query failure remains an HTTP error, not a successful legacy-only report', async () => {
  const fixture = routeFixture('personal', [ok('teams', team), ok('decks', [branch]), ok('evaluations', [legacy()]), fail('evaluation_reports')])
  const response = await fixture.get()
  assert.equal(response.status, 500)
  assert.deepEqual(await response.json(), { error: 'Failed to load agent reports' })
})

test('admin summary DB wrapper deduplicates nonempty IDs and keeps both existing query contracts', async () => {
  const fixture = databaseFixture([ok('evaluation_reports', []), ok('evaluations', [legacy()])])
  const { fetchAdminDeckEvaluationSummaries } = loadWebSource('lib/evaluation/admin-evaluation-results.ts')
  const mapped = await fetchAdminDeckEvaluationSummaries(fixture.db, ['deck-1', '', 'deck-1'])
  assert.equal(mapped.get('deck-1').source, 'legacy')
  for (const q of fixture.queries) assert.deepEqual(q.steps.find(s => s[0] === 'in')[2], ['deck-1'])
  assert.equal(fixture.queries[0].steps.find(s => s[0] === 'in')[1], 'deck_id')
  assert.equal(fixture.queries[1].steps.find(s => s[0] === 'in')[1], 'assignments.deck_id')
  assert.match(fixture.queries[1].steps.find(s => s[0] === 'select')[1], /assignments!inner/)
  assert.equal((await fetchAdminDeckEvaluationSummaries(databaseFixture([]).db, [])).size, 0)
})

test('summary wrapper exposes query failure instead of silently substituting a legacy-only score', async () => {
  const fixture = databaseFixture([fail('evaluation_reports'), ok('evaluations', [legacy()])])
  const { fetchAdminDeckEvaluationSummaries } = loadWebSource('lib/evaluation/admin-evaluation-results.ts')
  await assert.rejects(fetchAdminDeckEvaluationSummaries(fixture.db, ['deck-1']), /summaries unavailable/)
})

test('actual React report presentation preserves empty/partial/zero-score and reviewer-selection content', () => {
  const { EvaluationResultsView } = loadWebSource('components/evaluation/evaluation-results-view.tsx')
  const render = props => renderToStaticMarkup(React.createElement(EvaluationResultsView, props))
  assert.match(render({ reports: [] }), /No evaluations have been generated yet/)
  const reports = [result({ judge_name: 'First', criterion_scores: { proof: 0 } }), result({ evaluation_id: 'review-2', judge_name: 'Second', overall_score: 0, pass_fail: false, visual_evidence: [{ rubric_id: 'proof', rubric_name: 'Proof', score: null, error: 'Missing rubric result' }] })]
  const markup = render({ reports, selectedReportId: 'review-2' })
  assert.match(markup, /First/)
  assert.match(markup, /Second/)
  assert.match(markup, /0\.0/)
  assert.match(markup, /No summary returned/)
  assert.match(markup, /Proof/)
})

test('judge-owned report presents one prioritized improvement summary without changing legacy reports', () => {
  const { EvaluationResultsView } = loadWebSource('components/evaluation/evaluation-results-view.tsx')
  const render = props => renderToStaticMarkup(React.createElement(EvaluationResultsView, props))
  const visual_evidence = [{
    rubric_id: 'evidence_traction', rubric_name: 'Evidence and traction', score: 3,
    recommendations: ['Provide stronger evidence for Customer validation: Customer demand is asserted but not demonstrated.'],
    criterion_scores: { customer_validation: 3.25 }, criterion_reasoning: { customer_validation: 'Customer demand is asserted but not demonstrated.' },
    slide_references: [{ slide_number: 'page-2' }],
  }]
  const raw_response = { pipeline: 'judge_owned_shared_evidence', report_contract_version: 'judge-owned-pitch-report-v5' }
  const markup = render({ reports: [
    result({ raw_response, visual_evidence }),
    result({ evaluation_id: 'review-2', raw_response, visual_evidence }),
  ] })

  assert.match(markup, /Action plan/)
  assert.match(markup, /What to change before your next version/)
  const actionPlan = markup.slice(markup.indexOf('aria-labelledby="action-plan-heading"'))
  assert.equal((actionPlan.match(/Provide stronger evidence for Customer validation/g) || []).length, 1)
  assert.match(markup, /High priority/)
  assert.match(actionPlan, /Business evidence/)
  assert.match(actionPlan, /Why:/)
  assert.match(actionPlan, /Customer demand is asserted but not demonstrated/)
  assert.match(actionPlan, /Try next:/)
  assert.match(actionPlan, /test the need with target customers/)
  assert.match(actionPlan, /Missing evidence means it was not shown in this submission/)
  assert.match(markup, /Page 2/)
  assert.doesNotMatch(render({ reports: [result({ visual_evidence })] }), /Action plan/)

  const mixed = render({ reports: [result({ raw_response, visual_evidence }), result({
    evaluation_id: 'legacy', visual_evidence: [{
      rubric_id: 'risk_execution', rubric_name: 'Risk & Execution', score: 1,
      criterion_scores: { feasibility: 1 }, recommendations: ['Legacy-only recommendation'],
    }],
  })] })
  assert.doesNotMatch(mixed.slice(mixed.indexOf('aria-labelledby="action-plan-heading"')), /operational feasibility|Legacy-only recommendation/)
})

test('actual submission report, criteria and evidence views preserve retained historical presentation paths', () => {
  const components = loadWebSource('components/submissions/submission-report-workspace.tsx')
  const render = (name, props) => renderToStaticMarkup(React.createElement(components[name], props))
  assert.match(render('CriteriaOverview', { report: result({ criterion_scores: { proof: 0 }, metrics_config: [metric] }) }), /Proof/)
  assert.match(render('CriteriaOverview', { report: result() }), /No criterion breakdown/)
  const report = result({ visual_evidence: [{ rubric_id: 'proof', rubric_name: 'Proof', score: 8, visual_grounding: 'Source on slide 2', slide_references: [{ slide_number: 2, reason: 'Proof' }] }] })
  assert.match(render('EvidenceSnapshotSection', { report }), /Source on slide 2/)
  assert.match(render('VisualEvidenceSection', { report }), /Slide 2/)
  assert.match(render('EvaluationReportView', { report, viewMode: 'compact' }), /Proof/)
  assert.match(render('ReportWorkspace', { branch: { ...branch, branch_name: 'Version 1', reports: [], latest_report: null } }), /No evaluations have been run for this version/)
})

test('report domain owns no UI, request, SDK or provider dependency; admin consumers import the owned adapters', () => {
  const root = new URL('../src/lib/evaluation/reports/', import.meta.url)
  for (const file of readdirSync(root)) assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /from ['"](?:react|sonner|@\/components|@\/lib\/supabase|@supabase\/supabase-js)|\b(authFetch|fetch)\(/)
  const adminPage = readFileSync(new URL('../src/app/admin/decks/[id]/results/page.tsx', import.meta.url), 'utf8')
  assert.match(adminPage, /useRequireRole\(\['super_admin'\]\)/)
  assert.doesNotMatch(adminPage, /function (mapAgentReviewerToEvaluation|getDisplayScores|mapRawResponseRows|mapRubricRows)/)
  assert.match(adminPage, /components\/admin\/results\/admin-results-screen/)
  const adminController = readFileSync(new URL('../src/lib/evaluation/admin-results/use-admin-results.ts', import.meta.url), 'utf8')
  const adminRead = readFileSync(new URL('../src/lib/evaluation/admin-results/read.ts', import.meta.url), 'utf8')
  assert.match(adminController, /reports\/admin-read/)
  assert.match(adminRead, /reports\/admin-read/)
})

// Jev question panel: the deck summary saved in the job's evidence ledger and
// the summary-first report view that reads it.
const panel = loadWebSource('lib/evaluation/reports/panel-summary.ts')
const jevRaw = (patch = {}) => ({ pipeline: 'jev_question_panel', report_contract_version: 'judge-owned-pitch-report-jev-questions-v1', aggregation: 'none', ...patch })
const savedPoint = (title, patch = {}) => ({ questionId: 'm1', part: 'market', kind: 'strength', points: 0.2, title, detail: `${title} detail.`, quote: null, slide: null, fix: null, answer: 'Answer', written: true, ...patch })
const savedDeck = deepFreeze({
  verdict: 'Promising', panelScore: 6.84, backers: 6, judges: 10, headline: 'Strong customer access, thin traction.',
  strengths: [savedPoint('Named first customers', { quote: 'HK Manufacturers Association', slide: 12 }), savedPoint('Clear buyer'), { title: ' ', detail: 'No title' }],
  concerns: [savedPoint('Weak traction', { kind: 'concern', fix: 'Add a dated traction chart.', slide: 7 }), savedPoint('Secondary-only research', { kind: 'concern', fix: 'Add your own interviews.' })],
  moreFixes: [savedPoint('No risk plan', { kind: 'concern', fix: 'Add a risk table.' }), savedPoint('Unfixed', { kind: 'concern' })],
})
const jevJudge = (id, name, score, comment) => result({
  evaluation_id: id, judge_name: name, overall_score: score, pass_fail: score >= 7, comments: comment,
  raw_response: jevRaw({ lens: `${name} lens`, points: { strengths: [savedPoint(`${name} strength`)], concerns: [savedPoint(`${name} concern`, { kind: 'concern', fix: `${name} fix.` })] } }),
  visual_evidence: [{ rubric_id: 'novelty', rubric_name: 'Novelty', score: 7.2 }],
})

test('Jev panel summary reads the saved deck summary field by field and nothing else', () => {
  const summary = panel.readPanelSummary(savedDeck)
  assert.deepEqual([summary.verdict, summary.panelScore, summary.backers, summary.judges], ['Promising', 6.84, 6, 10])
  assert.deepEqual(summary.strengths.map(point => point.title), ['Named first customers', 'Clear buyer'])
  assert.deepEqual(summary.strengths[0], { title: 'Named first customers', detail: 'Named first customers detail.', quote: 'HK Manufacturers Association', slide: 12, fix: null, part: 'market' })
  assert.deepEqual(summary.concerns.map(point => point.fix), ['Add a dated traction chart.', 'Add your own interviews.'])
  // A further concern shows only its fix, so one without a fix shows nothing.
  assert.deepEqual(summary.moreFixes.map(point => point.title), ['No risk plan'])
  for (const bad of [null, [], {}, { ...savedDeck, panelScore: '6.8' }, { ...savedDeck, judges: 0 }, { ...savedDeck, backers: 11 }, { ...savedDeck, verdict: ' ' }]) {
    assert.equal(panel.readPanelSummary(bad), null)
  }
  for (const slide of [0, 2.5, '3', -1]) assert.equal(panel.readPanelPoint({ title: 'T', detail: 'D', slide }).slide, null)

  const row = agentReport({ evaluation_jobs: { ...judgeOwnedJob, evaluation_evidence: { panel_summary: savedDeck } } })
  assert.equal(panel.submissionPanelSummary(row).headline, 'Strong customer access, thin traction.')
  assert.equal(panel.submissionPanelSummary({ ...row, evaluation_jobs: [{ ...judgeOwnedJob, evaluation_evidence: [{ panel_summary: savedDeck }] }] }).verdict, 'Promising')
  // No judge rows means the page shows other reviews, so no summary either; older reports saved none.
  assert.equal(panel.submissionPanelSummary({ ...row, reviewer_evaluations: [] }), null)
  assert.equal(panel.submissionPanelSummary(agentReport({ evaluation_jobs: { ...judgeOwnedJob, evaluation_evidence: { panel_summary: null } } })), null)
  assert.equal(panel.submissionPanelSummary(agentReport()), null)
  assert.equal(panel.submissionPanelSummary(null), null)

  const notes = panel.judgePanelNotes(jevJudge('maya', 'Maya', 7.4, 'I like it.'))
  assert.equal(notes.lens, 'Maya lens')
  assert.deepEqual(notes.concerns.map(point => point.fix), ['Maya fix.'])
  assert.deepEqual(panel.judgePanelNotes(result()), { lens: null, strengths: [], concerns: [] })
})

for (const kind of ['personal', 'team']) test(`${kind} report route returns the Jev deck summary, reading only that part of the evidence ledger`, async () => {
  const jev = agentReport({ evaluation_jobs: { ...judgeOwnedJob, evaluation_evidence: { panel_summary: savedDeck } }, reviewer_evaluations: [reviewer({ raw_response: jevRaw() })] })
  const responses = [ok('teams', team), ok('decks', [branch]), ok('evaluations', []), ok('evaluation_reports', [jev])]
  if (kind === 'team') responses.unshift(ok('decks', { deck_id: 'deck-1', team_id: 'team-1', cohort_id: 'cohort-1' }))
  const fixture = routeFixture(kind, responses)
  const payload = await (await fixture.get()).json()
  assert.equal(payload.branches[0].panel_summary.verdict, 'Promising')
  assert.deepEqual(payload.branches[0].panel_summary.strengths.map(point => point.title), ['Named first customers', 'Clear buyer'])
  const select = fixture.queries.find(q => q.table === 'evaluation_reports').steps.find(s => s[0] === 'select')[1].replace(/\s+/g, '')
  assert.match(select, /evaluation_jobs\(rubric_snapshot,evaluation_depth,model_snapshot,evaluation_evidence\(panel_summary:raw_model_output->question_panel->report->deck\)\)/)
  assert.doesNotMatch(select, /sanitized_evidence_text|structured_evidence|raw_model_output[,)]/)
})

test('Jev panel report opens with the verdict and deck summary, then one line per judge', () => {
  const { EvaluationResultsView } = loadWebSource('components/evaluation/evaluation-results-view.tsx')
  const render = props => renderToStaticMarkup(React.createElement(EvaluationResultsView, props))
  const reports = [jevJudge('maya', 'Maya', 7.4, 'I like the vision.'), jevJudge('daniel', 'Daniel', 6, 'I see clear pricing.')]
  const html = render({ reports, panelSummary: panel.readPanelSummary(savedDeck) })
  let at = 0
  for (const part of ['Panel verdict', 'Strong customer access, thin traction.', 'Promising · 6 of 10 judges would back it', 'What&#x27;s working',
    'Named first customers', 'Slide 12', 'HK Manufacturers Association', 'What holds it back', 'Weak traction', 'Fix: ', 'Add a dated traction chart.',
    '1 more fix', 'No risk plan', 'The judges, one line each', 'Compare all judges', 'Maya', 'Maya lens', '7.4', 'would back it', 'I like the vision.',
    'Maya strength', 'Maya concern', 'Maya fix.', 'Novelty', 'Judge profile', 'Daniel', '6.0', 'I see clear pricing.']) {
    const next = html.indexOf(part, at)
    assert.ok(next >= 0, `missing or out of order: ${part}`)
    at = next + part.length
  }
  assert.match(html, /role="img" aria-label="Panel score 6\.8 out of 10"/)
  // Every judge's score sits in the verdict band, before the deck summary (first screen).
  const band = html.slice(0, html.indexOf('What&#x27;s working'))
  for (const part of ['>Judges<', 'Maya', '7.4', 'Daniel', '6.0']) assert.ok(band.includes(part), `band misses ${part}`)
  assert.equal((html.match(/would back it<\/span>/g) || []).length, 2)
  // Judge lines and further fixes are closed native disclosures; every action is the shared Button.
  assert.equal((html.match(/<details/g) || []).length, 4)
  assert.doesNotMatch(html, /<details[^>]* open/)
  assert.equal((html.match(/<button/g) || []).length, (html.match(/data-slot="button"/g) || []).length)
  assert.doesNotMatch(html, /aria-label="Judge reports"|Average of|No overall judge score|<h1|<main/)
  // Reports without a saved summary keep the existing judge-owned view.
  const existing = render({ reports })
  assert.match(existing, /aria-label="Judge reports"/)
  assert.doesNotMatch(existing, /Panel verdict|The judges, one line each/)
  // A legacy panel ignores a summary it could not have.
  assert.doesNotMatch(render({ reports: [result()], panelSummary: panel.readPanelSummary(savedDeck) }), /Panel verdict/)
})

test('Jev panel report keeps the report display preferences', () => {
  const { PanelReport } = loadWebSource('components/evaluation/panel-report.tsx')
  const reports = [jevJudge('maya', 'Maya', 7.4, 'I like the vision.')]
  const only = visibleOutputFields => renderToStaticMarkup(React.createElement(PanelReport, {
    summary: panel.readPanelSummary(savedDeck), reports, visibleOutputFields, onOpenProfile: () => {}, onCompare: () => {},
  }))
  const reasoning = only(['reasoning'])
  assert.match(reasoning, /Strong customer access, thin traction\./)
  assert.match(reasoning, /I like the vision\./)
  assert.doesNotMatch(reasoning, /What&#x27;s working|What holds it back|Fix: |Slide 12|Maya strength|Maya concern/)
  const noReasoning = only(['evidence', 'risks', 'recommendations'])
  assert.doesNotMatch(noReasoning, /Strong customer access|I like the vision/)
  for (const part of ['Promising · 6 of 10 judges would back it', 'Named first customers', 'Weak traction detail.', 'Add a dated traction chart.', 'Maya strength']) assert.ok(noReasoning.includes(part), part)
  const fixes = only(['recommendations'])
  for (const part of ['What holds it back', 'Weak traction', 'Add a dated traction chart.', '1 more fix', 'Maya fix.']) assert.ok(fixes.includes(part), part)
  assert.doesNotMatch(fixes, /Weak traction detail\.|Slide 7|What&#x27;s working|Maya strength/)
  const risks = only(['risks'])
  assert.match(risks, /Weak traction detail\./)
  assert.doesNotMatch(risks, /Fix: |more fix/)
})
