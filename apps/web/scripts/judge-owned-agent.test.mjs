import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildJudgeOwnedReviewerEvaluations,
  DEFAULT_PITCH_DECK_JUDGE_IDS,
  DEFAULT_PITCH_DECK_TEMPLATE,
  FIXED_PROFILE_PRIORITIES,
  isDefaultPitchDeckJudgePanel,
  isDefaultPitchDeckJudgeSelection,
  isDefaultPitchDeckRubric,
  JUDGE_OWNED_REPORT_VERSION,
} from '../src/lib/evaluation-agent/judge-owned-scoring.ts'
import { canonicalizeEvidencePasses } from '../src/lib/evaluation-agent/shared-evidence-reader.ts'
import { getVenturePitchReviewMetrics, getVenturePitchReviewRubrics } from '../src/lib/profiles/default-venture-profile.ts'
import {
  withoutAggregateReportFields,
  withoutJudgeOwnedReviewerAggregates,
} from '../src/lib/evaluation/reports/report-contract.ts'

const rubrics = getVenturePitchReviewRubrics()
const judge = (judge_id, name, strictness, risk_tolerance) => ({
  judge_id,
  name,
  role_label: `${name} role`,
  title: 'Reviewer',
  expertise: 'Fixture expertise',
  personality: 'Fixture personality',
  investment_strategy: 'Fixture strategy',
  years_in_vc: 10,
  current_workload: 0,
  traits: { strictness, risk_tolerance, industry_focus: ['General'], experience_level: 4 },
})

function ledger(levels = {}) {
  return {
    contract_version: `${JUDGE_OWNED_REPORT_VERSION}/shared-evidence-v1`,
    categories: rubrics.map((rubric) => ({
      category_id: rubric.id,
      evidence_passes: 3,
      canonicalization: 'exact_anchor_majority_or_ordinal_median',
      criteria: rubric.criteria.map((criterion) => ({
        criterion_id: criterion.id,
        status: 'assessable',
        level: levels[criterion.id] ?? 2,
        evidence_ids: ['page-1'],
        observation: `${criterion.name} observation`,
        reason: `${criterion.name} reason`,
      })),
    })),
  }
}

test('default template freezes ten judges, three evidence passes, decimals and no aggregation', () => {
  assert.deepEqual(DEFAULT_PITCH_DECK_TEMPLATE.judgeIds, DEFAULT_PITCH_DECK_JUDGE_IDS)
  assert.equal(DEFAULT_PITCH_DECK_TEMPLATE.judgeIds.length, 10)
  assert.equal(DEFAULT_PITCH_DECK_TEMPLATE.evidencePasses, 3)
  assert.equal(DEFAULT_PITCH_DECK_TEMPLATE.scoreDisplay.decimals, 1)
  assert.equal(DEFAULT_PITCH_DECK_TEMPLATE.aggregation, 'none')
  assert.equal(isDefaultPitchDeckJudgePanel([...DEFAULT_PITCH_DECK_JUDGE_IDS]), true)
  assert.equal(isDefaultPitchDeckJudgePanel(DEFAULT_PITCH_DECK_JUDGE_IDS.slice(0, 3)), false)
  assert.equal(isDefaultPitchDeckJudgeSelection(DEFAULT_PITCH_DECK_JUDGE_IDS.slice(0, 2)), false)
  assert.equal(isDefaultPitchDeckJudgeSelection(DEFAULT_PITCH_DECK_JUDGE_IDS.slice(0, 3)), true)
  assert.equal(isDefaultPitchDeckJudgeSelection(DEFAULT_PITCH_DECK_JUDGE_IDS.slice(0, 7)), true)
  assert.equal(isDefaultPitchDeckJudgeSelection([...DEFAULT_PITCH_DECK_JUDGE_IDS]), true)
  assert.equal(isDefaultPitchDeckJudgeSelection(['J101', 'J102', 'foreign']), false)
  const metrics = getVenturePitchReviewMetrics()
  assert.equal(isDefaultPitchDeckRubric(metrics), true)
  assert.equal(isDefaultPitchDeckRubric(metrics.map((metric, index) => index === 0 ? { ...metric, weight: 21 } : metric)), false)
  assert.equal(isDefaultPitchDeckRubric([...metrics].reverse()), false)
  for (const judgeId of DEFAULT_PITCH_DECK_JUDGE_IDS) {
    assert.deepEqual(Object.keys(FIXED_PROFILE_PRIORITIES[judgeId]).sort(), rubrics.map((rubric) => rubric.id).sort())
  }
})

test('identical evidence produces deterministic but strongly different profile-owned opinions', () => {
  const judges = [judge('J101', 'Maya', 2, 5), judge('J102', 'Daniel', 5, 1)]
  const shared = ledger({
    market_scale: 4,
    moat_competition: 4,
    business_model: 0,
    fundraising_ask: 0,
  })
  const first = buildJudgeOwnedReviewerEvaluations({ judges, rubrics, ledger: shared, evaluationDepth: 'detailed' })
  const second = buildJudgeOwnedReviewerEvaluations({ judges, rubrics, ledger: shared, evaluationDepth: 'detailed' })
  assert.deepEqual(first, second)
  const mayaInvestor = first[0].rubric_evaluations.find((row) => row.rubric_id === 'investor_readiness')
  const danielInvestor = first[1].rubric_evaluations.find((row) => row.rubric_id === 'investor_readiness')
  assert.equal(mayaInvestor.overall_score, 10)
  assert.equal(danielInvestor.overall_score, 1)
  assert.equal(mayaInvestor.raw_response.aggregation, 'none')
  assert.equal(first[0].rubric_evaluations.length, 5)
  assert.ok(first.flatMap((row) => row.rubric_evaluations).some((row) => !Number.isInteger(row.overall_score)))
})

test('missing canonical evidence remains unavailable instead of becoming zero', () => {
  const shared = ledger()
  const criterion = shared.categories[0].criteria[0]
  criterion.status = 'source_incomplete'
  criterion.level = null
  const [result] = buildJudgeOwnedReviewerEvaluations({
    judges: [judge('J101', 'Maya', 2, 5)],
    rubrics,
    ledger: shared,
    evaluationDepth: 'fast',
  })
  const category = result.rubric_evaluations.find((row) => row.rubric_id === 'investor_readiness')
  assert.equal(category.overall_score, null)
  assert.match(category.error, /incomplete|assessable/i)
  assert.equal(category.criterion_scores.market_scale, null)
  assert.ok(!Object.hasOwn(result.criterion_scores, 'investor_readiness'))
})

test('public adapters remove only judge-owned compatibility aggregates', () => {
  const judgeOwned = {
    overall_score: 7.4,
    pass_fail: true,
    recommend_vote: 'Y',
    criterion_scores: { investor_readiness: 8.1 },
    raw_response: {
      pipeline: 'judge_owned_shared_evidence',
      report_contract_version: JUDGE_OWNED_REPORT_VERSION,
    },
  }
  assert.deepEqual(withoutJudgeOwnedReviewerAggregates(judgeOwned), {
    criterion_scores: { investor_readiness: 8.1 },
    raw_response: judgeOwned.raw_response,
  })
  const legacy = { ...judgeOwned, raw_response: null }
  assert.equal(withoutJudgeOwnedReviewerAggregates(legacy), legacy)
  assert.deepEqual(withoutAggregateReportFields({
    report_id: 'report-1',
    average_score: 7,
    pass_count: 6,
    reviewer_count: 10,
    pass_rate: 60,
    decision: 'partial',
    criteria_averages: { investor_readiness: 7 },
  }), {
    report_id: 'report-1',
    reviewer_count: 10,
  })
})

const canonicalRubric = [{
  id: 'proof',
  name: 'Proof',
  purpose: 'Assess proof',
  criteria: [{ id: 'signal', name: 'Signal', description: 'Evidence signal', weight: 100 }],
}]
const evidencePass = (status, level, suffix) => ({
  categoryId: 'proof',
  raw: {
    category_id: 'proof',
    criteria: [{
      criterion_id: 'signal',
      status,
      level,
      evidence_ids: [`page-${suffix}`],
      observation: `observation-${suffix}`,
      reason: `reason-${suffix}`,
    }],
  },
})

test('canonical evidence uses the median of three assessable readings', () => {
  const result = canonicalizeEvidencePasses(canonicalRubric, [
    evidencePass('assessable', 1, 1),
    evidencePass('assessable', 3, 2),
    evidencePass('assessable', 2, 3),
  ])
  assert.equal(result.categories[0].criteria[0].level, 2)
  assert.deepEqual(result.categories[0].criteria[0].evidence_ids, ['page-1', 'page-2', 'page-3'])
})

test('canonical evidence rejects conflicting incomplete reads and remains unavailable on an incomplete majority', () => {
  const conflicting = canonicalizeEvidencePasses(canonicalRubric, [
    evidencePass('assessable', 1, 1),
    evidencePass('assessable', 3, 2),
    evidencePass('source_incomplete', null, 3),
  ])
  assert.equal(conflicting.categories[0].criteria[0].status, 'source_incomplete')
  assert.equal(conflicting.categories[0].criteria[0].level, null)

  const exactMajority = canonicalizeEvidencePasses(canonicalRubric, [
    evidencePass('assessable', 1, 1),
    evidencePass('assessable', 1, 2),
    evidencePass('source_incomplete', null, 3),
  ])
  assert.equal(exactMajority.categories[0].criteria[0].level, 1)

  const incomplete = canonicalizeEvidencePasses(canonicalRubric, [
    evidencePass('assessable', 4, 1),
    evidencePass('source_incomplete', null, 2),
    evidencePass('source_incomplete', null, 3),
  ])
  assert.equal(incomplete.categories[0].criteria[0].status, 'source_incomplete')
  assert.equal(incomplete.categories[0].criteria[0].level, null)
})

test('canonical evidence rejects incomplete criterion coverage', () => {
  assert.throws(() => canonicalizeEvidencePasses(canonicalRubric, [
    evidencePass('assessable', 2, 1),
    evidencePass('assessable', 2, 2),
    { categoryId: 'proof', raw: { category_id: 'proof', criteria: [] } },
  ]), /did not cover every criterion/)
})

