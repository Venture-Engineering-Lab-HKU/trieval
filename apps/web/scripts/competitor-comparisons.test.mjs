import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Browser storage and command doubles only. No source URL, API, provider,
// database or browser is contacted by this suite.
const model = loadWebSource('lib/workspace/submissions/competitor-comparison.ts')
const hookPath = 'lib/workspace/submissions/client/use-competitor-comparisons.ts'
const componentPath = 'components/submissions/competitor-comparisons.tsx'
const hookModule = '@/lib/workspace/submissions/client/use-competitor-comparisons'
const draft = (patch = {}) => ({ companyName: 'Example company', sourceUrl: 'https://example.org/product', companySummary: 'A manually entered product description.', similarity: 'Serves a similar customer.', difference: 'We propose a different delivery method.', nextTest: 'Ask customers which approach fits their workflow.', ...patch })
const entry = (patch = {}) => ({ ...draft(), id: 'company-1', updatedAt: '2026-10-22T12:00:00.000Z', ...patch })

function storageFixture() {
  const values = new Map(), writes = []
  let failRead = false, failWrite = false
  return {
    values, writes,
    set failRead(value) { failRead = value },
    set failWrite(value) { failWrite = value },
    getItem(key) { if (failRead) throw new Error('Read denied'); return values.get(key) ?? null },
    setItem(key, value) { if (failWrite) throw new Error('Quota exceeded'); writes.push([key, value]); values.set(key, value) },
  }
}
function hookFixture(storage, scope = {}) {
  return hookCommandFixture(hookPath, 'useCompetitorComparisons', { actorId: 'actor-a', versionId: 'version-a', storage, ...scope })
}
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

test('manual add, edit, remove and reload persist only under the current account/version key', async t => {
  const storage = storageFixture(), f = hookFixture(storage)
  t.after(() => f.unmount())
  let state = await f.settle()
  assert.equal(state.ready, true)
  assert.equal(state.save(draft()).ok, true)
  state = f.render()
  assert.equal(state.entries.length, 1)
  const id = state.entries[0].id
  assert.equal(state.save(draft({ difference: 'Updated difference.' }), id).ok, true)
  state = f.render()
  assert.equal(state.entries[0].difference, 'Updated difference.')
  assert.equal(storage.writes.length, 2)
  assert.ok(storage.writes.every(([key]) => key === model.competitorStorageKey('actor-a', 'version-a')))
  const reloaded = hookFixture(storage)
  t.after(() => reloaded.unmount())
  assert.equal((await reloaded.settle()).entries[0].difference, 'Updated difference.')
  assert.equal(state.remove(id).ok, true)
  assert.deepEqual(f.render().entries, [])
  assert.deepEqual(model.readCompetitorComparisons(storage.getItem(model.competitorStorageKey('actor-a', 'version-a'))), [])
})

test('account/version changes mask old notes immediately and reject stale callbacks', async t => {
  const storage = storageFixture(), f = hookFixture(storage)
  t.after(() => f.unmount())
  const old = await f.settle()
  assert.equal(old.save(draft()).ok, true)
  const scopeB = { actorId: 'actor-b', versionId: 'version-a', storage }
  const changed = f.render(scopeB)
  assert.deepEqual(changed.entries, [])
  assert.equal(changed.ready, false)
  assert.equal(old.save(draft({ companyName: 'Stale save' })).ok, false)
  assert.equal(storage.writes.length, 1)
  const actorB = await f.settle()
  assert.deepEqual(actorB.entries, [])
  assert.equal(actorB.save(draft({ companyName: 'Actor B' })).ok, true)
  assert.deepEqual(f.render({ actorId: 'actor-b', versionId: 'version-b', storage }).entries, [])
  assert.deepEqual((await f.settle()).entries, [])
  assert.equal((await f.settle({ actorId: 'actor-a', versionId: 'version-a', storage })).entries[0].companyName, 'Example company')
  assert.equal(old.save(draft({ companyName: 'Stale A-B-A save' })).ok, false)
  const latest = f.render()
  f.unmount()
  assert.equal(latest.save(draft({ companyName: 'After unmount' })).ok, false)
})

test('read failures and corrupt storage block writes until an explicit successful reload', async t => {
  const storage = storageFixture(), key = model.competitorStorageKey('actor-a', 'version-a')
  storage.values.set(key, '{')
  const f = hookFixture(storage)
  t.after(() => f.unmount())
  let state = await f.settle()
  assert.equal(state.ready, false)
  assert.match(state.error, /Nothing has been overwritten/)
  assert.equal(state.save(draft()).ok, false)
  assert.equal(storage.writes.length, 0)
  storage.values.set(key, model.serializeCompetitorComparisons([entry()]))
  storage.failRead = true
  state.reloadSaved()
  state = await f.settle()
  assert.equal(state.ready, false)
  storage.failRead = false
  state.reloadSaved()
  state = await f.settle()
  assert.equal(state.ready, true)
  assert.equal(state.entries.length, 1)
})

test('failed saves/removals retain prior notes and permit retry; rapid duplicate submissions do not duplicate records', async t => {
  const storage = storageFixture(), f = hookFixture(storage)
  t.after(() => f.unmount())
  const state = await f.settle()
  storage.failWrite = true
  assert.equal(state.save(draft()).ok, false)
  assert.deepEqual(f.render().entries, [])
  storage.failWrite = false
  assert.equal(state.save(draft()).ok, true)
  assert.equal(state.save(draft()).ok, false)
  assert.equal(f.render().entries.length, 1)
  storage.failWrite = true
  assert.equal(f.render().remove(f.render().entries[0].id).ok, false)
  assert.equal(f.render().entries.length, 1)
})

test('another tab cannot be silently overwritten; reloading permits an explicit merge by the user', async t => {
  const storage = storageFixture(), f = hookFixture(storage)
  t.after(() => f.unmount())
  let state = await f.settle()
  const key = model.competitorStorageKey('actor-a', 'version-a')
  const external = model.serializeCompetitorComparisons([entry()])
  storage.values.set(key, external)
  assert.equal(state.save(draft({ companyName: 'My draft' })).ok, false)
  state = f.render()
  assert.equal(state.conflict, true)
  assert.equal(storage.getItem(key), external)
  state.reloadSaved()
  state = await f.settle()
  assert.equal(state.save(draft({ companyName: 'My draft' })).ok, true)
  assert.equal(f.render().entries.length, 2)
})

test('five-company limit and duplicate names are enforced without truncating saved work', async t => {
  const storage = storageFixture(), f = hookFixture(storage)
  t.after(() => f.unmount())
  const state = await f.settle()
  for (let i = 0; i < 5; i++) assert.equal(state.save(draft({ companyName: `Company ${i}` })).ok, true)
  assert.equal(state.save(draft({ companyName: 'Company 5' })).ok, false)
  assert.equal(state.save(draft({ companyName: ' COMPANY 0 ' })).ok, false)
  assert.equal(f.render().entries.length, 5)
  assert.equal(storage.writes.length, 5)
})

function viewState(patch = {}) {
  return { entries: [], ready: true, loading: false, error: null, conflict: false, save: () => ({ ok: true }), remove: () => ({ ok: true }), reloadSaved() {}, ...patch }
}

test('comparison table labels manual/local notes, escapes text, and shows source/overlap/difference/test without changing scores', () => {
  const { CompetitorComparisons } = loadWebSource(componentPath, { [hookModule]: { useCompetitorComparisons: () => viewState({ entries: [entry({ companyName: '<script>name</script>' })] }) } })
  const markup = renderToStaticMarkup(React.createElement(CompetitorComparisons, { actorId: 'a', versionId: 'v' }))
  assert.match(markup, /not shared with your team or used in AI scores/)
  assert.match(markup, /&lt;script&gt;name&lt;\/script&gt;/)
  assert.match(markup, /href="https:\/\/example.org\/product"/)
  assert.match(markup, /rel="noopener noreferrer"/)
  for (const text of ['Similarity', 'Difference to test', 'Next test', 'Download CSV', 'Edit', 'Remove']) assert.ok(markup.includes(text))
  assert.match(markup, /scope="col"/)
  assert.match(markup, /role="region"/)
})

test('comparison dialog keeps a failed draft open and closes only on successful save', () => {
  let accept = false, received
  const state = viewState({ save(value) { received = value; return accept ? { ok: true } : { ok: false, error: 'Save failed' } } })
  const f = hookCommandFixture(componentPath, 'CompetitorComparisons', { actorId: 'a', versionId: 'v' }, { [hookModule]: { useCompetitorComparisons: () => state } })
  const find = (predicate) => nodes(f.render()).find(predicate)
  find((node) => node.props.children === 'Add competitor').props.onClick()
  for (const [label, value] of [['Company name', 'Draft company'], ['What is your proposed difference?', 'My difference']]) {
    const field = find((node) => node.type?.name === 'Field' && node.props.label === label)
    field.props.children({ id: 'test' }).props.onChange({ target: { value } })
  }
  find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(received.companyName, 'Draft company')
  assert.equal(received.difference, 'My difference')
  assert.ok(find((node) => node.props.role === 'alert' && node.props.children === 'Save failed'))
  accept = true
  find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(find((node) => node.type === 'form'), undefined)
  f.unmount()
})

test('submission workspace passes account/version context and remounts comparison drafts when either changes', () => {
  const { ReportWorkspace } = loadWebSource('components/submissions/submission-report-workspace.tsx')
  const props = { actorId: 'actor-a', branch: { branch_id: 'version-a', branch_name: 'Version A', reports: [], status: 'uploaded' }, selectedReport: null, selectedReportId: null, onReportSelect() {} }
  const panel = (input) => nodes(ReportWorkspace(input)).find((node) => node.type?.name === 'CompetitorComparisons')
  assert.equal(panel(props).props.actorId, 'actor-a')
  assert.equal(panel(props).props.versionId, 'version-a')
  assert.notEqual(panel(props).key, panel({ ...props, actorId: 'actor-b' }).key)
  assert.notEqual(panel(props).key, panel({ ...props, branch: { ...props.branch, branch_id: 'version-b' } }).key)
  assert.equal(panel({ ...props, actorId: undefined }), undefined)
})
