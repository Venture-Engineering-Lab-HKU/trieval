import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Founder submit link (migration 56). Offline fixtures only: no database,
// storage, provider or browser session.
const rules = loadWebSource('lib/workspace/competition/rules.ts')
const started = []
const server = loadWebSource('lib/workspace/competition/submit-server.ts', {
  '@/lib/evaluation-agent/job-runner': { startEvaluationJob: async ({ payload }) => { started.push(payload); return 'job-1' } },
  '@/lib/evaluation-agent/dispatch': { queueEvaluation: async (_db, input) => { started.push({ queued: input }) } },
})
const link = { __esModule: true, default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children) }
const { TeamSubmitLink, submitLinkUrl } = loadWebSource('components/teams/workspace/team-submit-link.tsx', { 'next/link': link })
const { fileProblem } = loadWebSource('components/teams/founder-submit-form.tsx', { '@/lib/supabase': { supabase: {} } })

const COHORT = '11111111-2222-3333-4444-555555555555'
const competition = (patch = {}) => ({ cohort_id: COHORT, name: 'Spring Challenge', description: null, status: 'active', submission_opens_at: null, submission_closes_at: null, tracks: [], admin_user_id: 'owner-1', created_by: 'creator-1', ...patch })
const path = `competition-submissions/${COHORT}/1765960000000-0123456789abcdef.pdf`

test('tokens are long, url-safe and stored only as a hash', () => {
  const token = rules.newToken()
  assert.ok(rules.isToken(token))
  assert.equal(token.length, 32)
  assert.equal(rules.hashToken(token).length, 64)
  assert.notEqual(rules.hashToken(token), token)
  for (const bad of ['short', 'has space in it and is long enough', null, 42, '../../etc/passwd/../../../aaaaaa']) assert.equal(rules.isToken(bad), false)
})

test('the link is open between the opening date and the deadline of an active team', () => {
  const now = Date.parse('2026-12-17T12:00:00Z')
  assert.equal(rules.competitionState({ status: 'active' }, now), 'open')
  assert.equal(rules.competitionState({ status: 'active', opensAt: '2026-12-18T00:00:00Z' }, now), 'not-open')
  assert.equal(rules.competitionState({ status: 'active', closesAt: '2026-12-17T11:59:59Z' }, now), 'closed')
  assert.equal(rules.competitionState({ status: 'active', closesAt: '2026-12-17T12:00:01Z' }, now), 'open')
  assert.equal(rules.competitionState({ status: 'archived' }, now), 'closed')
})

test('tracks are trimmed, de-duplicated without case and capped', () => {
  assert.deepEqual(rules.cleanTracks(' Health , climate,, health ,Climate'), ['Health', 'climate'])
  assert.deepEqual(rules.cleanTracks(['A', ' ', 'B']), ['A', 'B'])
  assert.equal(rules.cleanTracks(Array.from({ length: 40 }, (_, i) => `T${i}`)).length, 12)
  assert.deepEqual(rules.cleanTracks(null), [])
})

test('the founder form needs a name, an email, a listed track and this competition\'s upload', () => {
  const body = { startupName: '  Nimbus   Rx ', founderName: 'Ana', email: 'ANA@x.io', track: 'Health', path }
  assert.deepEqual(rules.readEntryInput(body, ['Health'], COHORT), { entry: { startupName: 'Nimbus Rx', founderName: 'Ana', email: 'ana@x.io', track: 'Health', path } })
  assert.equal(rules.readEntryInput({ ...body, track: 'Space' }, ['Health'], COHORT).error, 'Pick a track.')
  assert.equal(rules.readEntryInput({ ...body, track: 'Space' }, [], COHORT).entry.track, null)
  assert.equal(rules.readEntryInput({ ...body, email: 'nope' }, ['Health'], COHORT).error, 'Add a valid email.')
  assert.equal(rules.readEntryInput({ ...body, email: '' }, ['Health'], COHORT, true).entry.email, '')
  assert.equal(rules.readEntryInput({ ...body, startupName: ' ' }, [], COHORT).error, 'Add your startup name.')
  for (const other of [`competition-submissions/other/1765960000000-0123456789abcdef.pdf`, `competition-submissions/${COHORT}/../x.pdf`, 'customer-submissions/pdfs/a.pdf'])
    assert.equal(rules.readEntryInput({ ...body, path: other }, ['Health'], COHORT).error, 'Upload your deck again.')
  assert.ok(rules.isUploadPath(rules.uploadPath(COHORT), COHORT))
})

// A small double for the service-role client: answers reads and the save RPC.
function fakeDb({ entry = null, decks = [], uploadSize = 2048, rpc = { team_id: 'team-new', deck_id: 'deck-new', version: 1 } } = {}) {
  const calls = []
  const removed = []
  const db = {
    async rpc(name, args) { calls.push([name, args]); return { data: rpc, error: null } },
    from(table) {
      const chain = {
        select: () => chain, eq: () => chain, order: () => chain, single: () => chain, maybeSingle: () => chain,
        then: (resolve, reject) => Promise.resolve(table === 'decks' ? { data: decks, error: null } : { data: entry, error: null }).then(resolve, reject),
      }
      return chain
    },
    storage: { from: () => ({
      list: async () => ({ data: uploadSize === null ? [] : [{ name: path.split('/').pop(), metadata: { size: uploadSize } }], error: null }),
      remove: async (paths) => { removed.push(...paths); return { error: null } },
      getPublicUrl: (p) => ({ data: { publicUrl: `https://storage.invalid/pitch-decks/${p}` } }),
      createSignedUploadUrl: async (p) => ({ data: { token: 'upload-token', path: p }, error: null }),
    }) },
  }
  return { db, calls, removed }
}
const input = { startupName: 'Nimbus Rx', founderName: 'Ana', email: 'ana@x.io', track: null, path }

test('a new founder is saved in one call with a hashed replace token, then the deck is queued for scoring', async () => {
  started.length = 0
  const { db, calls } = fakeDb()
  const result = await server.submitEntry(db, competition(), input, null)
  assert.ok(rules.isToken(result.editToken))
  assert.equal(result.replaced, false)
  assert.equal(calls.length, 1)
  const [name, args] = calls[0]
  assert.equal(name, 'competition_save_entry')
  assert.deepEqual(args, {
    p_cohort_id: COHORT, p_owner_id: 'owner-1', p_edit_token_hash: null, p_new_token_hash: rules.hashToken(result.editToken),
    p_startup_name: 'Nimbus Rx', p_track: null, p_founder_name: 'Ana', p_founder_email: 'ana@x.io',
    p_file_url: `https://storage.invalid/pitch-decks/${path}`, p_max_entries: 1000,
  })
  assert.equal(JSON.stringify(calls).includes(result.editToken), false)
  assert.equal(started[0].deckId, 'deck-new')
  assert.equal(started[0].teamId, 'team-new')
  assert.equal(started[0].createdByUserId, 'owner-1')
  assert.deepEqual(started[1], { queued: { jobId: 'job-1', deckId: 'deck-new' } })
  assert.equal((await server.submitEntry(fakeDb().db, competition({ admin_user_id: null }), input, null)).replaced, false)
})

test('a replace link sends only the hash of the founder\'s token and keeps it', async () => {
  const { db, calls } = fakeDb({ rpc: { team_id: 'team-a', deck_id: 'deck-3', version: 3 } })
  const token = rules.newToken()
  const result = await server.submitEntry(db, competition(), { ...input, email: '' }, token)
  assert.deepEqual(result, { editToken: token, replaced: true })
  assert.equal(calls[0][1].p_edit_token_hash, rules.hashToken(token))
  assert.equal(calls[0][1].p_new_token_hash, null)
  assert.equal(calls[0][1].p_founder_email, '')
})

test('closed, full, missing or oversized uploads are refused', async () => {
  await assert.rejects(server.submitEntry(fakeDb().db, competition({ submission_closes_at: '2020-01-01T00:00:00Z' }), input, null), /closed/)
  await assert.rejects(server.submitEntry(fakeDb({ rpc: { error: 'full' } }).db, competition(), input, null), /full/)
  await assert.rejects(server.submitEntry(fakeDb({ uploadSize: null }).db, competition(), input, null), /Upload your deck again/)
  const big = fakeDb({ uploadSize: 501 * 1024 * 1024 })
  await assert.rejects(server.submitEntry(big.db, competition(), input, null), /over 500 MB/)
  assert.deepEqual(big.removed, [path])
  await assert.rejects(server.submitEntry(fakeDb({ rpc: { error: 'invalid-entry' } }).db, competition(), input, rules.newToken()), /replace link is not valid/)
  await assert.rejects(server.submitEntry(fakeDb({ rpc: null }).db, competition(), input, null), /could not be saved/)
  await assert.rejects(server.createUpload(fakeDb().db, competition(), 501 * 1024 * 1024, 'application/pdf'), /over 500 MB/)
  // The old 40 MB ceiling is gone: a large deck gets an upload address.
  assert.ok(rules.isUploadPath((await server.createUpload(fakeDb().db, competition(), 180 * 1024 * 1024, 'application/pdf')).path, COHORT))
  await assert.rejects(server.createUpload(fakeDb().db, competition(), 100, 'image/png'), /Upload a PDF or a PowerPoint file/)
  // A PowerPoint deck is stored with its own ending, which is how every reader knows what it is.
  const powerPoint = await server.createUpload(fakeDb().db, competition(), 100, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
  assert.match(powerPoint.path, /\.pptx$/); assert.ok(rules.isUploadPath(powerPoint.path, COHORT))
  assert.ok(!rules.isUploadPath(powerPoint.path.replace(/pptx$/, 'exe'), COHORT))
  // An old .ppt gets an upload address, but is only saved as the PDF the site makes from it.
  const legacy = await server.createUpload(fakeDb().db, competition(), 100, 'application/vnd.ms-powerpoint')
  assert.match(legacy.path, /\.ppt$/); assert.ok(rules.isUploadPath(legacy.path, COHORT))
  await assert.rejects(server.submitEntry(fakeDb().db, competition(), { ...input, path: legacy.path }, null), /old PowerPoint file could not be converted/)
  const upload = await server.createUpload(fakeDb().db, competition(), 100, 'application/pdf')
  assert.ok(rules.isUploadPath(upload.path, COHORT))
  assert.equal(upload.token, 'upload-token')
})

test('public competition data carries no ids, owners or tokens', () => {
  const view = server.publicCompetition(competition({ tracks: ['Health'], submission_closes_at: '2099-01-01T00:00:00Z' }))
  assert.deepEqual(Object.keys(view).sort(), ['closesAt', 'description', 'name', 'opensAt', 'state', 'tracks'])
  assert.equal(view.state, 'open')
})

test('managers see the link with copy, open and turn off, or a create button when off', () => {
  const on = renderToStaticMarkup(React.createElement(TeamSubmitLink, { cohort: { cohort_id: 't1', name: 'T', submit_token: 'abcdefghijklmnopqrstuvwxyz012345', tracks: ['Health'], submission_closes_at: null }, origin: 'https://trieval.example', onSaved: () => {} }))
  assert.match(on, /value="https:\/\/trieval\.example\/submit\/abcdefghijklmnopqrstuvwxyz012345"/)
  for (const part of ['Copy', 'Open', 'Turn off link', 'No deadline yet', 'Save tracks', 'value="Health"']) assert.ok(on.includes(part), part)
  const off = renderToStaticMarkup(React.createElement(TeamSubmitLink, { cohort: { cohort_id: 't1', name: 'T', submit_token: null }, origin: 'https://x', onSaved: () => {} }))
  assert.match(off, /Create submit link/)
  assert.doesNotMatch(off, /\/submit\//)
  assert.equal(submitLinkUrl('tok', 'https://a.b/'), 'https://a.b/submit/tok')
})

test('the founder page takes a PDF or a PowerPoint deck, and says what to do with anything else', () => {
  assert.equal(fileProblem(null), 'Choose your deck (PDF or PowerPoint).')
  assert.equal(fileProblem({ name: 'deck.PDF', type: '', size: 10 }), null)
  assert.equal(fileProblem({ name: 'deck.pptx', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', size: 10 }), null)
  assert.equal(fileProblem({ name: 'Deck.PPTX', type: '', size: 180 * 1024 * 1024 }), null)
  // An old .ppt is taken too: the site converts it to PDF before it is saved.
  assert.equal(fileProblem({ name: 'deck.ppt', type: 'application/vnd.ms-powerpoint', size: 10 }), null)
  assert.match(fileProblem({ name: 'deck.pps', type: '', size: 10 }), /PowerPoint show or template/)
  assert.match(fileProblem({ name: 'deck.key', type: '', size: 10 }), /Keynote file\. Export it as PowerPoint or PDF/)
  assert.equal(fileProblem({ name: 'deck.docx', type: '', size: 10 }), 'Upload a PDF or a PowerPoint file.')
  assert.equal(fileProblem({ name: 'deck.pdf', type: 'application/pdf', size: 501 * 1024 * 1024 }), 'The file is over 500 MB.')
})

test('the founder page shows the deadline, the form and a replace form for a returning founder', () => {
  const { FounderSubmitForm } = loadWebSource('components/teams/founder-submit-form.tsx', { '@/lib/supabase': { supabase: {} } })
  const competition = { name: 'Spring Challenge', description: 'Pitch by Friday.', opensAt: null, closesAt: '2099-01-20T10:00:00Z', tracks: ['Health', 'Climate'], state: 'open' }
  const fresh = renderToStaticMarkup(React.createElement(FounderSubmitForm, { token: 't', editToken: null, initialData: { competition, entry: null } }))
  for (const part of ['Spring Challenge', 'Pitch by Friday.', 'Open · closes', 'Startup name', 'Your name', 'Email', 'Pick a track', 'Climate', 'Pitch deck', 'One PDF or PowerPoint file, up to 500 MB', 'Send deck', 'you get a private link']) assert.ok(fresh.includes(part), part)
  const back = renderToStaticMarkup(React.createElement(FounderSubmitForm, { token: 't', editToken: 'x'.repeat(32), initialData: { competition, entry: { startupName: 'Nimbus Rx', founderName: 'Ana', track: 'Health', submittedAt: '2026-12-17T10:00:00Z', versions: 2 } } }))
  for (const part of ['Replace your deck', 'value="Nimbus Rx"', 'blank keeps yours', '2 decks sent', 'The latest counts.', 'Replace deck']) assert.ok(back.includes(part), part)
  const closed = renderToStaticMarkup(React.createElement(FounderSubmitForm, { token: 't', editToken: null, initialData: { competition: { ...competition, state: 'closed' }, entry: null } }))
  assert.match(closed, /This team has stopped taking decks\./); assert.match(closed, />Closed</)
  assert.doesNotMatch(closed, /<form/)
})

test('the submit route gets the scoring routes\' time limit and its PDF files are checked at build', () => {
  const route = readFileSync('src/app/api/submit/[token]/route.ts', 'utf8')
  assert.match(route, /export const maxDuration = 300\b/)
  const traces = readFileSync('scripts/verify-scout-traces.mjs', 'utf8')
  assert.match(traces, /'submit\/\[token\]'/)
})
