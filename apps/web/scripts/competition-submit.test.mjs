import assert from 'node:assert/strict'
import test from 'node:test'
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
const { fileProblem } = loadWebSource('components/competition/founder-submit-form.tsx', { '@/lib/supabase': { supabase: {} } })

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

// A small double for the service-role client: records writes, answers reads.
function fakeDb({ entries = 0, entry = null, decks = [], uploadSize = 2048 } = {}) {
  const writes = []
  const removed = []
  const answer = (table, op, payload) => {
    if (table === 'competition_entries' && op === 'count') return { count: entries, error: null }
    if (table === 'competition_entries' && op === 'read') return { data: entry, error: null }
    if (table === 'decks' && op === 'read') return { data: decks, error: null }
    if (table === 'teams' && op === 'insert') return { data: { team_id: 'team-new' }, error: null }
    if (table === 'decks' && op === 'insert') return { data: { deck_id: 'deck-new' }, error: null }
    return { data: payload ?? null, error: null }
  }
  const db = {
    from(table) {
      let op = 'read'
      let payload
      const chain = {
        select: (_columns, options) => { if (options?.head) op = 'count'; return chain },
        insert: (value) => { op = 'insert'; payload = value; writes.push([table, 'insert', value]); return chain },
        update: (value) => { op = 'update'; payload = value; writes.push([table, 'update', value]); return chain },
        delete: () => { op = 'delete'; writes.push([table, 'delete']); return chain },
        eq: () => chain, order: () => chain, single: () => chain, maybeSingle: () => chain,
        then: (resolve, reject) => Promise.resolve(answer(table, op, payload)).then(resolve, reject),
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
  return { db, writes, removed }
}
const input = { startupName: 'Nimbus Rx', founderName: 'Ana', email: 'ana@x.io', track: null, path }

test('a new founder gets a startup, an entry with a hashed replace token, a deck in the team and a queued score', async () => {
  started.length = 0
  const { db, writes } = fakeDb()
  const result = await server.submitEntry(db, competition(), input, null)
  assert.ok(rules.isToken(result.editToken))
  assert.equal(result.replaced, false)
  const [team, entry, deck] = writes
  assert.deepEqual(team, ['teams', 'insert', { team_name: 'Nimbus Rx', track: null, owner_user_id: 'owner-1', created_by_user_id: 'owner-1' }])
  assert.equal(entry[1], 'insert')
  assert.equal(entry[2].edit_token_hash, rules.hashToken(result.editToken))
  assert.equal(entry[2].founder_email, 'ana@x.io')
  assert.equal(JSON.stringify(writes).includes(result.editToken), false)
  assert.equal(deck[2].cohort_id, COHORT)
  assert.equal(deck[2].branch_order, 1)
  assert.equal(deck[2].version, 'before')
  assert.equal(deck[2].file_url, `https://storage.invalid/pitch-decks/${path}`)
  assert.equal(started[0].deckId, 'deck-new')
  assert.equal(started[0].createdByUserId, 'owner-1')
  assert.deepEqual(started[1], { queued: { jobId: 'job-1', deckId: 'deck-new' } })
})

test('a replace link adds the next version to the same startup; the latest counts', async () => {
  const { db, writes } = fakeDb({ entry: { entry_id: 'e1', team_id: 'team-a', founder_name: 'Ana', teams: { team_name: 'Old', track: null } }, decks: [{ deck_id: 'd1', branch_order: 1, created_at: '' }, { deck_id: 'd2', branch_order: 2, created_at: '' }] })
  const token = rules.newToken()
  const result = await server.submitEntry(db, competition(), { ...input, email: '' }, token)
  assert.deepEqual(result, { editToken: token, replaced: true })
  assert.deepEqual(writes.find(([t, op]) => t === 'competition_entries' && op === 'update')[2], { founder_name: 'Ana' })
  const deck = writes.find(([t, op]) => t === 'decks' && op === 'insert')[2]
  assert.equal(deck.team_id, 'team-a')
  assert.equal(deck.branch_order, 3)
  assert.equal(deck.version, 'after')
  assert.equal(writes.some(([t, op]) => t === 'teams' && op === 'insert'), false)
})

test('closed, full, missing or oversized uploads are refused', async () => {
  await assert.rejects(server.submitEntry(fakeDb().db, competition({ submission_closes_at: '2020-01-01T00:00:00Z' }), input, null), /closed/)
  await assert.rejects(server.submitEntry(fakeDb({ entries: 1000 }).db, competition(), input, null), /full/)
  await assert.rejects(server.submitEntry(fakeDb({ uploadSize: null }).db, competition(), input, null), /Upload your deck again/)
  const big = fakeDb({ uploadSize: 41 * 1024 * 1024 })
  await assert.rejects(server.submitEntry(big.db, competition(), input, null), /over 40 MB/)
  assert.deepEqual(big.removed, [path])
  await assert.rejects(server.submitEntry(fakeDb({ entry: null }).db, competition(), input, rules.newToken()), /replace link is not valid/)
  await assert.rejects(server.createUpload(fakeDb().db, competition(), 41 * 1024 * 1024, 'application/pdf'), /over 40 MB/)
  await assert.rejects(server.createUpload(fakeDb().db, competition(), 100, 'image/png'), /Upload a PDF/)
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

test('the founder page refuses a missing, non-PDF or oversized file before upload', () => {
  assert.equal(fileProblem(null), 'Choose your deck (PDF).')
  assert.equal(fileProblem({ name: 'deck.pptx', type: 'application/vnd.ms-powerpoint', size: 10 }), 'Upload a PDF.')
  assert.equal(fileProblem({ name: 'deck.pdf', type: 'application/pdf', size: 41 * 1024 * 1024 }), 'The PDF is over 40 MB.')
  assert.equal(fileProblem({ name: 'deck.PDF', type: '', size: 10 }), null)
})

test('the founder page shows the deadline, the form and a replace form for a returning founder', () => {
  const { FounderSubmitForm } = loadWebSource('components/competition/founder-submit-form.tsx', { '@/lib/supabase': { supabase: {} } })
  const competition = { name: 'Spring Challenge', description: 'Pitch by Friday.', opensAt: null, closesAt: '2099-01-20T10:00:00Z', tracks: ['Health', 'Climate'], state: 'open' }
  const fresh = renderToStaticMarkup(React.createElement(FounderSubmitForm, { token: 't', editToken: null, initialData: { competition, entry: null } }))
  for (const part of ['Spring Challenge', 'Deadline', 'Submit your deck', 'Startup name', 'Your name', 'Email', 'Pick a track', 'Climate', 'Pitch deck (PDF, up to 40 MB)', 'Submit deck', 'The latest one counts.']) assert.ok(fresh.includes(part), part)
  const back = renderToStaticMarkup(React.createElement(FounderSubmitForm, { token: 't', editToken: 'x'.repeat(32), initialData: { competition, entry: { startupName: 'Nimbus Rx', founderName: 'Ana', track: 'Health', submittedAt: '2026-12-17T10:00:00Z', versions: 2 } } }))
  for (const part of ['Replace your deck', 'value="Nimbus Rx"', 'blank keeps the one you gave', '2 decks sent', 'Replace deck']) assert.ok(back.includes(part), part)
  const closed = renderToStaticMarkup(React.createElement(FounderSubmitForm, { token: 't', editToken: null, initialData: { competition: { ...competition, state: 'closed' }, entry: null } }))
  assert.match(closed, /Submissions are closed\./)
  assert.doesNotMatch(closed, /<form/)
})
