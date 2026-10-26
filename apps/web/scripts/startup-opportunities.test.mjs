import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Deterministic date/matching, command and static-render checks only. No source
// page, API, provider, application form or browser is contacted by this suite.
const model = loadWebSource('lib/workspace/submissions/startup-opportunities.ts')
const now = new Date('2026-10-27T00:00:00.000Z')
const profile = (patch = {}) => ({ sector: 'ai', stage: 'prototype', attendance: 'anywhere', impact: true, ...patch })
const base = (patch = {}) => ({ ...model.STARTUP_OPPORTUNITIES[0], verifiedAt: '2026-01-01T00:00:00.000Z', ...patch })
const deadlineAt = (at) => ({ kind: 'timestamp', at, label: at })
const ids = (items) => items.map(({ id }) => id)

test('verified list matches sector, stage, attendance and impact, ordered by deadline with at most three results', () => {
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile(), now)), ['yc-winter-2027', 'humantech-2026', 'techstars-london-spring-2027'])
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile({ sector: 'climate' }), now)), ['yc-winter-2027', 'mit-solve-climate-2027', 'techstars-london-spring-2027'])
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile({ stage: 'idea' }), now)), ['yc-winter-2027'])
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile({ impact: false }), now)), ['yc-winter-2027', 'techstars-london-spring-2027'])
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile({ sector: 'software' }), now)), ['yc-winter-2027', 'techstars-london-spring-2027'])
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile({ attendance: 'uk' }), now)), ['techstars-london-spring-2027'])
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile({ attendance: 'europe' }), now)), ['humantech-2026'])
  assert.deepEqual(model.suggestStartupOpportunities(profile({ attendance: 'remote' }), now), [])
})

test('no generic recommendations are shown until all profile fields are known', () => {
  assert.deepEqual(model.suggestStartupOpportunities(model.emptyOpportunityProfile(), now), [])
  for (const patch of [{ sector: '' }, { stage: '' }, { attendance: '' }, { sector: 'unknown' }, { impact: 'yes' }]) {
    assert.deepEqual(model.suggestStartupOpportunities(profile(patch), now), [])
  }
})

test('the next two months are calendar months, preserving time and clamping short target months', () => {
  assert.equal(model.addTwoCalendarMonths(now).toISOString(), '2026-12-27T00:00:00.000Z')
  assert.equal(model.addTwoCalendarMonths(new Date('2026-12-31T12:30:45.123Z')).toISOString(), '2027-02-28T12:30:45.123Z')
  assert.equal(model.addTwoCalendarMonths(new Date('2027-12-31T12:30:45.123Z')).toISOString(), '2028-02-29T12:30:45.123Z')
})

test('expired deadlines are removed at the cutoff; the upper two-month boundary is inclusive', () => {
  const upper = model.addTwoCalendarMonths(now).getTime()
  const catalog = [
    base({ id: 'past', deadline: deadlineAt(new Date(now.getTime() - 1).toISOString()) }),
    base({ id: 'now', deadline: deadlineAt(now.toISOString()) }),
    base({ id: 'upper', deadline: deadlineAt(new Date(upper).toISOString()) }),
    base({ id: 'beyond', deadline: deadlineAt(new Date(upper + 1).toISOString()) }),
  ]
  assert.deepEqual(ids(model.suggestStartupOpportunities(profile(), now, catalog)), ['upper'])
})

test('closed, unconfirmed, unverified, invalid and unsafe-source records do not become suggestions', () => {
  const invalid = [
    { status: 'closed' }, { status: 'unconfirmed' }, { verifiedAt: 'invalid' }, { verifiedAt: '2027-01-01T00:00:00Z' },
    { deadline: { kind: 'date', date: '2026-11-31', label: 'Unknown' } },
    { deadline: deadlineAt('2026-11-01T12:00:00') }, { deadline: deadlineAt('invalid') },
    { deadline: { kind: 'rolling', label: 'Rolling' } },
    { sourceUrl: 'javascript:alert(1)' }, { sourceUrl: 'https://user:secret@example.org' },
    { eligibilityUrl: 'data:text/html,secret' },
  ]
  for (const patch of invalid) assert.deepEqual(model.suggestStartupOpportunities(profile(), now, [base(patch)]), [])
  assert.deepEqual(model.suggestStartupOpportunities(profile(), new Date('invalid')), [])
})

test('date-only deadlines use conservative bounds instead of inventing a closing time or timezone', () => {
  const deadline = { kind: 'date', date: '2026-11-18', label: '18 November — time not published' }
  const bounds = model.opportunityDeadlineBounds(deadline)
  assert.equal(new Date(bounds.earliest).toISOString(), '2026-11-17T10:00:00.000Z')
  assert.equal(new Date(bounds.latest).toISOString(), '2026-11-19T11:59:59.999Z')
  const catalog = [base({ deadline })]
  assert.equal(model.suggestStartupOpportunities(profile(), new Date(bounds.earliest - 1), catalog).length, 1)
  assert.deepEqual(model.suggestStartupOpportunities(profile(), new Date(bounds.earliest), catalog), [])
  const upperBeforeLatest = new Date('2026-09-19T11:59:59.998Z')
  assert.deepEqual(model.suggestStartupOpportunities(profile(), upperBeforeLatest, catalog), [])
})

test('published local deadline times resolve correctly across the November daylight-saving change', () => {
  const parts = (id, zone) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(model.STARTUP_OPPORTUNITIES.find((item) => item.id === id).deadline.at))
  assert.equal(parts('yc-winter-2027', 'America/Los_Angeles'), '02/11, 20:00')
  assert.equal(parts('humantech-2026', 'Europe/Warsaw'), '10/11, 23:59')
  assert.equal(parts('mit-solve-climate-2027', 'America/New_York'), '06/11, 12:00')
})

test('all curated records have unique identities, organizer sources, valid verification and confirmed deadlines', () => {
  const hosts = new Set(['www.ycombinator.com', 'www.techstars.com', 'solve.mit.edu', 'humantechsummit.com'])
  assert.equal(new Set(model.STARTUP_OPPORTUNITIES.map(({ id }) => id)).size, model.STARTUP_OPPORTUNITIES.length)
  for (const item of model.STARTUP_OPPORTUNITIES) {
    assert.ok(hosts.has(new URL(item.sourceUrl).hostname))
    assert.ok(Number.isFinite(Date.parse(item.verifiedAt)))
    assert.ok(model.opportunityDeadlineBounds(item.deadline))
    assert.ok(item.requirements && item.schedule)
  }
})

test('the shortlist sorts ties deterministically and does not expose a fabricated relevance score', () => {
  const catalog = ['D', 'C', 'B', 'A'].map((name) => base({ id: name, name, deadline: deadlineAt('2026-11-01T12:00:00Z') }))
  const matches = model.suggestStartupOpportunities(profile(), now, catalog)
  assert.deepEqual(ids(matches), ['A', 'B', 'C'])
  assert.ok(matches.every((item) => !Object.hasOwn(item, 'score') && item.reason.includes('fits where you can participate')))
})

test('deadline refresh never waits past a known cutoff and otherwise checks every minute', () => {
  assert.equal(model.nextOpportunityRefreshDelay(now.getTime()), 60_000)
  const catalog = [base({ deadline: deadlineAt(new Date(now.getTime() + 17).toISOString()) })]
  assert.equal(model.nextOpportunityRefreshDelay(now.getTime(), catalog), 17)
  assert.equal(model.nextOpportunityRefreshDelay(now.getTime() + 17, catalog), 60_000)
})

test('clock removes a result at its deadline, refreshes on tab return, and cleans up timers/listeners', async t => {
  const realDocument = globalThis.document
  const listeners = new Map(), timers = new Map()
  let clock = Date.parse('2026-11-03T03:59:59.999Z'), timerId = 0
  t.mock.method(Date, 'now', () => clock)
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId })
  t.mock.method(globalThis, 'clearTimeout', (id) => timers.delete(id))
  globalThis.document = { visibilityState: 'visible', addEventListener: (event, fn) => listeners.set(event, fn), removeEventListener: (event) => listeners.delete(event) }
  const f = hookCommandFixture('lib/workspace/submissions/client/use-startup-opportunities.ts', 'useStartupOpportunities', {})
  t.after(() => { f.unmount(); globalThis.document = realDocument })
  let vm = await f.settle()
  vm.setProfile(profile())
  vm = f.render()
  assert.ok(ids(vm.suggestions).includes('yc-winter-2027'))
  assert.equal([...timers.values()][0].delay, 1)
  const nextTick = [...timers.values()][0].fn
  clock++
  nextTick()
  assert.ok(!ids(f.render().suggestions).includes('yc-winter-2027'))
  clock = Date.parse('2026-12-22T12:00:00.000Z')
  listeners.get('visibilitychange')()
  assert.deepEqual(f.render().suggestions, [])
  f.unmount()
  assert.equal(timers.size, 0)
  assert.equal(listeners.size, 0)
})

const hookModule = '@/lib/workspace/submissions/client/use-startup-opportunities'
const componentPath = 'components/submissions/startup-opportunities.tsx'
function renderView(value, researchPatch = {}) {
  const { snapshotOpportunity } = loadWebSource('lib/workspace/submissions/growth/opportunities.ts')
  const opportunities = value.suggestions.map(item => ({ opportunity: snapshotOpportunity(item), quote: 'A sourced program description.', deadlineQuote: item.deadline.label }))
  const research = { searches: [{ status: 'completed', result: { opportunities } }], loading: false, running: false, configured: true, error: null, now: now.getTime(), reload() {}, ...researchPatch }
  const { StartupOpportunities } = loadWebSource(componentPath, { [hookModule]: { useStartupOpportunities: () => value } })
  return renderToStaticMarkup(React.createElement(StartupOpportunities, { resource: { data: { profile: value.profile, shortlist: [] }, ready: true, loaded: true, loading: false, error: null, saving: false, updatedAt: null, reload() {}, save: async () => true }, research, addAction: async () => true }))
}
const vm = (patch = {}) => ({ profile: profile(), setProfile() {}, hasProfile: true, now, suggestions: model.suggestStartupOpportunities(profile(), now), ...patch })

test('program cards show discovered source-backed deadlines and application links without a questionnaire', () => {
  const html = renderView(vm())
  for (const label of ['Competitions and accelerators', 'View application', 'Requirements and source evidence', 'checked 2026-10-26']) assert.ok(html.includes(label))
  assert.match(html, /2 November 2026, 8 pm Pacific Time/)
  assert.match(html, /closing time not published/)
  assert.match(html, /href="https:\/\/www.ycombinator.com\/(apply|faq)"/)
  assert.match(html, /rel="noopener noreferrer"/)
  assert.match(html, /Confirm full eligibility, attendance, fees/)
  assert.doesNotMatch(html, /<form|<input|<select|<textarea|Choose all three/)
})

test('discovery distinguishes loading, unsupported deadlines and deployment setup without asking users to type', () => {
  const empty = renderView(vm({ profile: model.emptyOpportunityProfile(), suggestions: [] }))
  assert.match(empty, /No current deadlines passed the source checks/)
  assert.doesNotMatch(empty, /Choose all three|No opportunities exist/)
  const loading = renderView(vm({ now: null, suggestions: [] }), { searches: [], loading: true })
  assert.match(loading, /Loading your discovery/)
  const unconfigured = renderView(vm({ suggestions: [] }), { configured: false, searches: [] })
  assert.match(unconfigured, /Web discovery is unavailable/)
})

test('opportunity profile resets with account/version context and is absent without an account context', () => {
  const { ReportWorkspace } = loadWebSource('components/submissions/submission-report-workspace.tsx')
  const nodes = (value) => Array.isArray(value) ? value.flatMap(nodes) : React.isValidElement(value) ? [value, ...nodes(value.props.children)] : []
  const props = { actorId: 'actor-a', branch: { branch_id: 'version-a', branch_name: 'Version A', reports: [], status: 'uploaded' }, selectedReport: null, selectedReportId: null, onReportSelect() {} }
  const panel = (input) => nodes(ReportWorkspace(input)).find((node) => node.type?.name === 'SubmissionGrowthWorkspace')
  assert.ok(panel(props))
  assert.notEqual(panel(props).key, panel({ ...props, actorId: 'actor-b' }).key)
  assert.notEqual(panel(props).key, panel({ ...props, branch: { ...props.branch, branch_id: 'version-b' } }).key)
  assert.equal(panel({ ...props, actorId: undefined }), undefined)
})
