import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Actual source functions and React SSR, plus deterministic command doubles.
// No browser, provider, database, live request or React-concurrency simulation.
const noop = () => {}, tick = () => new Promise(resolve => setImmediate(resolve))
const reply = (value, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => value })
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'actions', 'action', 'sidebar', 'detail'].flatMap(key => nodes(value.props[key]))]
}
function associations(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of html.matchAll(/<label[^>]*for="([^"]+)"/g)) assert.ok(ids.includes(id), id)
  for (const [, values] of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) for (const id of values.split(' ')) assert.ok(ids.includes(id), id)
}
const statuses = loadWebSource('lib/research/types.ts').RESEARCH_STATUSES
const counts = () => Object.fromEntries(statuses.map((status, i) => [status, i + 1]))
const experiment = (patch = {}) => ({ experiment_id: 'A/B 1', occurred_on: '2026-10-01', era: 'Full research era', study_slug: 'study-1', activity_type: 'blind_review', name: 'Evidence study', question: 'Does evidence change results?', design: 'Blind comparison', model_summary: 'Recorded provider', sample_summary: 'Four samples', planned_units: 4, completed_units: 2, status: 'partial', key_result: 'Preliminary result only', limitations: 'Not a validated finding', pipeline_repo_path: 'research/pipeline.ts', evidence_repo_path: 'research/evidence.json', tags: [], catalog_record: { method: 'blind' }, publication_id: null, source_commit_sha: '1234567890abcdef', catalog_sha256: 'catalog-checksum', updated_at: '2026-10-01', ...patch })
const artifact = (patch = {}) => ({ artifact_id: 'file / 1', repo_path: 'research/evidence.json', collection_slug: 'study-1', classification: 'dataset', filename: 'evidence.json', extension: 'json', mime_type: 'application/json', preview_kind: 'json', size_bytes: 1024, sha256: 'artifact-checksum', storage_bucket: 'research', storage_path: 'published/evidence.json', is_sensitive: false, metadata: {}, ...patch })
const link = value => ({ role: 'evidence', run_id: null, is_primary: true, display_order: 1, artifact: value })
const publication = () => ({ publication_id: 'publication-snapshot', source_commit_sha: '1234567890abcdef', catalog_sha256: 'catalog-checksum', inventory_sha256: 'inventory-checksum', source_generated_at: '2026-10-01', completed_at: '2026-10-02', artifact_count: 7, uploaded_artifact_count: 3 })
const catalog = (patch = {}) => ({ experiments: [experiment()], total: 21, filteredTotal: 9, offset: 0, limit: 200, summary: { byStatus: counts(), byEra: [{ era: 'Full research era', total: 21, byStatus: counts() }], artifactCount: 7, runCount: 4, linkedArtifactCount: 6 }, facets: { studies: ['study-1'], activityTypes: ['blind_review'], eras: ['Full research era'] }, publication: publication(), ...patch })
const detail = (patch = {}) => ({ experiment: experiment(), runs: [], artifacts: [link(artifact())], publication: publication(), ...patch })
const contracts = loadWebSource('lib/research/catalog-contracts.ts')
const research = loadWebSource('lib/research/client/read-research.ts', { '@/lib/api-client': { authFetch: async () => { throw Error('Unexpected request') } } })

test('research query retains the 200-row server bound and exact encoded filter contract', () => {
  assert.equal(research.researchListUrl('  ', contracts.DEFAULT_FILTERS), '/api/admin/experiments?limit=200')
  assert.equal(research.researchListUrl(' a/b & c ', { status: 'complete_with_caveats', study: 'study / 1', activityType: 'blind_review' }), '/api/admin/experiments?limit=200&q=a%2Fb+%26+c&status=complete_with_caveats&study=study+%2F+1&activity_type=blind_review')
})
test('successful empty research envelopes remain empty, with all six validity states distinct', () => {
  assert.equal(research.validResearchList(catalog()), true)
  assert.equal(research.validResearchList(catalog({ experiments: [], publication: null })), true)
  assert.equal(research.validResearchDetail(detail({ artifacts: [], publication: null })), true)
  for (const status of statuses) assert.equal(research.validResearchList(catalog({ experiments: [experiment({ status })] })), true)
})
for (const value of [null, {}, catalog({ experiments: [null] }), catalog({ total: NaN }), catalog({ summary: {} }), catalog({ facets: {} }), catalog({ publication: {} }), catalog({ experiments: [experiment({ status: 'failed' })] })]) test('research rejects malformed consumed catalog fields: ' + JSON.stringify(value)?.slice(0, 85), () => assert.equal(research.validResearchList(value), false))
for (const value of [null, {}, detail({ runs: [null] }), detail({ artifacts: [{ role: 'evidence', artifact: null }] }), detail({ experiment: experiment({ planned_units: Infinity }) })]) test('research rejects malformed consumed detail fields: ' + JSON.stringify(value)?.slice(0, 85), () => assert.equal(research.validResearchDetail(value), false))
for (const fresh of [false, true]) test('research initial read/cache-bypassing recovery does not mutate publication: ' + fresh, async () => {
  const calls = [], source = loadWebSource('lib/research/client/read-research.ts', { '@/lib/api-client': { authFetch: async (...args) => { calls.push(args); return reply(catalog()) } } })
  assert.deepEqual(await source.readResearch('/api/admin/experiments?limit=200', source.validResearchList, fresh), catalog())
  assert.deepEqual(calls, [['/api/admin/experiments?limit=200', fresh ? { cache: 'no-store' } : undefined]])
})
function researchFixture(fetch, args = ['actor-a', true, '/selection-a', research.validResearchList]) {
  return hookCommandFixture('lib/research/client/use-research-read.ts', 'useResearchRead', args, { '@/lib/api-client': { authFetch: fetch } }, { spreadArguments: true })
}
test('disabled research owner performs no IO, including explicit retry', async () => {
  let calls = 0
  const owner = researchFixture(async () => { calls++; return reply(catalog()) }, [null, false, '/selection-a', research.validResearchList])
  const state = await owner.settle(); state.retry(); await owner.settle(); assert.equal(calls, 0); assert.equal(state.data, null); owner.unmount()
})
for (const failure of ['HTTP', 'JSON', 'network', 'shape']) test('research failed read is unavailable, recovered only by explicit read retry: ' + failure, async () => {
  const calls = [], owner = researchFixture(async (...args) => {
    calls.push(args)
    if (calls.length > 1) return reply(catalog({ experiments: [] }))
    if (failure === 'network') throw Error('Offline')
    if (failure === 'JSON') return { ok: true, json: async () => { throw Error('Invalid JSON') } }
    return reply(failure === 'shape' ? {} : { error: 'Forbidden' }, failure === 'HTTP' ? 403 : 200)
  })
  let state = await owner.settle(); assert.match(state.error, /Could not load/); assert.equal(state.data, null); assert.equal(state.loading, false); assert.equal(calls.length, 1)
  state.retry(); state = await owner.settle(); assert.equal(state.error, ''); assert.deepEqual(state.data.experiments, []); assert.deepEqual(calls[1], ['/selection-a', { cache: 'no-store' }]); owner.unmount()
})
for (const fails of [false, true]) test('research masks actor/selection transitions and A-B-A obsolete completion: ' + fails, async () => {
  const pending = [], owner = researchFixture(() => { const request = deferred(); pending.push(request); return request.promise })
  await owner.settle()
  assert.equal(owner.render(['actor-a', true, '/selection-b', research.validResearchList]).data, null); await owner.settle()
  assert.equal(owner.render(['actor-a', true, '/selection-a', research.validResearchList]).data, null); await owner.settle()
  pending[2].resolve(reply(catalog({ total: 31 }))); await tick(); assert.equal(owner.render().data.total, 31)
  if (fails) pending[0].reject(Error('Old failure'))
  else pending[0].resolve(reply(catalog({ total: 999 })))
  pending[1].resolve(reply(catalog({ total: 998 }))); await tick(); assert.equal(owner.render().data.total, 31); assert.equal(owner.render().error, '')
  assert.equal(owner.render(['actor-b', true, '/selection-a', research.validResearchList]).data, null); owner.unmount()
})
test('research overlapping recovery and unmount ignore stale successes', async () => {
  const requests = [], owner = researchFixture(() => { const request = deferred(); requests.push(request); return request.promise })
  let state = await owner.settle(); state.retry(); state.retry(); await tick()
  requests[2].resolve(reply(catalog({ total: 32 }))); await tick(); state = owner.render(); assert.equal(state.data.total, 32)
  requests[1].resolve(reply(catalog({ total: 100 }))); requests[0].resolve(reply(catalog({ total: 101 }))); await tick(); assert.equal(owner.render().data.total, 32)
  state.retry(); owner.unmount(); requests[3].resolve(reply(catalog({ total: 500 }))); await tick(); assert.equal(owner.render().data, null)
})
test('research catalog controller retains deferred-query/filter/reset policy', async () => {
  const calls = [], owner = hookCommandFixture('lib/research/client/use-research-catalog.ts', 'useResearchCatalog', true, { '@/components/layout/auth-provider': { useAuth: () => ({ user: { id: 'actor-a' }, loading: false }) }, '@/lib/api-client': { authFetch: async (...args) => { calls.push(args); return reply(catalog()) } } })
  let state = await owner.settle(); assert.equal(state.filtersActive, false)
  state.setQuery(' Evidence '); state.setFilters(current => ({ ...current, status: 'invalidated' })); state = await owner.settle()
  assert.equal(state.filtersActive, true); assert.equal(calls.at(-1)[0], '/api/admin/experiments?limit=200&q=Evidence&status=invalidated')
  state.clearFilters(); state = await owner.settle(); assert.equal(state.query, ''); assert.deepEqual(state.filters, contracts.DEFAULT_FILTERS); owner.unmount()
})

function detailFixture(fetch) {
  return hookCommandFixture('lib/research/client/use-research-detail.ts', 'useResearchDetail', ['A/B 1', true], { '@/components/layout/auth-provider': { useAuth: () => ({ user: { id: 'actor-a' }, loading: false }) }, '@/lib/api-client': { authFetch: fetch } }, { spreadArguments: true })
}
test('artifact signing retains exact encoding/no-store and obsolete previews cannot replace newer text', async t => {
  const signed = [], texts = [], calls = [], originalFetch = globalThis.fetch
  globalThis.fetch = url => { texts.push(url); return Promise.resolve({ ok: true, text: async () => '{"proof":0}' }) }; t.after(() => { globalThis.fetch = originalFetch })
  const owner = detailFixture(async (...args) => { calls.push(args); if (args[0].includes('/artifacts/')) { const request = deferred(); signed.push(request); return request.promise } return reply(detail()) })
  let state = await owner.settle(); assert.equal(calls[0][0], '/api/admin/experiments/A%2FB%201')
  const old = state.openPreview(artifact()), latest = state.openPreview(artifact({ artifact_id: 'new', filename: 'new.json' }))
  signed[1].resolve(reply({ url: '/signed/new', filename: 'new.json', previewKind: 'json' })); await latest
  signed[0].resolve(reply({ url: '/signed/old', filename: 'old.json', previewKind: 'json' })); await old
  state = owner.render(); assert.equal(state.preview.artifact.filename, 'new.json'); assert.equal(state.preview.text, '{\n  "proof": 0\n}'); assert.deepEqual(texts, ['/signed/new'])
  assert.deepEqual(calls[1], ['/api/admin/experiments/A%2FB%201/artifacts/file%20%2F%201', { cache: 'no-store' }]); owner.unmount()
})
for (const change of ['close', 'selection', 'retry', 'unmount']) test('artifact text completion is ignored after ' + change, async t => {
  const text = deferred(), originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: true, text: () => text.promise }); t.after(() => { globalThis.fetch = originalFetch })
  const owner = detailFixture(async url => reply(url.includes('/artifacts/') ? { url: '/signed', previewKind: 'text', filename: 'evidence.json' } : detail()))
  let state = await owner.settle(); const pending = state.openPreview(artifact()); await tick(); assert.equal(owner.render().preview.loadingText, true)
  if (change === 'close') owner.render().setPreview(null)
  if (change === 'selection') await owner.settle(['other-study', true])
  if (change === 'retry') { owner.render().retry(); await owner.settle() }
  if (change === 'unmount') owner.unmount()
  text.resolve('obsolete'); await pending; state = owner.render(); assert.ok(!state.preview || state.preview.text !== 'obsolete'); owner.unmount()
})
test('artifact downloads retain signed filename, no-store disposition and temporary-anchor cleanup', async t => {
  const calls = [], actions = [], anchor = { click: () => actions.push('click'), remove: () => actions.push('remove') }, originalDocument = globalThis.document
  globalThis.document = { createElement: tag => { assert.equal(tag, 'a'); return anchor }, body: { appendChild: value => { assert.equal(value, anchor); actions.push('append') } } }; t.after(() => { globalThis.document = originalDocument })
  const owner = detailFixture(async (...args) => { calls.push(args); return reply(args[0].includes('/artifacts/') ? { url: '/signed-download', filename: 'snapshot.json' } : detail()) })
  const state = await owner.settle(); await state.downloadArtifact(artifact()); assert.deepEqual(calls[1], ['/api/admin/experiments/A%2FB%201/artifacts/file%20%2F%201?download=1', { cache: 'no-store' }]); assert.equal(anchor.download, 'snapshot.json'); assert.equal(anchor.rel, 'noopener noreferrer'); assert.deepEqual(actions, ['append', 'click', 'remove']); owner.unmount()
})
const catalogScreen = loadWebSource('components/research/research-catalog-screen.tsx').ResearchCatalogScreen
const detailScreen = loadWebSource('components/research/research-detail-screen.tsx').ResearchDetailScreen
const catalogProps = data => ({ data, query: '', setQuery: noop, filters: contracts.DEFAULT_FILTERS, setFilters: noop, filtersActive: false, clearFilters: noop, error: '' })
const detailProps = (tab, patch = {}) => ({ data: detail(), error: '', setError: noop, tab, setTab: noop, artifactQuery: '', setArtifactQuery: noop, preview: null, setPreview: noop, filteredArtifacts: detail().artifacts, openPreview: noop, downloadArtifact: noop, ...patch })
test('research catalog SSR names filters, chart counterpart, provenance/count scope and completion', () => {
  const html = render(catalogScreen, catalogProps(catalog())); associations(html)
  assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.equal((html.match(/<select\b/g) || []).length, 3)
  for (const text of ['Search experiments', 'Evidence status', 'Study', 'Activity type', 'Complete with caveats', 'Invalidated', 'published catalog', 'Showing 1 returned rows', 'limit 200', 'Full research era', '12345678']) assert.ok(html.includes(text), text)
  assert.match(html, /<caption/); assert.match(html, /scope="row"/); assert.match(html, /role="region" aria-label="Experiment directory" tabindex="0"/); assert.match(html, /aria-valuenow="50"/); assert.match(html, /A%2FB%201/); assert.doesNotMatch(html, /<main|<a[^>]*><button/)
})
test('research empty catalog is genuine successful empty, not unavailable or fabricated findings', () => {
  const html = render(catalogScreen, catalogProps(catalog({ experiments: [], filteredTotal: 0, publication: null })))
  assert.match(html, /No experiments match/); assert.match(html, /Not published/); assert.doesNotMatch(html, /Research data unavailable/)
})
for (const tab of ['overview', 'runs', 'artifacts', 'provenance']) test('research detail SSR preserves separate ' + tab + ' view and selected state', () => {
  const html = render(detailScreen, detailProps(tab)); associations(html); assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1); assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /Review the limitation and provenance before using the result/)
  if (tab === 'overview') assert.match(html, /Not a validated finding/)
  assert.ok(html.includes({ overview: 'What was tested', runs: 'No structured run manifest', artifacts: 'Filter experiment artifacts', provenance: 'Publication snapshot' }[tab]))
  if (tab === 'provenance') { assert.match(html, /not a live view of uncommitted/); assert.match(html, /research\/pipeline.ts/); assert.match(html, /inventory-ch/) }
})
test('research HTML artifact stays sandboxed; indexed-only artifacts get no access commands', () => {
  const html = render(detailScreen, detailProps('artifacts', { filteredArtifacts: [link(artifact({ storage_path: null }))], preview: { artifact: artifact({ filename: 'snapshot.html' }), signed: { url: '/signed-html', previewKind: 'html' }, text: null, loadingText: false, error: null } }))
  assert.match(html, /sandbox=""/); assert.match(html, /title="snapshot.html"/); assert.match(html, /Indexed only/); assert.doesNotMatch(html, /aria-label="Download evidence.json"/)
})

const profile = (id = 'venture-pitch-review') => ({ profile_id: id, name: id, source_type: id === 'venture-pitch-review' ? 'system' : 'custom', judge_selection: 'manual', default_system_judge_ids: [], default_custom_judge_ids: [], rubric_version_id: null, prompt_version_id: null })
const profiles = (rows = [profile(), profile('custom')]) => ({ profiles: rows, rubrics: [], prompts: [], systemJudges: [], customJudges: [] })
function playgroundFixture(fetch, actor = { user: { id: 'actor-a' }, loading: false }) { return hookCommandFixture('lib/profiles/client/use-profile-playground.ts', 'useProfilePlayground', true, { '@/components/layout/auth-provider': { useAuth: () => actor }, '@/lib/api-client': { authFetch: fetch } }) }
test('playground distinguishes read failure from genuine empty and uses explicit no-store retry only', async () => {
  const calls = [], owner = playgroundFixture(async (...args) => { calls.push(args); return calls.length === 1 ? reply({ error: 'Unavailable' }, 500) : reply(profiles([])) })
  let state = await owner.settle(); assert.match(state.error, /Could not load profiles/); assert.equal(state.payload, null); state.retry(); state = await owner.settle()
  assert.equal(state.error, ''); assert.deepEqual(state.payload.profiles, []); assert.equal(state.profileState, null); assert.equal(calls.length, 2); assert.equal(calls[1][1].cache, 'no-store'); assert.ok(calls.every(([url, init]) => url === '/api/user/evaluation-profiles' && (!init?.method || init.method === 'GET'))); owner.unmount()
})
for (const rows of [[profile('custom')], [profile('custom'), profile()], []]) test('playground default selection preserves system/first/empty policy: ' + rows.map(row => row.profile_id).join(','), async () => {
  const owner = playgroundFixture(async () => reply(profiles(rows))), state = await owner.settle()
  assert.equal(state.selectedProfile?.profile_id ?? null, rows.find(row => row.source_type === 'system')?.profile_id || rows[0]?.profile_id || null); owner.unmount()
})
test('approved playground patch remains local, reset and A-B-A reject old approval callbacks', async () => {
  const calls = [], owner = playgroundFixture(async (...args) => { calls.push(args); return reply(profiles()) })
  const old = await owner.settle(); old.applyAssistantPatch({ name: 'Sandbox only' }, 'update_profile_details'); let state = owner.render(); assert.equal(state.profileState.name, 'Sandbox only'); assert.deepEqual(state.appliedTools, ['update_profile_details'])
  state.resetSandbox(); state = owner.render(); old.applyAssistantPatch({ name: 'Obsolete reset approval' }); assert.equal(owner.render().profileState.name, 'venture-pitch-review')
  const beforeSwitch = owner.render(); beforeSwitch.routeSelectedProfile('custom'); state = owner.render(); state.routeSelectedProfile('venture-pitch-review'); owner.render(); beforeSwitch.applyAssistantPatch({ name: 'Obsolete A-B-A approval' }); assert.equal(owner.render().profileState.name, 'venture-pitch-review')
  assert.equal(calls.length, 1); assert.equal(calls[0][0], '/api/user/evaluation-profiles'); assert.equal(profiles().profiles[0].name, 'venture-pitch-review'); owner.unmount()
})
test('playground actor transitions mask data and obsolete read success, including A-B-A', async () => {
  const actor = { user: { id: 'actor-a' }, loading: false }, requests = [], owner = playgroundFixture(() => { const request = deferred(); requests.push(request); return request.promise }, actor)
  await owner.settle(); actor.user.id = 'actor-b'; assert.equal(owner.render().payload, null); await owner.settle(); actor.user.id = 'actor-a'; assert.equal(owner.render().profileState, null); await owner.settle()
  requests[2].resolve(reply(profiles([profile('current')]))); await tick(); assert.equal(owner.render().profileState.name, 'current')
  requests[0].resolve(reply(profiles([profile('old')]))); requests[1].reject(Error('Old failure')); await tick(); assert.equal(owner.render().profileState.name, 'current'); assert.equal(owner.render().error, ''); owner.unmount()
})
test('playground stale patch cannot apply while required profile read is being retried', async () => {
  const request = deferred(); let calls = 0
  const owner = playgroundFixture(async () => ++calls === 1 ? reply(profiles()) : request.promise)
  const old = await owner.settle(); old.retry(); const retrying = owner.render(); assert.equal(retrying.profileState, null); retrying.applyAssistantPatch({ name: 'Should not apply' }); old.applyAssistantPatch({ name: 'Also obsolete' })
  request.resolve(reply(profiles())); await tick(); const fresh = owner.render(); old.applyAssistantPatch({ name: 'Old same-profile approval' }); assert.equal(owner.render().profileState.name, 'venture-pitch-review'); assert.equal(fresh.error, ''); owner.unmount()
})
test('Scout drawer uses common named native modality and existing Escape close contract', () => {
  const { ScoutDrawer } = loadWebSource('components/assistant/scout-drawer.tsx')
  const html = render(ScoutDrawer, { label: 'Profile sandbox assistant', onClose: noop, children: React.createElement('button', {}, 'Inside') })
  assert.match(html, /<dialog[^>]*aria-modal="true"/); assert.match(html, /aria-label="Profile sandbox assistant"/); assert.match(html, /data-variant="drawer"/); assert.doesNotMatch(html, /<dialog[^>]*\sopen(?:=|\s|>)/)
  let closed = 0, prevented = 0
  const dialog = hookCommandFixture('components/ui/dialog.tsx', 'Dialog', { label: 'Drawer', variant: 'drawer', onClose: () => closed++, children: null }).render()
  dialog.props.onCancel({ preventDefault: () => prevented++ }); assert.equal(closed, 1); assert.equal(prevented, 1)
})
const approval = status => ({ id: 'approval-1', title: 'Rename profile', summary: 'Requires user approval', status, toolCall: { name: 'update_profile_details', arguments: { name: 'Proposed' } } })
for (const status of ['pending', 'approved', 'rejected', 'edited']) test('assistant approval controls retain status-dependent accept/reject/revise policy: ' + status, () => {
  const { ApprovalCard } = loadWebSource('components/assistant/approvals/approval-card.tsx'), calls = [], request = approval(status)
  const tree = ApprovalCard({ request, onApprove: value => calls.push(['accept', value]), onReject: value => calls.push(['reject', value]), onRevise: value => calls.push(['revise', value]) })
  const buttons = nodes(tree).filter(node => node.type?.name === 'Button'); assert.equal(buttons.length, 3)
  assert.equal(buttons[0].props.disabled, status !== 'pending'); assert.equal(buttons[1].props.disabled, status === 'approved'); assert.equal(buttons[2].props.disabled, status !== 'pending')
  buttons.forEach(button => button.props.onClick()); assert.deepEqual(calls.map(([kind]) => kind), ['reject', 'revise', 'accept']); assert.ok(calls.every(([, value]) => value === request))
})
test('Scout panel SSR names composer, preserves messages/attachments, and sends no IO', () => {
  const { ScoutPanel } = loadWebSource('components/assistant/scout-panel.tsx')
  const html = render(ScoutPanel, { title: 'Profile assistant', subtitle: 'Draft only', messages: [{ id: 'message-1', role: 'user', content: 'Evidence question', attachments: [] }], input: 'Draft question', attachedFiles: [], running: true, canSend: false, inputRef: { current: null }, fileInputRef: { current: null }, messagesEndRef: { current: null }, onClose: noop, onInputChange: noop, onSubmit: noop, onAttachFiles: noop, onRemoveFile: noop, onReset: noop, onApprove: noop, onReject: noop, onRevise: noop, emptyState: null })
  assert.match(html, /Evidence question/); assert.match(html, /aria-label="Message to Scout"/); assert.match(html, /aria-label="Send message"/); assert.match(html, /role="status"/); assert.match(html, /disabled/)
})

const labModel = loadWebSource('lib/evaluation/labs/gemini-lab-model.ts')
const row = (rubric_id, overall_score, patch = {}) => ({ file: 'deck.pdf', rubric_id, rubric_name: rubric_id, judge_id: 'LIVE_EARLY_VISION', judge_name: 'Recorded judge', overall_score, strengths: ['Evidence'], concerns: ['Risk'], recommendations: ['Verify'], ...patch })
const labResult = rows => ({ ok: true, file_name: 'deck.pdf', model: 'recorded', run_mode: 'fast', duration_ms: 1500, rows, summary: { valid_count: rows.filter(row => !row.error).length, error_count: rows.filter(row => row.error).length }, by_rubric: [], by_judge: [] })
test('Gemini preview retains report IDs, 100-point rubric scales, vote threshold and error feedback', () => {
  const result = labResult([row('narrative_emotion', 80), row('investor_readiness', 60), row('risk_execution', undefined, { error: 'Provider failed' })])
  const branch = labModel.buildProductionPreviewBranch(result), report = branch.reports[0]
  assert.equal(branch.branch_id, 'gemini-production-preview'); assert.equal(report.evaluation_id, 'gemini-production-preview-LIVE_EARLY_VISION'); assert.equal(report.overall_score, 70); assert.equal(report.pass_fail, true); assert.equal(report.recommend_vote, 'Y'); assert.equal(report.metrics_config[0].id, 'investor_readiness'); assert.equal(report.metrics_config[0].weight, 33.3); assert.ok(report.metrics_config.every(metric => metric.min_score === 0 && metric.max_score === 100 && metric.score_step === 0.1)); assert.deepEqual(report.criterion_scores, { investor_readiness: 60, narrative_emotion: 80 }); assert.match(report.feedback_cons, /Provider failed/); assert.equal(branch.latest_report, report)
  assert.equal(labModel.buildProductionPreviewBranch(labResult([row('investor_readiness', 69.9)])).reports[0].recommend_vote, 'N'); assert.equal(labModel.buildProductionPreviewBranch(labResult([row('investor_readiness', undefined, { error: 'Offline' })])).status, 'failed')
})
test('Gemini format/average helpers retain original numeric policies and semantic tones', () => {
  assert.equal(labModel.averageScore([row('a', 0), row('b', 100), row('c', undefined)]), 50); assert.equal(labModel.averageScore([]), null); assert.equal(labModel.formatDuration(61000), '1m 1s'); assert.equal(labModel.formatDuration(Infinity), '0s'); assert.equal(labModel.formatScore(0), '0.0'); assert.equal(labModel.formatScore(undefined), 'N/A')
  assert.match(labModel.toneForScore(80), /success/); assert.match(labModel.toneForScore(70), /secondary/); assert.match(labModel.toneForScore(50), /warning/); assert.match(labModel.toneForScore(undefined), /destructive/)
})
function geminiFixture(fetch, messages = []) { return hookCommandFixture('lib/evaluation/labs/client/use-gemini-lab.ts', 'useGeminiLab', undefined, { '@/lib/api-client': { authFetch: fetch }, sonner: { toast: { error: value => messages.push(value), success: value => messages.push(value) } } }) }
test('Gemini initial/full/fast selections and toggles retain the 5x10 and 3x3 matrix', () => {
  const owner = geminiFixture(async () => { throw Error('Unexpected request') }); let state = owner.render(); assert.equal(state.plannedCells, 50); state.selectFastCheck(); state = owner.render(); assert.equal(state.plannedCells, 9); assert.deepEqual(state.selectedRubrics, ['investor_readiness', 'narrative_emotion', 'visual_deck_quality']); state.toggleJudge('LIVE_EARLY_VISION'); assert.equal(owner.render().plannedCells, 6); state.selectFullPanel(); assert.equal(owner.render().plannedCells, 50)
})
test('Gemini run retains exact multipart endpoint/fields/model fallback, never auto-runs or retries', async () => {
  const calls = [], result = labResult([row('investor_readiness', 82)]), owner = geminiFixture(async (...args) => { calls.push(args); return reply(result) })
  let state = owner.render(); assert.equal(calls.length, 0); state.handleFileChange({ target: { files: [new File(['%PDF'], 'deck.pdf', { type: 'application/pdf' })] } }); state.setModel('  '); state.selectFastCheck(); state = owner.render(); await state.runLab(); state = owner.render()
  assert.equal(calls.length, 1); const [url, init] = calls[0]; assert.equal(url, '/api/dev/gemini-direct-pdf-lab'); assert.equal(init.method, 'POST'); assert.deepEqual([...init.body.keys()], ['file', 'model', 'run_mode', 'rubric_ids', 'judge_ids']); assert.equal(init.body.get('file').name, 'deck.pdf'); assert.equal(init.body.get('model'), 'gemini-3-flash-preview'); assert.equal(init.body.get('run_mode'), 'fast'); assert.deepEqual(JSON.parse(init.body.get('rubric_ids')), state.selectedRubrics); assert.equal(state.running, false); assert.equal(state.result, result); assert.equal(state.effectiveActiveJudgeId, 'LIVE_EARLY_VISION')
})
test('Gemini missing-file/empty-matrix guards and HTTP failure do not retry a mutation', async () => {
  const calls = [], messages = [], owner = geminiFixture(async (...args) => { calls.push(args); return reply({ error: 'Provider unavailable' }, 503) }, messages)
  await owner.render().runLab(); assert.equal(calls.length, 0); assert.match(messages[0], /Choose a PDF/)
  owner.render().handleFileChange({ target: { files: [new File(['%PDF'], 'deck.pdf')] } }); let state = owner.render(); await state.runLab(); state = owner.render(); assert.equal(calls.length, 1); assert.equal(state.error, 'Provider unavailable'); assert.equal(state.running, false); assert.equal(state.result, null)
  state.selectedRubrics.forEach(state.toggleRubric); await owner.render().runLab(); assert.equal(calls.length, 1); assert.match(messages.at(-1), /at least one rubric/)
})
const manual = loadWebSource('lib/evaluation-agent/manual-architecture-test.ts')
function qualityFixture(messages = []) { return hookCommandFixture('lib/evaluation/labs/client/use-quality-lab.ts', 'useQualityLab', undefined, { sonner: { toast: { error: value => messages.push(value), success: value => messages.push(value) } } }) }
test('quality fixtures/draft/manual-run/reset retain the actual offline architecture projection', () => {
  const owner = qualityFixture(); let state = owner.render(); assert.deepEqual(state.result, manual.runManualArchitectureTest(manual.MANUAL_TEST_FIXTURES[0].text)); const original = state.result; state.setDraft('New evidence '.repeat(20)); state = owner.render(); assert.equal(state.result, original); state.runTest(); state = owner.render(); assert.deepEqual(state.result, manual.runManualArchitectureTest('New evidence '.repeat(20).trim())); assert.equal(state.selectedFixtureId, ''); state.reset(); state = owner.render(); assert.equal(state.selectedFixtureId, manual.MANUAL_TEST_FIXTURES[0].id)
})
for (const succeeds of [true, false]) test('quality live command preserves minimum length/provider/judge-count and explicit-run-only semantics: ' + succeeds, async t => {
  const calls = [], originalFetch = globalThis.fetch; globalThis.fetch = async (...args) => { calls.push(args); return reply(succeeds ? { mean: 72, reviewers: [] } : { error: 'Provider failed' }, succeeds ? 200 : 502) }; t.after(() => { globalThis.fetch = originalFetch })
  const owner = qualityFixture(); owner.render().setDraft('Too short'); await owner.render().runLiveCalibrated(); assert.equal(calls.length, 0); const text = 'Grounded evidence '.repeat(10); owner.render().setDraft('  ' + text + '  '); await owner.render().runLiveCalibrated(); const state = owner.render(); assert.equal(calls.length, 1); assert.equal(calls[0][0], '/api/dev/calibrated-evaluation'); assert.equal(calls[0][1].method, 'POST'); assert.deepEqual(JSON.parse(calls[0][1].body), { text: text.trim(), provider: 'openai-gpt-oss-120b', judge_count: 4 }); assert.equal(state.liveStatus, succeeds ? 'ready' : 'error'); assert.equal(state.liveError, succeeds ? '' : 'Provider failed'); assert.equal(state.liveResult?.mean ?? null, succeeds ? 72 : null)
})
test('lab SSR retains shared frames, labelled inputs and named selected samples/options', () => {
  const { QualityLabScreen } = loadWebSource('components/admin/labs/quality-lab-screen.tsx'), quality = qualityFixture().render(); const html = render(QualityLabScreen, quality); associations(html); assert.match(html, /trieval-page-frame/); assert.match(html, /aria-label="Manual evaluation pitch text"/); assert.match(html, /aria-pressed="true"/)
  const { GeminiLabScreen } = loadWebSource('components/admin/labs/gemini-lab-screen.tsx'), gemini = geminiFixture(async () => { throw Error('Unexpected request') }).render(); const pdfHtml = render(GeminiLabScreen, gemini); associations(pdfHtml); assert.equal((pdfHtml.match(/aria-pressed="true"/g) || []).length, 16); assert.match(pdfHtml, /for="deck-file"/); assert.match(pdfHtml, /for="gemini-model"/); assert.match(pdfHtml, /50/)
})
test('dormant team criterion forms label each field/delete action and preserve command patches', () => {
  const metric = { id: 'criterion', name: 'Evidence', weight: 100, subcriteria: [{ id: 'sub', name: 'Proof', description: 'Visible proof', weight: 30 }], score_anchors: [{ score: 5, label: 'Some', description: 'Partial evidence' }], calibration_examples: [{ id: 'example', label: 'Example', score: 5, summary: 'Summary', evidence: 'Evidence', notes: 'Notes' }] }
  const { TeamCriterionSubcriteria } = loadWebSource('components/teams/settings/team-criterion-subcriteria.tsx'), { TeamCriterionCalibration } = loadWebSource('components/teams/settings/team-criterion-calibration.tsx')
  const calls = [], props = { selectedMetric: metric, addSubcriterion: noop, updateSubcriterion: (...args) => calls.push(args), deleteSubcriterion: noop }
  const html = render(TeamCriterionSubcriteria, props); assert.match(html, /aria-label="Subcriterion 1 name"/); assert.match(html, /aria-label="Subcriterion 1 weight"/); assert.match(html, /aria-label="Delete subcriterion 1"/)
  const inputs = nodes(TeamCriterionSubcriteria(props)).filter(node => node.type?.name === 'Input'); inputs[0].props.onChange({ target: { value: 'New proof' } }); inputs[2].props.onChange({ target: { value: '' } }); assert.deepEqual(calls, [[0, { name: 'New proof' }], [0, { weight: undefined }]])
  const calibrationHtml = render(TeamCriterionCalibration, { selectedMetric: metric, addScoreAnchor: noop, updateScoreAnchor: noop, deleteScoreAnchor: noop, addCalibrationExample: noop, updateCalibrationExample: noop, deleteCalibrationExample: noop }); assert.equal((calibrationHtml.match(/aria-label="(?:Score anchor|Calibration example|Delete score anchor|Delete calibration example)/g) || []).length, 10)
})
test('Drive picker adopts native modality and preserves browse/resolve selection contracts', async () => {
  const calls = [], confirmations = [], folder = { id: 'root', name: 'Shared', kind: 'folder', mime_type: 'folder', url: '/drive/root', size_bytes: 0 }, file = { id: 'pdf', name: 'Pitch.pdf', kind: 'file', mime_type: 'application/pdf', size_bytes: 10, url: '/drive/pdf' }
  const owner = hookCommandFixture('components/submissions/google-drive-browser.tsx', 'GoogleDriveBrowser', { initialUrl: '/drive/root', onClose: noop, onConfirm: value => confirmations.push(value) }, { '@/lib/api-client': { authFetch: async (...args) => { calls.push(args); return reply(JSON.parse(args[1].body).action === 'browse' ? { folder, items: [file] } : { files: [file] }) } } })
  let tree = await owner.settle(); assert.equal(tree.type.name, 'Dialog'); assert.equal(tree.props.label, 'Choose Google Drive PDFs'); assert.deepEqual(JSON.parse(calls[0][1].body), { action: 'browse', url: '/drive/root' })
  const checkbox = nodes(tree).find(node => node.type === 'input' && node.props.type === 'checkbox' && node.props.checked === false && node.props['aria-label']?.includes('Pitch')) || nodes(tree).filter(node => node.type === 'input' && node.props.type === 'checkbox').at(-1)
  assert.ok(checkbox); checkbox.props.onChange(); tree = owner.render(); const add = nodes(tree).find(node => node.type?.name === 'Button' && node.props.disabled === false && String(node.props.children).includes('Add selected PDFs')) || nodes(tree).filter(node => node.type?.name === 'Button' && node.props.disabled === false).at(-1)
  assert.ok(add); add.props.onClick(); await tick(); assert.equal(calls[1][0], '/api/user/drive-browse'); assert.deepEqual(JSON.parse(calls[1][1].body), { action: 'resolve', selections: [{ id: 'pdf', kind: 'file', name: 'Pitch.pdf', mime_type: 'application/pdf', size_bytes: 10 }] }); assert.deepEqual(confirmations, [[file]]); owner.unmount()
})
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]) }
test('whole source inventory has no feature-native buttons, fake dialogs or duplicated six-digit UI palettes', () => {
  const source = path.resolve('src'), all = files(source)
  assert.equal(all.filter(file => /\/app\/.*\/page\.tsx$/.test(file) || file === path.join(source, 'app/page.tsx')).length, 48)
  for (const file of all.filter(file => file.endsWith('.tsx') && !file.includes('/components/ui/'))) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /<button\b|role="dialog"|(?:bg|text|border)-\[#[a-fA-F0-9]{6}\]/, file)
  }
})
test('new research/lab/playground screens have type-only controller dependencies and no IO ownership', () => {
  for (const file of ['components/research/research-catalog-screen.tsx', 'components/research/research-detail-screen.tsx', 'components/admin/labs/gemini-lab-screen.tsx', 'components/admin/labs/quality-lab-screen.tsx', 'components/admin/labs/fact-judge-lab-screen.tsx', 'components/assistant/surfaces/profile-editor/profile-playground-screen.tsx']) {
    const source = readFileSync(path.join('src', file), 'utf8'); assert.doesNotMatch(source, /authFetch|\bfetch\(|supabase|from ['"]@\/lib\/.+\/client\/read-/); assert.match(source, /import type.*use(?:Research|Gemini|Quality|Profile|FactJudge)/, file)
  }
})

test('actual stylesheet generates pane-sized grids, semantic tones, wrapping card buttons and native control focus', async () => {
  const webRoot = process.cwd(), appRoot = path.join(webRoot, 'src/app')
  const compiler = await compile(readFileSync(path.join(appRoot, 'globals.css'), 'utf8'), {
    base: appRoot,
    loadStylesheet: async (id, base) => {
      let file
      if (id.startsWith('.')) file = path.resolve(base, id)
      else if (id === 'tailwindcss') file = path.join(webRoot, 'node_modules/tailwindcss/index.css')
      else if (id === 'tw-animate-css') {
        const directory = path.join(webRoot, 'node_modules/tw-animate-css')
        file = path.resolve(directory, JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')).exports['.'].style)
      } else throw Error('Unexpected stylesheet dependency: ' + id)
      return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') }
    },
  })
  const css = compiler.build(['@container', '@5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]', '@4xl:grid-cols-[minmax(0,0.5fr)_minmax(0,1.5fr)]', 'inline-block', 'whitespace-normal', 'min-w-0', 'bg-danger-surface', 'text-success', 'bg-secondary', 'focus-visible:ring-ring', 'accent-primary'])
  assert.match(css, /container-type: inline-size/); assert.match(css, /@container \(width >= 64rem\)/); assert.match(css, /minmax\(0,\s*0.7fr\) minmax\(0,\s*1.3fr\)/); assert.match(css, /display: inline-block/); assert.match(css, /white-space: normal/); assert.match(css, /accent-color: var\(--primary\)/); assert.match(css, /var\(--danger-surface\)/); assert.match(css, /var\(--ring\)/)
})
