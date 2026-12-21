import assert from 'node:assert/strict'
import test from 'node:test'
import {
  withoutAggregateReportFields,
  withoutJudgeOwnedReviewerAggregates,
} from '../src/lib/evaluation/reports/report-contract.ts'
import {
  DEFAULT_REPORT_OUTPUT_FIELDS,
  normalizeReportOutputFields,
  REPORT_OUTPUT_OPTIONS,
} from '../src/lib/evaluation/reports/display-preferences.ts'

// Reports of the previous scoring method (until 15 Dec 2026) are still read.
const JUDGE_OWNED_REPORT_VERSION = 'judge-owned-pitch-report-v7'

test('report display preferences hide only optional UI fields', () => {
  assert.deepEqual(REPORT_OUTPUT_OPTIONS.map(({ value }) => value), [
    'reasoning',
    'evidence',
    'recommendations',
    'risks',
  ])
  assert.deepEqual(normalizeReportOutputFields(['evidence', 'unknown', 'risks', 'evidence']), ['evidence', 'risks'])
  assert.deepEqual(normalizeReportOutputFields([]), [])
  assert.deepEqual(normalizeReportOutputFields('evidence'), DEFAULT_REPORT_OUTPUT_FIELDS)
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
