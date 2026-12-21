import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real React SSR for semantics; explicit hook scheduler for actual route commands.
// Neither proves browser modality, live authorization, scoring jobs or transactions.
const root = path.resolve(import.meta.dirname, '..')
const source = file => readFileSync(path.join(root, 'src', file), 'utf8')
const noop = () => {}
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const response = (body, ok = true) => ({ ok, json: async () => body })
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  // Expand this hook-free feature view only; this is not a React renderer.
  if (value.type?.name === 'HumanAssignmentForm' || value.type?.name === 'ReviewRequestDetail' || value.type?.name === 'ScoreStepper') return [value, ...nodes(value.type(value.props))]
  return [value, ...['children', 'action', 'actions', 'metadata', 'eyebrow', 'assignmentForm'].flatMap(key => nodes(value.props[key]))]
}
function text(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(text).join('')
  if (React.isValidElement(value)) return text(value.props.children)
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}
const find = (tree, name) => nodes(tree).find(node => node.type?.name === name)
function action(tree, label) {
  const node = nodes(tree).find(node => node.props.onClick && text(node) === label)
  assert.ok(node, 'Missing action: ' + label)
  return node.props.onClick()
}
function field(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(node, 'Missing field: ' + label)
  return node.props.children({ id: 'fixture-field' })
}
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const metric = (patch = {}) => ({ id: 'proof', name: 'Evidence', description: 'Validate sources', weight: 50, order: 1, max_score: 10, ...patch })
const manualProps = (patch = {}) => ({ metrics: [metric()], scores: { proof: 0 }, feedbackPros: '', feedbackCons: '', feedbackRecommendations: '', decision: 'pass', saving: false, existingEvaluation: false, onScoreChange: noop, onProsChange: noop, onConsChange: noop, onRecommendationsChange: noop, onDecisionChange: noop, onSubmit: noop, onSaveDraft: noop, ...patch })
const manual = loadWebSource('components/evaluation/manual-review-form.tsx')

test('manual form associates every score stepper and feedback control with a label/help', () => {
  const html = render(manual.ManualReviewForm, manualProps({ metrics: [metric(), metric({ id: 'team', name: 'Team', max_score: 7 })] }))
  const ids = [...html.matchAll(/<(?:input|textarea)[^>]*id="([^"]+)"[^>]*>/g)].map(match => match[1])
  assert.equal(ids.length, 5)
  assert.equal(new Set(ids).size, 5)
  for (const id of ids) assert.ok(html.includes(`for="${id}"`), id)
  for (const control of html.matchAll(/<(?:input|textarea)[^>]*id="[^"]+"[^>]*>/g)) assert.match(control[0], /aria-describedby="[^"]+-hint"/)
  assert.match(html, /Evidence score/)
  assert.match(html, /Enter a score from 0 to 10/)
  assert.equal((html.match(/required=""/g) || []).length, 3)
})
for (const [title, patch, min, max, value] of [
  ['ten-point default and zero', {}, 0, 10, 0],
  ['seven-point default', { max_score: 7 }, 1, 7, 1],
  ['custom lower bound', { min_score: 2, max_score: 20 }, 2, 20, 2],
  ['missing maximum', { max_score: undefined }, 1, 7, 1],
]) test('manual score stepper preserves ' + title, () => {
  const html = render(manual.ManualReviewForm, manualProps({ metrics: [metric(patch)], scores: title.includes('zero') ? { proof: 0 } : {} }))
  assert.match(html, new RegExp(`type="number"[^>]*min="${min}"[^>]*max="${max}"[^>]*step="0.1"[^>]*value="${value}"`))
  assert.match(html, /Decrease Evidence score/)
  assert.match(html, /Increase Evidence score/)
})
test('decision uses one named native radio group and exposes the selected value', () => {
  const html = render(manual.ManualReviewForm, manualProps({ decision: 'fail' }))
  assert.match(html, /<fieldset[^>]*><legend[^>]*>Pass\/fail decision/)
  const radios = [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map(match => match[0])
  assert.equal(radios.length, 2)
  assert.equal(radios[0].match(/name="([^"]+)"/)[1], radios[1].match(/name="([^"]+)"/)[1])
  assert.doesNotMatch(radios[0], /checked=""/)
  assert.match(radios[1], /checked=""/)
  assert.doesNotMatch(html, /role="tab/)
})
test('busy manual form announces work and disables save/final', () => {
  const html = render(manual.ManualReviewForm, manualProps({ saving: true }))
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>Save draft/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>Saving/)
  assert.match(html, /Saving…/)
})
test('manual view delegates numeric scores, feedback, decisions and save once', () => {
  const events = []
  const view = loadWebSource('components/evaluation/manual-review-form.tsx', { react: { ...React, useId: () => 'manual-fixture' } }).ManualReviewForm
  const tree = view(manualProps({ onScoreChange: (...args) => events.push(args), onProsChange: value => events.push(['pros', value]), onConsChange: value => events.push(['cons', value]), onRecommendationsChange: value => events.push(['recommendations', value]), onDecisionChange: value => events.push(['decision', value]), onSaveDraft: () => events.push(['draft']) }))
  nodes(tree).find(node => node.type === 'input' && node.props['aria-label'] === 'Evidence score').props.onChange({ target: { value: '4.2' } })
  for (const [label, value] of [['Strengths', 'strength'], ['Weaknesses', 'weakness'], ['Recommendations', 'next']]) field(tree, label).props.onChange({ target: { value } })
  nodes(tree).find(node => node.type === 'input' && node.props.value === 'fail').props.onChange()
  action(tree, 'Save draft')
  assert.deepEqual(events, [['proof', 4.2], ['pros', 'strength'], ['cons', 'weakness'], ['recommendations', 'next'], ['decision', 'fail'], ['draft']])
})

function reviewFixture(fetcher, { authenticated = true, authLoading = false, returnTo = '/user/reviews', params = { id: 'a1' }, queue = false } = {}) {
  const events = [], posts = []
  const auth = { loading: authLoading, user: authenticated ? { id: 'u1' } : null }
  const router = { push: url => events.push(['push', url]), replace: url => events.push(['replace', url]) }
  const search = { get: () => returnTo }
  const fixture = hookCommandFixture(queue ? 'app/user/reviews/page.tsx' : 'app/user/reviews/[id]/page.tsx', 'default', { params }, {
    '@/components/layout/auth-provider': { useAuth: () => auth },
    'next/navigation': { useRouter: () => router, useSearchParams: () => search },
    '@/lib/api-client': { authFetch: async (url, options) => { if (options) posts.push([url, options]); return fetcher(url, options) } },
    sonner: { toast: { error: message => events.push(['error', message]), success: message => events.push(['success', message]) } },
  }, { useResource: value => value })
  return { fixture, events, posts }
}
const detail = (patch = {}) => ({ assignment: { assignment_id: 'a1', deck_id: 'd1', status: 'pending', decks: { deck_id: 'd1', version: 'before', status: 'uploaded', content_type: 'pdf', file_url: 'https://fixture.invalid/source.pdf', teams: [{ team_name: 'Pitch' }] } }, metrics: [metric()], existingEvaluation: null, draft: null, peerEvaluations: [], ...patch })

for (const queue of [true, false]) test((queue ? 'queue' : 'manual route') + ' waits for authentication and redirects absent users without data reads', async () => {
  let reads = 0
  for (const options of [{ authenticated: false }, { authLoading: true }]) {
    const { fixture, events } = reviewFixture(() => { reads++; return response({}) }, { ...options, queue })
    const tree = await fixture.settle()
    if (options.authenticated === false) { assert.equal(tree, null); assert.deepEqual(events, [['replace', '/auth/login']]) }
    // The review list keeps its shape while the account loads; the review form keeps its loader.
    else if (queue) assert.ok(nodes(tree).some(node => node.props['aria-label'] === 'Loading your reviews'))
    else assert.equal(find(tree, 'PageLoader')?.props.label, 'Opening manual review')
    fixture.unmount()
  }
  assert.equal(reads, 0)
})
const queueText = tree => nodes(tree).filter(node => node.type === 'p').map(node => [node.props.children].flat().filter(child => typeof child === 'string').join('')).join(' | ')
for (const failure of ['HTTP', 'network', 'malformed']) test('queue distinguishes ' + failure + ' failure from valid empty and supports read retry', async () => {
  let attempts = 0
  const { fixture } = reviewFixture(() => {
    if (++attempts > 1) return response({ data: [] })
    if (failure === 'network') throw new Error('Offline')
    return response(failure === 'malformed' ? {} : { error: 'Denied' }, failure !== 'HTTP')
  }, { queue: true })
  let tree = await fixture.settle()
  assert.ok(nodes(tree).some(node => node.props.role === 'alert'))
  assert.match(queueText(tree), /Could not load your reviews/); assert.doesNotMatch(queueText(tree), /No one has asked you/)
  action(tree, 'Try again'); tree = await fixture.settle()
  assert.match(queueText(tree), /No one has asked you to score a deck yet\./); assert.ok(!nodes(tree).some(node => node.props.role === 'alert'))
  assert.equal(attempts, 2)
  fixture.unmount()
})
test('queue retains to-do/done counts, relation fallback, links and action wording', async () => {
  const assignments = ['pending', 'evaluating', 'completed'].map((status, i) => ({ ...detail().assignment, assignment_id: `a${i}`, status, decks: [detail().assignment.decks] }))
  const { fixture } = reviewFixture(() => response({ data: assignments }), { queue: true })
  let tree = await fixture.settle()
  assert.deepEqual(find(tree, 'PillFilter').props.options.map(item => [item.label, item.count]), [['To do', 2], ['Done', 1]])
  const rows = tree => nodes(tree).filter(node => String(node.props.href || '').startsWith('/user/reviews/')).map(link => [link.props.href, link.props.children])
  assert.deepEqual(rows(tree), [['/user/reviews/a0', 'Start review'], ['/user/reviews/a1', 'Continue']])
  assert.ok(nodes(tree).some(node => node.type === 'th' && node.props.scope === 'row' && node.props.children === 'Pitch'))
  find(tree, 'PillFilter').props.onChange('submitted'); tree = await fixture.settle()
  assert.deepEqual(rows(tree), [['/user/reviews/a2', 'View']])
  fixture.unmount()
})
test('manual route retains ordering, lower bounds, submitted-over-draft precedence and zero', async () => {
  const { fixture } = reviewFixture(() => response(detail({ metrics: [metric({ id: 'last', order: 3 }), metric({ id: 'first', order: 1, max_score: 7 }), metric({ id: 'custom', order: 2, min_score: 2 })], existingEvaluation: { evaluation_id: 'e1', overall_score: 0, pass_fail: false, criterion_scores: { last: 0 }, feedback_pros: 'Submitted' }, draft: { criterion_scores: { last: 8 }, feedback_pros: 'Draft', pass_fail: true } })))
  const tree = await fixture.settle(), props = find(tree, 'ManualReviewForm').props
  assert.deepEqual(props.metrics.map(row => row.id), ['first', 'custom', 'last'])
  assert.deepEqual(props.scores, { first: null, custom: null, last: 0 })
  assert.equal(props.feedbackPros, 'Submitted')
  assert.equal(props.decision, 'fail')
  assert.equal(props.existingEvaluation, true)
  fixture.unmount()
})
test('manual draft permits incomplete feedback, trims fields, includes zero and never redirects', async () => {
  const { fixture, posts, events } = reviewFixture((url, options) => response(options ? {} : detail({ draft: { criterion_scores: { proof: 0 }, feedback_pros: '  Keep  ', pass_fail: false } })))
  let tree = await fixture.settle()
  find(tree, 'ManualReviewForm').props.onSaveDraft(); await tick(); tree = await fixture.settle()
  assert.equal(posts.length, 1)
  assert.equal(posts[0][0], '/api/user/review-assignments/a1')
  assert.equal(posts[0][1].method, 'POST')
  assert.deepEqual(JSON.parse(posts[0][1].body), { criterion_scores: { proof: 0 }, feedback_pros: 'Keep', feedback_cons: '', feedback_recommendations: '', pass_fail: false, draft: true })
  assert.deepEqual(events, [['success', 'Draft saved']])
  assert.equal(find(tree, 'ManualReviewForm').props.saving, false)
  fixture.unmount()
})
test('manual final requires all three trimmed feedback fields and makes no request when invalid', async () => {
  const { fixture, posts, events } = reviewFixture(() => response(detail()))
  const tree = await fixture.settle()
  let prevented = false
  await find(tree, 'ManualReviewForm').props.onSubmit({ preventDefault() { prevented = true } })
  assert.equal(prevented, true)
  assert.equal(posts.length, 0)
  assert.match(events[0][1], /fill in strengths/)
  fixture.unmount()
})
for (const [returnTo, target] of [['/user/reviews?view=done', '/user/reviews?view=done'], ['//elsewhere.invalid', '/user'], ['https://elsewhere.invalid', '/user'], [null, '/user']]) test('manual final preserves return-path policy: ' + returnTo, async () => {
  const { fixture, posts, events } = reviewFixture((url, options) => response(options ? {} : detail()), { returnTo })
  let tree = await fixture.settle(), props = find(tree, 'ManualReviewForm').props
  props.onProsChange(' strengths '); props.onConsChange(' risks '); props.onRecommendationsChange(' next '); props.onDecisionChange('fail'); props.onScoreChange('proof', 3.4)
  tree = await fixture.settle()
  await find(tree, 'ManualReviewForm').props.onSubmit({ preventDefault() {} })
  assert.deepEqual(JSON.parse(posts[0][1].body), { criterion_scores: { proof: 3.4 }, feedback_pros: 'strengths', feedback_cons: 'risks', feedback_recommendations: 'next', pass_fail: false, draft: false })
  assert.deepEqual(events, [['success', 'Evaluation submitted'], ['push', target]])
  fixture.unmount()
})
test('manual failed submission retains edits, unlocks save and does not retry or navigate', async () => {
  const { fixture, posts, events } = reviewFixture((url, options) => response(options ? { error: 'Conflict' } : detail(), !options))
  let tree = await fixture.settle()
  find(tree, 'ManualReviewForm').props.onProsChange('keep draft')
  tree = await fixture.settle()
  find(tree, 'ManualReviewForm').props.onSaveDraft(); await tick(); tree = await fixture.settle()
  assert.equal(posts.length, 1)
  assert.equal(find(tree, 'ManualReviewForm').props.feedbackPros, 'keep draft')
  assert.equal(find(tree, 'ManualReviewForm').props.saving, false)
  assert.deepEqual(events, [['error', 'Conflict']])
  fixture.unmount()
})
test('manual peer reviews remain gated by a submitted own review, not a draft', async () => {
  for (const submitted of [false, true]) {
    const { fixture } = reviewFixture(() => response(detail({ existingEvaluation: submitted ? { evaluation_id: 'e1', overall_score: 0, pass_fail: true } : null, draft: { pass_fail: true }, peerEvaluations: [{ evaluation_id: 'peer', overall_score: 0, pass_fail: false, feedback_recommendations: 'Peer-only proof' }] })))
    const tree = await fixture.settle()
    assert.equal(text(tree).includes('Peer-only proof'), submitted)
    fixture.unmount()
  }
})
test('manual read failure is unavailable, retry is read-only, and an older route response cannot replace new assignment', async () => {
  let attempts = 0
  const old = deferred()
  const { fixture, posts } = reviewFixture(url => {
    if (url.endsWith('a1') && ++attempts === 1) return response({ error: 'Denied' }, false)
    if (url.endsWith('a1')) return old.promise
    return response(detail({ assignment: { ...detail().assignment, assignment_id: 'a2' } }))
  })
  let tree = await fixture.settle()
  assert.equal(find(tree, 'PageState').props.kind, 'unavailable')
  action(tree, 'Retry loading assignment'); await fixture.settle()
  tree = await fixture.settle({ params: { id: 'a2' } })
  old.resolve(response(detail())); await tick(); tree = await fixture.settle()
  find(tree, 'ManualReviewForm').props.onSaveDraft(); await tick()
  assert.equal(posts[0][0], '/api/user/review-assignments/a2')
  fixture.unmount()
})

const deck = (id = 'd1', mode = 'human') => ({ deck_id: id, version: 'before', branch_name: 'Initial', branch_order: 1, status: 'uploaded', requested_evaluation_mode: mode, created_at: '2026-01-01', teams: { team_name: id === 'd1' ? 'First team' : 'Second team' } })
const evaluator = { user_id: 'evaluator-1', email: 'reviewer@fixture.invalid' }
const pending = { request_id: 'request-1', deck_id: 'd1', evaluator_user_id: evaluator.user_id, requested_by_user_id: 'u1', status: 'pending', requested_at: '2026-01-01', decks: { teams: { team_name: 'Requested team' } } }
function humanFixture(fetcher = () => undefined, { openFirst = true } = {}) {
  const calls = [], events = []
  const fixture = hookCommandFixture('app/user/human-review/page.tsx', 'default', {}, {
    '@/lib/api-client': { authFetch: async (url, options) => {
      calls.push([url, options])
      const provided = await fetcher(url, options)
      if (provided !== undefined) return provided
      if (url === '/api/decks') return response([deck()])
      if (url === '/api/admin/evaluators') return response({ data: [evaluator] })
      if (url.includes('human-assignment-requests?')) return response({ data: [pending] })
      return response({ data: [] })
    } },
    sonner: { toast: { error: message => events.push(['error', message]), success: message => events.push(['success', message]) } },
  })
  if (openFirst) {
    const settle = fixture.settle.bind(fixture)
    let opened = false
    fixture.settle = async (...args) => {
      let tree = await settle(...args)
      if (!opened) {
        const row = nodes(tree).find(node => node.props.actionLabel === 'View review request' && node.props.onClick)
        if (row) {
          opened = true
          row.props.onClick()
          tree = await settle()
        }
      }
      return tree
    }
  }
  return { fixture, calls, events }
}
function chooseSubmission(tree, title) {
  const detail = find(tree, 'ReviewRequestDetail')
  assert.ok(detail, 'Missing review request detail')
  if (!String(detail.props.title).includes(title)) detail.props.onNext()
}
test('human management opens as the searchable, filterable request directory', async () => {
  const { fixture } = humanFixture(() => undefined, { openFirst: false })
  const tree = await fixture.settle()
  assert.equal(find(tree, 'ReviewRequestDetail'), undefined)
  assert.equal(find(tree, 'DirectoryToolbar').props.searchLabel, 'Search review requests')
  assert.deepEqual(find(tree, 'DirectoryToolbar').props.filters.map(item => item.label), ['All', 'Waiting', 'Assigned', 'Done'])
  assert.equal(nodes(tree).filter(node => node.props.actionLabel === 'View review request').length, 1)
  fixture.unmount()
})
test('human management filters human/hybrid when present but retains the all-deck fallback and search selection', async () => {
  for (const [rows, count] of [[[deck('d1', 'ai'), deck('d2', 'hybrid')], 1], [[deck('d1', 'ai'), deck('d2', 'ai')], 2]]) {
    const { fixture } = humanFixture(url => url === '/api/decks' ? response({ data: rows }) : undefined)
    let tree = await fixture.settle()
    const detail = find(tree, 'ReviewRequestDetail')
    assert.equal(detail.props.total, count)
    assert.equal(detail.props.position, 1)
    if (count > 1) { detail.props.onNext(); tree = await fixture.settle(); assert.equal(find(tree, 'ReviewRequestDetail').props.title, 'Second team') }
    fixture.unmount()
  }
})
for (const [path, title] of [['/api/decks', 'Review submissions unavailable'], ['/api/admin/evaluators', 'Evaluator list unavailable'], ['/api/human-assignment-requests?status=pending', 'Approval requests unavailable'], ['/api/admin/human-assignments?deck_id=d1', 'Assignments unavailable']]) test('human management exposes independent read failure: ' + path, async () => {
  const { fixture } = humanFixture(url => url === path ? response({ error: 'Denied' }, false) : undefined)
  const tree = await fixture.settle()
  if (path === '/api/decks') assert.equal(find(tree, 'PageState').props.title, title)
  else if (path === '/api/admin/evaluators') assert.equal(find(tree, 'ReviewRequestDetail').props.evaluatorUnavailable, true)
  else if (path.includes('human-assignment-requests?')) assert.equal(find(tree, 'ReviewRequestDetail').props.approvalUnavailable, true)
  else assert.equal(find(tree, 'ReviewRequestDetail').props.assignmentState, 'unavailable')
  if (path.includes('human-assignments?')) assert.doesNotMatch(text(tree), /No human assignments yet/)
  if (path !== '/api/decks') assert.equal(find(tree, 'ReviewRequestDetail').props.title, 'First team')
  fixture.unmount()
})
test('human assignment dialog uses native labeled selects and retains optional panel/default values', async () => {
  const { fixture } = humanFixture()
  let tree = await fixture.settle()
  action(tree, 'Assign evaluator'); tree = await fixture.settle()
  const dialog = find(tree, 'Dialog')
  assert.equal(dialog.props.label, 'Assign evaluator')
  assert.equal(dialog.props.dismissible, undefined)
  assert.equal(field(tree, 'Submission').props.value, 'd1')
  assert.equal(field(tree, 'Evaluator').props.value, '')
  assert.equal(field(tree, 'Panel name').props.value, '')
  // These actual controls are also rendered under the real SSR implementation.
  const Field = loadWebSource('components/ui/field.tsx').Field
  const NativeSelect = loadWebSource('components/ui/native-select.tsx').NativeSelect
  const html = render(Field, { label: 'Evaluator', children: control => React.createElement(NativeSelect, { ...control, defaultValue: '' }, React.createElement('option', { value: '' }, 'Select evaluator')) })
  assert.match(html, /<label[^>]*for="([^"]+)"/)
  assert.match(html, /<select[^>]*id="[^"]+"/)
  assert.doesNotMatch(source('app/user/human-review/page.tsx'), /SelectContent|SelectTrigger/)
  fixture.unmount()
})
for (const approval of [false, true]) test('human assignment preserves ' + (approval ? '202 approval-request' : 'immediate assignment') + ' command, panel trimming and refresh ordering', async () => {
  const { fixture, calls, events } = humanFixture((url, options) => options ? response({ approval_required: approval }) : undefined)
  let tree = await fixture.settle()
  action(tree, 'Assign evaluator'); tree = await fixture.settle()
  field(tree, 'Evaluator').props.onChange({ target: { value: evaluator.user_id } })
  field(tree, 'Panel name').props.onChange({ target: { value: '  Panel one  ' } })
  tree = await fixture.settle()
  const start = calls.length
  await action(tree, 'Assign'); tree = await fixture.settle()
  assert.deepEqual(calls.slice(start).map(([url, options]) => [url, options?.method || 'GET']), [['/api/admin/human-assignments', 'POST'], ['/api/admin/human-assignments?deck_id=d1', 'GET'], ['/api/human-assignment-requests?status=pending', 'GET']])
  assert.deepEqual(JSON.parse(calls[start][1].body), { deck_id: 'd1', evaluator_user_id: evaluator.user_id, panel_name: 'Panel one' })
  assert.deepEqual(events, [['success', approval ? 'Approval request sent' : 'Evaluator assigned']])
  assert.equal(find(tree, 'Dialog'), undefined)
  fixture.unmount()
})
test('failed human assignment keeps the dialog/inputs, unlocks command and never auto-retries', async () => {
  const { fixture, calls, events } = humanFixture((url, options) => options ? response({ error: 'Duplicate assignment' }, false) : undefined)
  let tree = await fixture.settle()
  action(tree, 'Assign evaluator'); tree = await fixture.settle()
  field(tree, 'Evaluator').props.onChange({ target: { value: evaluator.user_id } }); field(tree, 'Panel name').props.onChange({ target: { value: '   ' } }); tree = await fixture.settle()
  await action(tree, 'Assign'); tree = await fixture.settle()
  const posts = calls.filter(([, options]) => options)
  assert.equal(posts.length, 1)
  assert.equal(JSON.parse(posts[0][1].body).panel_name, null)
  assert.equal(field(tree, 'Evaluator').props.value, evaluator.user_id)
  assert.equal(nodes(tree).find(node => node.props.onClick && text(node) === 'Assign').props.disabled, false)
  assert.deepEqual(events, [['error', 'Duplicate assignment']])
  fixture.unmount()
})
for (const decision of ['approve', 'reject']) test('human approval preserves PATCH body and request/assignment/full refresh sequence: ' + decision, async () => {
  const { fixture, calls, events } = humanFixture()
  const tree = await fixture.settle(), start = calls.length
  await action(tree, decision === 'approve' ? 'Approve' : 'Reject')
  await fixture.settle()
  const later = calls.slice(start)
  assert.equal(later[0][0], '/api/human-assignment-requests/request-1')
  assert.equal(later[0][1].method, 'PATCH')
  assert.deepEqual(JSON.parse(later[0][1].body), { action: decision })
  assert.deepEqual(later.slice(1, 3).map(([url]) => url), ['/api/human-assignment-requests?status=pending', '/api/admin/human-assignments?deck_id=d1'])
  assert.deepEqual(later.slice(3, 6).map(([url]) => url), ['/api/decks', '/api/admin/evaluators', '/api/human-assignment-requests?status=pending'])
  assert.deepEqual(events, [['success', decision === 'approve' ? 'Request approved' : 'Request rejected']])
  fixture.unmount()
})
test('failed approval leaves the request visible with no follow-up writes or refresh and releases its busy state', async () => {
  const { fixture, calls, events } = humanFixture((url, options) => options ? response({ error: 'Already decided' }, false) : undefined)
  let tree = await fixture.settle(), start = calls.length
  await action(tree, 'Approve'); tree = await fixture.settle()
  assert.equal(calls.length, start + 1)
  assert.equal(nodes(tree).find(node => node.props.onClick && text(node) === 'Approve').props.disabled, false)
  assert.equal(find(tree, 'ReviewRequestDetail').props.approvals.length, 1)
  assert.deepEqual(events, [['error', 'Already decided']])
  fixture.unmount()
})
test('a slower assignment read cannot replace another selected submission', async () => {
  const first = deferred()
  const { fixture } = humanFixture(url => url === '/api/decks' ? response([deck(), deck('d2')]) : url.endsWith('deck_id=d1') ? first.promise : url.endsWith('deck_id=d2') ? response({ data: [{ assignment_id: 'a2', panel_name: 'Second panel', status: 'pending' }] }) : undefined)
  let tree = await fixture.settle()
  assert.equal(find(tree, 'ReviewRequestDetail').props.assignmentState, 'loading')
  chooseSubmission(tree, 'Second team'); tree = await fixture.settle()
  assert.equal(find(tree, 'ReviewRequestDetail').props.assignments[0].panel, 'Second panel')
  first.resolve(response({ data: [{ assignment_id: 'a1', panel_name: 'Old panel', status: 'pending' }] })); await tick(); tree = await fixture.settle()
  assert.equal(find(tree, 'ReviewRequestDetail').props.assignments[0].panel, 'Second panel')
  fixture.unmount()
})
test('assignment command finishing after selection switch refreshes approvals without clobbering current assignments', async () => {
  const pendingWrite = deferred()
  const { fixture, calls } = humanFixture((url, options) => options ? pendingWrite.promise : url === '/api/decks' ? response([deck(), deck('d2')]) : url.endsWith('deck_id=d2') ? response({ data: [{ assignment_id: 'a2', panel_name: 'Second panel', status: 'pending' }] }) : undefined)
  let tree = await fixture.settle()
  action(tree, 'Assign evaluator'); tree = await fixture.settle()
  field(tree, 'Evaluator').props.onChange({ target: { value: evaluator.user_id } }); tree = await fixture.settle()
  const command = action(tree, 'Assign')
  chooseSubmission(tree, 'Second team'); tree = await fixture.settle()
  const start = calls.length
  pendingWrite.resolve(response({})); await command; tree = await fixture.settle()
  assert.equal(find(tree, 'ReviewRequestDetail').props.assignments[0].panel, 'Second panel')
  assert.equal(find(tree, 'ReviewRequestDetail').props.assignmentState, 'ready')
  assert.deepEqual(calls.slice(start).map(([url]) => url), ['/api/human-assignment-requests?status=pending'])
  fixture.unmount()
})

const comparisonRead = loadWebSource('lib/workspace/comparison/read.ts')

test('new assignment hydration clears unsaved text/decision from the previous assignment', async () => {
  const { fixture } = reviewFixture(() => response(detail()))
  let tree = await fixture.settle()
  const previous = find(tree, 'ManualReviewForm').props
  previous.onProsChange('Previous assignment'); previous.onConsChange('Old risks'); previous.onRecommendationsChange('Old advice'); previous.onDecisionChange('fail')
  await fixture.settle()
  tree = await fixture.settle({ params: { id: 'new-assignment' } })
  const next = find(tree, 'ManualReviewForm').props
  assert.deepEqual([next.feedbackPros, next.feedbackCons, next.feedbackRecommendations, next.decision], ['', '', '', 'pass'])
  fixture.unmount()
})
for (const [body, legacy, valid] of [[{ data: [] }, false, true], [[], true, true], [[], false, false], [{}, false, false], [{ data: null }, false, false], [{ data: 'rows' }, true, false]]) test('review read envelope preserves bare-deck exception: ' + JSON.stringify(body) + '/' + legacy, async () => {
  const { readReviewRows } = loadWebSource('lib/workspace/reviews/read.ts', { '@/lib/api-client': { authFetch: async () => response(body) } })
  if (valid) assert.deepEqual(await readReviewRows('/fixture', legacy), [])
  else await assert.rejects(readReviewRows('/fixture', legacy), /Invalid review data response/)
})
test('human request network/JSON failures do not erase otherwise available submission context', async () => {
  for (const failedResponse of [() => { throw new Error('Offline') }, () => ({ ok: true, json: async () => { throw new Error('Invalid JSON') } })]) {
    const { fixture } = humanFixture(url => url === '/api/human-assignment-requests?status=pending' ? failedResponse() : undefined)
    const tree = await fixture.settle()
    assert.equal(find(tree, 'ReviewRequestDetail').props.title, 'First team')
    assert.equal(find(tree, 'ReviewRequestDetail').props.approvalUnavailable, true)
    fixture.unmount()
  }
})

const analytics = loadWebSource('components/admin/comparison/group-analytics.tsx')
const chartTable = loadWebSource('components/admin/comparison/chart-data-table.tsx')
const drawer = loadWebSource('components/admin/comparison/deck-results-drawer.tsx')
const preview = loadWebSource('components/admin/comparison/pdf-preview-modal.tsx')
const groupDeck = (i = 0) => ({ deck_id: `d${i}`, team_name: `Complete long submission ${i}`, status: 'completed', content_type: 'pdf', average_score: i, rank: i + 1, pass_votes: 1, fail_votes: 0, pass_rate: '100%', evaluations_count: 2, created_at: '2026-01-01', file_url: null })
const groupPayload = rows => ({ group: { comparison_group_id: 'g1', name: 'Batch', track: 'Research', status: 'completed', judge_assignment_mode: 'fixed' }, decks: rows, totals: { total_evaluations: 4 }, judges: [] })

function comparisonScreenFixture(patch = {}) {
  const calls = [], payload = groupPayload([groupDeck()])
  const controller = {
    loading: false, payload, derived: comparisonRead.comparisonGroupAnalytics(payload), runningMode: null, exportingType: null,
    availableJudges: [], selectedJudgeIds: [], uploadQueue: [], currentJudgeIds: [], defaultTeamName: '', uploadingDecks: false,
    showAddPdfPanel: false, showJudgePanel: false, showExportPanel: false, previewDeck: null, resultDeck: null,
    resultDetailsByDeck: {}, loadingResultDeckId: null, fileInputRef: { current: null }, judgeSelectionChanged: false,
    runLocked: false, canRunReady: true, canRetryFailed: true, canRerunAll: true, queueSummary: {},
    ...Object.fromEntries(['loadGroup', 'handleRun', 'handleExport', 'openDeckResults', 'toggleJudge', 'handleDragOver', 'handleDrop', 'handleFiles', 'updateQueueItem', 'removeQueueItem', 'clearQueue', 'handleUploadExtraDecks', 'setDefaultTeamName', 'setShowAddPdfPanel', 'setShowJudgePanel', 'setShowExportPanel', 'setPreviewDeck', 'setResultDeck', 'setSelectedJudgeIds'].map(name => [name, (...args) => calls.push([name, ...args])])),
    ...patch,
  }
  const { ComparisonGroupScreen } = loadWebSource('components/admin/comparison/comparison-group-screen.tsx', { '@/lib/workspace/comparison/use-comparison-group': { useComparisonGroup: () => controller } })
  return { Component: ComparisonGroupScreen, controller, calls, props: { groupId: 'g1', checking: false, authorized: true } }
}
test('comparison screen has one shared reading heading/frame and semantic back link without nested controls', () => {
  const fixture = comparisonScreenFixture()
  const html = render(fixture.Component, fixture.props)
  assert.equal((html.match(/<h1 /g) || []).length, 1)
  assert.match(html, /trieval-width-wide/)
  assert.match(html, /<a[^>]*href="\/admin\/comparison-groups"/)
  assert.doesNotMatch(html, /<main|<a[^>]*><button|<button[^>]*><a|text-5xl/)
})
test('comparison screen retains checking/authorization/loading boundaries and has a read-only unavailable retry', () => {
  const fixture = comparisonScreenFixture({ payload: null })
  assert.equal(find(fixture.Component({ ...fixture.props, checking: true }), 'PageLoader').props.label, 'Opening review group')
  assert.equal(fixture.Component({ ...fixture.props, authorized: false }), null)
  const tree = fixture.Component(fixture.props)
  assert.equal(find(tree, 'PageState').props.kind, 'unavailable')
  action(tree, 'Retry loading group')
  assert.deepEqual(fixture.calls, [['loadGroup']])
  const loading = comparisonScreenFixture({ loading: true })
  assert.equal(find(loading.Component(loading.props), 'PageLoader').props.label, 'Loading review group')
})
test('comparison screen delegates exact pending/failed/all modes with original enable predicates', () => {
  const fixture = comparisonScreenFixture()
  fixture.controller.derived.failedDecks = 1
  const tree = fixture.Component(fixture.props)
  action(tree, 'Run ready'); action(tree, 'Retry failed'); action(tree, 'Re-evaluate all')
  assert.deepEqual(fixture.calls, [['handleRun', 'pending'], ['handleRun', 'failed'], ['handleRun', 'all']])
  for (const [key, label] of [['canRunReady', 'Run ready'], ['canRetryFailed', 'Retry failed'], ['canRerunAll', 'Re-evaluate all']]) {
    fixture.controller[key] = false
    assert.equal(nodes(fixture.Component(fixture.props)).find(node => node.props.onClick && text(node) === label).props.disabled, true)
  }
})
test('comparison result retry keeps deck identity and fixed-panel apply keeps run override/close order', async () => {
  const fixture = comparisonScreenFixture({ resultDeck: groupDeck(), showJudgePanel: true, selectedJudgeIds: ['j1'] })
  const tree = fixture.Component(fixture.props)
  find(tree, 'DeckResultsDrawer').props.onRetry()
  await find(tree, 'JudgePanelModal').props.onApply()
  assert.deepEqual(fixture.calls, [['openDeckResults', fixture.controller.resultDeck], ['handleRun', 'all', ['j1']], ['setShowJudgePanel', false]])
})
for (const mode of ['all', 'flexible', 'fixed']) test('comparison manage-panel action preserves mode-specific visibility: ' + mode, () => {
  const fixture = comparisonScreenFixture()
  fixture.controller.payload.group.judge_assignment_mode = mode
  const tree = fixture.Component(fixture.props)
  assert.equal(nodes(tree).some(node => node.props.onClick && text(node) === 'Manage judges'), mode === 'fixed')
})
test('comparison data disclosures expose exactly the five plotted arrays and existing cap/rounding/full names', () => {
  const derived = comparisonRead.comparisonGroupAnalytics(groupPayload(Array.from({ length: 15 }, (_, i) => groupDeck(i))))
  const tree = analytics.GroupAnalytics({ derived })
  const tables = nodes(tree).filter(node => node.type?.name === 'ChartDataTable')
  assert.equal(tables.length, 5)
  assert.deepEqual(tables[0].props.rows, derived.scoreBarData.map(row => [row.fullName, row.score, row.rank ?? '—', row.passRate]))
  assert.deepEqual(tables[1].props.rows, derived.statusPieData.map(row => [row.name, row.value]))
  assert.deepEqual(tables[2].props.rows, derived.decisionPieData.map(row => [row.name, row.value]))
  assert.deepEqual(tables[3].props.rows, derived.coverageBarData.map(row => [row.fullName, row.evaluations]))
  assert.deepEqual(tables[4].props.rows, derived.scoreDistributionData.map(row => [row.bucket, row.submissions]))
  assert.equal(tables[0].props.rows.length, 12)
  assert.match(tables[0].props.caption, /up to 12/)
})
test('chart tables have native disclosure, scoped headers, named focusable scroll region and escaped text', () => {
  const html = render(chartTable.ChartDataTable, { caption: 'Scores', columns: ['Submission', 'Score'], rows: [['<script>long name', 0]] })
  assert.match(html, /<details[^>]*>/)
  assert.match(html, /<summary[^>]*>View scores<\/summary>/)
  assert.match(html, /aria-label="Scores table" tabindex="0"/)
  assert.equal((html.match(/scope="col"/g) || []).length, 2)
  assert.match(html, /scope="row"/)
  assert.match(html, /&lt;script&gt;long name/)
  assert.match(html, />0<\/td>/)
  assert.equal(render(chartTable.ChartDataTable, { caption: 'Empty', columns: [], rows: [] }), '')
})
for (const name of ['DeckResultsDrawer', 'PdfPreviewModal']) test(name + ' uses a labeled native modal with shared close control and no fixed-overlay lifecycle', () => {
  const Component = name === 'DeckResultsDrawer' ? drawer[name] : preview[name]
  const html = render(Component, { deck: groupDeck(), loading: false, onClose: noop, onPreview: noop })
  assert.match(html, /<dialog[^>]*aria-modal="true"[^>]*aria-label="[^"]+"/)
  assert.doesNotMatch(html, /<dialog[^>]* open=|fixed inset-0/)
  assert.match(html, /data-slot="button"[^>]*aria-label="Close/)
})
test('comparison reviewer history exposes named pressed selection, raw vote and existing scale clamp', () => {
  const evaluations = [{ id: 'e1', judgeName: 'Long reviewer full name', judgeSubtitle: 'Research', overallScore: 0, passFail: false, recommendVote: 'N', criterionScores: { proof: 0 }, pros: 'Original full feedback' }, { id: 'e2', judgeName: 'Other reviewer', judgeSubtitle: 'Research', overallScore: 100, passFail: true, recommendVote: 'Y' }]
  const html = render(drawer.DeckResultsDrawer, { deck: groupDeck(), details: { deckId: 'd0', evaluations, assignmentCount: 2, failedCount: 0 }, loading: false, onClose: noop, onPreview: noop })
  assert.match(html, /aria-label="Select reviewer report"/)
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1)
  assert.equal((html.match(/aria-pressed="false"/g) || []).length, 1)
  assert.match(html, /Vote N/)
  assert.match(html, /Score 0\.0 out of 10/)
  assert.match(html, /Reviewer scores/)
  assert.match(html, /Other reviewer<\/th><td[^>]*>100<\/td>/)
  assert.match(html, /Original full feedback/)
})
test('comparison unavailable history retry delegates one read; validated empty never offers an invented write', async () => {
  let retries = 0
  const fixture = hookCommandFixture('components/admin/comparison/deck-results-drawer.tsx', 'DeckResultsDrawer', { deck: groupDeck(), loading: false, onClose: noop, onPreview: noop, onRetry: () => retries++ })
  let tree = await fixture.settle()
  action(tree, 'Retry loading results'); assert.equal(retries, 1)
  tree = await fixture.settle({ deck: groupDeck(), details: { deckId: 'd0', evaluations: [], assignmentCount: 0, failedCount: 0 }, loading: false, onClose: noop, onPreview: noop })
  assert.equal(find(tree, 'ContentState').props.kind, 'empty')
  assert.equal(nodes(tree).some(node => text(node) === 'Retry loading results'), false)
  fixture.unmount()
})
test('review presentations contain no data/mutation/SDK responsibilities and preserve separate owners', () => {
  for (const file of ['components/evaluation/manual-review-form.tsx', 'components/evaluation/review-workspace.tsx', 'components/admin/comparison/chart-data-table.tsx', 'components/admin/comparison/reviewer-report.tsx', 'components/admin/comparison/deck-results-drawer.tsx', 'components/admin/comparison/pdf-preview-modal.tsx']) assert.doesNotMatch(source(file), /authFetch|\bfetch\(|supabase|\.from\(/)
  assert.match(source('app/admin/comparison-groups/[id]/page.tsx'), /useRequireRole\(\['super_admin'\]\)/)
  assert.doesNotMatch(source('app/user/human-review/page.tsx'), /useRequireRole/)
  assert.match(source('app/user/reviews/[id]/page.tsx'), /if \(draft\) return/)
})
test('container queries and semantic surfaces compile with the installed Tailwind toolchain', async () => {
  const files = ['app/user/human-review/page.tsx', 'app/user/reviews/[id]/page.tsx', 'components/evaluation/manual-review-form.tsx', 'components/evaluation/review-request-detail.tsx', 'components/evaluation/review-workspace.tsx', 'components/admin/comparison/comparison-group-screen.tsx', 'components/admin/comparison/group-analytics.tsx', 'components/admin/comparison/reviewer-report.tsx', 'components/admin/comparison/deck-results-drawer.tsx']
  const candidates = [...new Set(files.flatMap(file => source(file).match(/[\w@:/()[\].,%#-]+/g) || []))]
  const compiler = await compile(source('app/globals.css'), {
    base: path.join(root, 'src/app'),
    loadStylesheet: async (id, base) => {
      let file
      if (id.startsWith('.')) file = path.resolve(base, id)
      else if (id === 'tailwindcss') file = path.join(root, 'node_modules/tailwindcss/index.css')
      else if (id === 'tw-animate-css') {
        const directory = path.join(root, 'node_modules/tw-animate-css')
        file = path.resolve(directory, JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')).exports['.'].style)
      } else throw new Error('Unexpected stylesheet dependency: ' + id)
      return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') }
    },
  })
  const css = compiler.build(candidates)
  for (const candidate of ['@4xl:grid-cols-[minmax(0,1.02fr)_minmax(24rem,0.98fr)]', '@4xl:grid-cols-[minmax(0,1.35fr)_minmax(24rem,1fr)]', 'bg-success-surface']) assert.ok(css.includes(candidate.replace(/[@:[\](),.%]/g, '\\$&')), candidate)
  assert.match(css, /@container \(width >= 64rem\)/)
  assert.ok(css.includes('background-color: var(--success-surface)'), 'semantic success surface utility')
  assert.doesNotMatch(css, /@apply\b|@import\b/)
})
