import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

const projectUrl = 'https://project.supabase.co'
const deckUrl = `${projectUrl}/storage/v1/object/public/pitch-decks/owner/deck-1.pdf`

function withProject(t) {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = projectUrl
  t.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous
  })
}

function signingClient(calls, result = { data: { signedUrl: `${projectUrl}/storage/v1/object/sign/pitch-decks/owner/deck-1.pdf?token=t` }, error: null }) {
  return { storage: { from: bucket => ({ createSignedUrl: async (objectPath, seconds) => { calls.push({ bucket, objectPath, seconds }); return result } }) } }
}

test('saved Storage links map to private deck objects; other links pass through', t => {
  withProject(t)
  const { materialStorageObject, isPrivateMaterialUrl } = loadWebSource('lib/workspace/material-storage.ts')
  assert.deepEqual(materialStorageObject(deckUrl), { bucket: 'pitch-decks', path: 'owner/deck-1.pdf' })
  assert.deepEqual(materialStorageObject(`${projectUrl}/storage/v1/object/sign/pitch-decks/a%20b.pdf?token=x`), { bucket: 'pitch-decks', path: 'a b.pdf' })
  assert.deepEqual(materialStorageObject(`${projectUrl}/storage/v1/object/public/pitch-deck/old.pdf`), { bucket: 'pitch-deck', path: 'old.pdf' })
  for (const url of [
    'https://trieval.vercel.app/examples/blossomtech.pdf', '/examples/blossomtech.pdf', 'https://www.youtube.com/watch?v=abc',
    `${projectUrl}/storage/v1/object/public/research-artifacts/a.pdf`, 'https://other.supabase.co/storage/v1/object/public/pitch-decks/a.pdf',
    `${projectUrl}/storage/v1/object/public/pitch-decks/owner/%2e%2e%2fa.pdf`, 'https://u:p@project.supabase.co/storage/v1/object/public/pitch-decks/a.pdf', '', null,
  ]) assert.equal(materialStorageObject(url), null, String(url))
  assert.equal(isPrivateMaterialUrl(deckUrl), true)
  assert.equal(isPrivateMaterialUrl('https://www.youtube.com/watch?v=abc'), false)
})

test('server reads sign a short-lived link with the service role and never fall back to the public address', async t => {
  withProject(t)
  const calls = []
  const service = (client, t) => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (client) process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'; else delete process.env.SUPABASE_SERVICE_ROLE_KEY
    t.after(() => { if (key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = key })
    return { '@supabase/supabase-js': { createClient: (url, keyArg) => { assert.equal(url, projectUrl); assert.equal(keyArg, 'service-key'); return client } } }
  }
  const { materialReadUrl, fetchMaterial } = loadWebSource('lib/workspace/material-storage-server.ts', service(signingClient(calls), t))
  const signed = await materialReadUrl(deckUrl)
  assert.match(signed, /\/object\/sign\/pitch-decks\/owner\/deck-1\.pdf\?token=t$/)
  assert.deepEqual(calls, [{ bucket: 'pitch-decks', objectPath: 'owner/deck-1.pdf', seconds: 300 }])
  assert.equal(await materialReadUrl('https://www.youtube.com/watch?v=abc'), 'https://www.youtube.com/watch?v=abc')
  assert.equal(calls.length, 1, 'non-Storage links are not signed')
  await materialReadUrl(deckUrl, { seconds: 900 })
  assert.equal(calls.at(-1).seconds, 900)

  const fetched = []
  t.mock.method(globalThis, 'fetch', async url => { fetched.push(url); return new Response('%PDF-') })
  await fetchMaterial(deckUrl)
  assert.equal(fetched.length, 1)
  assert.notEqual(fetched[0], deckUrl, 'the saved public address is never downloaded')

  const failing = loadWebSource('lib/workspace/material-storage-server.ts', service(signingClient([], { data: null, error: { message: 'Object not found' } }), t))
  await assert.rejects(failing.materialReadUrl(deckUrl), /Could not sign the deck file \(Object not found\)/)
  const unconfigured = loadWebSource('lib/workspace/material-storage-server.ts', service(null, t))
  await assert.rejects(unconfigured.materialReadUrl(deckUrl), /SUPABASE_SERVICE_ROLE_KEY/)
  const callerScoped = []
  assert.match(await unconfigured.materialReadUrl(deckUrl, { db: signingClient(callerScoped) }), /token=t$/)
  assert.equal(callerScoped.length, 1, 'without the service key the caller-scoped client signs under RLS')
})

function cleanupDb({ due, removeErrors = new Set(), marked }) {
  const log = { removed: [], finished: [] }
  const db = {
    rpc: async (name, args) => {
      if (name === 'due_competition_material') return { data: due.shift() ?? [], error: null }
      if (name === 'finish_competition_material_deletion') { log.finished.push(args.p_deck_ids); return { data: marked ?? args.p_deck_ids.length, error: null } }
      throw new Error(`unexpected rpc ${name}`)
    },
    storage: { from: bucket => ({ remove: async paths => {
      log.removed.push({ bucket, paths })
      return removeErrors.has(bucket) ? { data: null, error: { message: 'Storage unavailable' } } : { data: paths.map(name => ({ name })), error: null }
    } }) },
  }
  return { db, log }
}

test('clean-up removes files first, marks only decks whose files are gone, and retries the rest next run', async () => {
  const { deleteDueCompetitionMaterial, runCompetitionMaterialCleanup } = loadWebSource('lib/workspace/material-retention.ts')
  const rows = [
    { deck_id: 'd1', bucket_id: 'pitch-decks', object_name: 'a.pdf' },
    { deck_id: 'd2', bucket_id: null, object_name: null },
    { deck_id: 'd3', bucket_id: 'pitch-decks', object_name: 'v.mp4' },
    { deck_id: 'd3', bucket_id: 'pitch-decks', object_name: 'v.mp3' },
    { deck_id: 'd4', bucket_id: 'pitch-deck', object_name: 'old.pdf' },
  ]
  const ok = cleanupDb({ due: [rows] })
  assert.deepEqual(await deleteDueCompetitionMaterial(ok.db, 200), { decks: 4, files: 4, failedFiles: 0, done: true })
  assert.deepEqual(ok.log.removed, [{ bucket: 'pitch-decks', paths: ['a.pdf', 'v.mp4', 'v.mp3'] }, { bucket: 'pitch-deck', paths: ['old.pdf'] }])
  assert.deepEqual(ok.log.finished, [['d1', 'd2', 'd3', 'd4']])

  const partial = cleanupDb({ due: [rows], removeErrors: new Set(['pitch-deck']) })
  assert.deepEqual(await deleteDueCompetitionMaterial(partial.db, 200), { decks: 3, files: 3, failedFiles: 1, done: true })
  assert.deepEqual(partial.log.finished, [['d1', 'd2', 'd3']], 'the deck whose file stayed is not marked')

  const empty = cleanupDb({ due: [[]] })
  assert.deepEqual(await deleteDueCompetitionMaterial(empty.db), { decks: 0, files: 0, failedFiles: 0, done: true })
  assert.deepEqual(empty.log.finished, [])

  const full = Array.from({ length: 200 }, (_, index) => ({ deck_id: `full-${index}`, bucket_id: null, object_name: null }))
  const runs = cleanupDb({ due: [full, [{ deck_id: 'last', bucket_id: null, object_name: null }]] })
  assert.deepEqual(await runCompetitionMaterialCleanup(runs.db), { decks: 201, files: 0, failedFiles: 0, batches: 2, done: true })
})

test('the daily clean-up route needs CRON_SECRET; a super admin can run it now', async t => {
  const previous = process.env.CRON_SECRET
  t.after(() => { if (previous === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous })
  const { NextRequest } = await import('next/server.js')
  const ran = []
  const route = loadWebSource('app/api/admin/deck-retention/route.ts', {
    '@/lib/server-auth': {
      createServiceRoleClient: () => ({ service: true }),
      superAdminOnly: () => ['super_admin'],
      requireRole: async request => request.headers.get('authorization') === 'Bearer admin-token'
        ? { user: { id: 'admin' } }
        : { response: Response.json({ error: 'Forbidden' }, { status: 403 }) },
    },
    '@/lib/workspace/material-retention': { runCompetitionMaterialCleanup: async db => { ran.push(db); return { decks: 2, files: 3, failedFiles: 0, batches: 1, done: true } } },
  })
  const request = auth => new NextRequest('https://trieval.test/api/admin/deck-retention', { headers: auth ? { authorization: auth } : {} })
  delete process.env.CRON_SECRET
  assert.equal((await route.GET(request('Bearer anything'))).status, 503)
  process.env.CRON_SECRET = 'cron-secret'
  assert.equal((await route.GET(request())).status, 401)
  assert.equal((await route.GET(request('Bearer wrong-secret'))).status, 401)
  const cron = await route.GET(request('Bearer cron-secret'))
  assert.equal(cron.status, 200)
  assert.deepEqual(await cron.json(), { decks: 2, files: 3, failedFiles: 0, batches: 1, done: true })
  assert.equal((await route.POST(new NextRequest('https://trieval.test/api/admin/deck-retention', { method: 'POST' }))).status, 403)
  assert.equal((await route.POST(new NextRequest('https://trieval.test/api/admin/deck-retention', { method: 'POST', headers: { authorization: 'Bearer admin-token' } }))).status, 200)
  assert.equal(ran.length, 2)
  const vercel = JSON.parse(readFileSync(path.resolve('vercel.json'), 'utf8'))
  assert.deepEqual(vercel.crons, [{ path: '/api/admin/deck-retention', schedule: '0 3 * * *' }], 'Hobby allows one run a day')
})

test('no reader downloads or links a saved deck address directly', () => {
  const read = file => readFileSync(path.resolve('src', file), 'utf8')
  for (const file of [
    'lib/evaluation-agent/job-runner.ts', 'lib/evaluation-agent/deck-reader.ts', 'lib/evaluation-agent/gemini-production-reviewer.ts',
    'lib/evaluation/evaluation-generator.ts', 'app/api/decks/[id]/extract-text/route.ts', 'lib/media/gemini-video.ts',
  ]) {
    const source = read(file)
    assert.match(source, /fetchMaterial\(/, `${file} reads through a signed link`)
    assert.doesNotMatch(source, /await fetch\((?:deck\.file_url|fileUrl|sourceUrl)\)/, file)
  }
  assert.match(read('lib/ocr/deck-ocr.ts'), /materialReadUrl\(typedDeck\.file_url/, 'the OCR service receives a signed link')
  for (const file of [
    'components/admin/comparison/pdf-preview-modal.tsx', 'components/evaluation/review-workspace.tsx', 'components/evaluation/review-request-detail.tsx',
    'components/submissions/submission-report-workspace.tsx', 'components/submissions/submission-action-plan.tsx', 'app/user/reviews/[id]/page.tsx',
  ]) assert.doesNotMatch(read(file), /(?:href|src)=\{(?:deck|branch)?\.?(?:file_url|fileUrl|materialUrl)\}/, `${file} links through a signed URL`)
})

test('browser links sign under the viewer\'s own session and private files never render their saved address', async t => {
  withProject(t)
  const calls = []
  const supabase = { storage: { from: bucket => ({ createSignedUrl: async (objectPath, seconds, options) => {
    calls.push({ bucket, objectPath, seconds, options })
    return objectPath === 'gone.pdf' ? { data: null, error: { message: 'Object not found' } } : { data: { signedUrl: 'https://signed.example/deck?token=t' }, error: null }
  } }) } }
  const hook = loadWebSource('hooks/use-material-url.ts', { '@/lib/supabase': { supabase } })
  assert.equal(await hook.signMaterialUrl(deckUrl, { download: 'Deck.pdf' }), 'https://signed.example/deck?token=t')
  assert.deepEqual(calls, [{ bucket: 'pitch-decks', objectPath: 'owner/deck-1.pdf', seconds: 600, options: { download: 'Deck.pdf' } }])
  assert.equal(await hook.signMaterialUrl(`${projectUrl}/storage/v1/object/public/pitch-decks/gone.pdf`), null, 'a deleted or unreadable file gives no link')
  assert.equal(await hook.signMaterialUrl('/examples/blossomtech.pdf'), '/examples/blossomtech.pdf')
  assert.equal(calls.length, 2)

  const { MaterialLink } = loadWebSource('components/submissions/material-link.tsx', { '@/lib/supabase': { supabase } })
  const privateLink = renderToStaticMarkup(React.createElement(MaterialLink, { fileUrl: deckUrl, target: '_blank', rel: 'noreferrer' }, 'Open'))
  assert.match(privateLink, /href="#"/)
  assert.doesNotMatch(privateLink, /storage\/v1\/object\/public|target=/)
  const exampleLink = renderToStaticMarkup(React.createElement(MaterialLink, { fileUrl: '/examples/blossomtech.pdf', downloadName: 'Blossom.pdf' }, 'Download'))
  assert.match(exampleLink, /href="\/examples\/blossomtech\.pdf"[^>]*download="Blossom\.pdf"/)
})
