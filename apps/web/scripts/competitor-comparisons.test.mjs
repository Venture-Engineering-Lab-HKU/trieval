import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Legacy browser-note codec/import and CSV checks. Saved command/UI coverage is
// in submission-growth.test.mjs; no network or live database is contacted.
const model = loadWebSource('lib/workspace/submissions/competitor-comparison.ts')
const draft = (patch = {}) => ({ companyName: 'Example company', sourceUrl: 'https://example.org/product', companySummary: 'A manually entered product description.', similarity: 'Serves a similar customer.', difference: 'We propose a different delivery method.', nextTest: 'Ask customers which approach fits their workflow.', ...patch })
const entry = (patch = {}) => ({ ...draft(), id: 'company-1', updatedAt: '2026-10-22T12:00:00.000Z', ...patch })

function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...nodes(value.props.children)]
}

test('manual comparison round trip retains source links and only trims authored text', () => {
  const checked = model.validateCompetitorDraft(draft({ companyName: '  Example company  ', sourceUrl: 'https://example.org' }))
  assert.equal(checked.valid, true)
  assert.equal(checked.draft.companyName, 'Example company')
  assert.equal(checked.draft.sourceUrl, 'https://example.org/')
  assert.deepEqual(model.readCompetitorComparisons(model.serializeCompetitorComparisons([entry()])), [entry()])
  assert.deepEqual(model.readCompetitorComparisons(null), [])
  assert.notEqual(model.competitorStorageKey('a:b', 'c'), model.competitorStorageKey('a', 'b:c'))
})

test('manual comparisons require a source and explicit overlap/difference; next test is optional', () => {
  assert.equal(model.validateCompetitorDraft(draft({ nextTest: '' })).valid, true)
  for (const field of ['companyName', 'sourceUrl', 'companySummary', 'similarity', 'difference']) {
    assert.ok(model.validateCompetitorDraft(draft({ [field]: ' ' })).errors[field])
  }
  assert.ok(model.validateCompetitorDraft(draft({ companySummary: 'x'.repeat(1001) })).errors.companySummary)
  assert.ok(model.validateCompetitorDraft(draft({ sourceUrl: `https://example.org/${'字'.repeat(300)}` })).errors.sourceUrl)
})

for (const sourceUrl of ['javascript:alert(1)', 'data:text/html,hello', 'file:///tmp/private', '/relative', 'https://name:secret@example.org']) {
  test(`unsafe or credential-bearing manual source is rejected: ${sourceUrl.split(':')[0]}`, () => {
    assert.ok(model.validateCompetitorDraft(draft({ sourceUrl })).errors.sourceUrl)
    assert.throws(() => model.readCompetitorComparisons(model.serializeCompetitorComparisons([entry({ sourceUrl })])))
  })
}

test('corrupt, partial, duplicated, oversized and future-version storage is not silently treated as empty', () => {
  for (const value of [
    '{', 'null', JSON.stringify({ version: 2, entries: [] }), 'x'.repeat(80_001),
    JSON.stringify({ version: 1, entries: [{}] }),
    model.serializeCompetitorComparisons([entry(), entry({ id: 'second' })]),
    model.serializeCompetitorComparisons([entry(), entry({ companyName: 'Different name' })]),
    model.serializeCompetitorComparisons([entry({ updatedAt: 'invalid' })]),
    model.serializeCompetitorComparisons(Array.from({ length: 6 }, (_, i) => entry({ id: String(i), companyName: String(i) }))),
  ]) assert.throws(() => model.readCompetitorComparisons(value))
})

test('CSV download uses shared formula and quote protection for manual notes', () => {
  const csv = model.competitorComparisonsCsv([entry({ companyName: '=DANGER()', similarity: 'A "quote", and a\nnew line', nextTest: '@formula' })])
  assert.match(csv, /"'=DANGER\(\)"/)
  assert.match(csv, /"A ""quote"", and a\nnew line"/)
  assert.match(csv, /"'@formula"/)
  assert.match(csv, /Difference to test/)
})

test('submission workspace scopes the shared saved growth workspace by account and version', () => {
  const { ReportWorkspace } = loadWebSource('components/submissions/submission-report-workspace.tsx')
  const props = { actorId: 'actor-a', branch: { branch_id: 'version-a', branch_name: 'Version A', reports: [], status: 'uploaded' }, selectedReport: null, selectedReportId: null, onReportSelect() {} }
  const panel = input => nodes(ReportWorkspace(input)).find(node => node.type?.name === 'SubmissionGrowthWorkspace')
  assert.equal(panel(props).props.actorId, 'actor-a')
  assert.equal(panel(props).props.versionId, 'version-a')
  assert.notEqual(panel(props).key, panel({ ...props, actorId: 'actor-b' }).key)
  assert.notEqual(panel(props).key, panel({ ...props, branch: { ...props.branch, branch_id: 'version-b' } }).key)
  assert.equal(panel({ ...props, actorId: undefined }), undefined)
})
