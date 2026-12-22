import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest, NextResponse } from 'next/server.js'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { LIBREOFFICE } from './prepare-libreoffice.mjs'

const rules = loadWebSource('lib/workspace/presentation-convert.ts')
const pdf = loadWebSource('lib/media/presentation-pdf.ts')

const COHORT = '11111111-1111-4111-8111-111111111111'
const USER_PATH = 'customer-submissions/pdfs/1766390000000-Seed_deck-a1b2c3.pptx'
const FOUNDER_PATH = `competition-submissions/${COHORT}/1766390000000-0123456789abcdef.pptx`
const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345'
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

test('only a PowerPoint file in one of the upload folders can be converted by a signed-in person', () => {
  assert.ok(rules.isUserDeckPath(USER_PATH))
  assert.ok(rules.isUserDeckPath('user-team-versions/deck-1/pdfs/1-old.PPT'))
  for (const path of ['customer-submissions/pdfs/deck.pdf', 'other-bucket-folder/deck.pptx', '/customer-submissions/deck.pptx', 'customer-submissions/../secrets/deck.pptx', 'customer-submissions//deck.pptx', 'customer-submissions/a b.pptx', 'customer-submissions/deck.pptx?x=1', '', null, 42, `competition-submissions/${COHORT}/1-0123456789abcdef.pptx`]) assert.equal(rules.isUserDeckPath(path), false, String(path))
  assert.deepEqual([rules.presentationExtension('Deck.PPTX'), rules.presentationExtension('old.ppt'), rules.presentationExtension('deck.pdf'), rules.presentationExtension(null)], ['pptx', 'ppt', null, null])
  // The PDF is kept beside the file it came from, under the same name.
  assert.equal(rules.convertedPdfPath(USER_PATH), USER_PATH.replace('.pptx', '.pdf'))
  assert.equal(rules.convertedPdfPath('a/b/old.PPT'), 'a/b/old.pdf')
})

test('asking for a conversion returns the PDF, or the reason there is none; it never throws for a deck that could not be converted', async () => {
  const calls = []
  const ok = await rules.convertStoredPresentation(async (url, init) => { calls.push([url, JSON.parse(init.body)]); return json({ file_url: 'https://x/deck.pdf', path: 'a/deck.pdf', pages: 14 }) }, { path: USER_PATH })
  assert.deepEqual(ok, { file_url: 'https://x/deck.pdf', path: 'a/deck.pdf', pages: 14 })
  assert.deepEqual(calls, [['/api/decks/convert', { path: USER_PATH }]])
  assert.ok(rules.isConvertedDeck(ok))
  const cases = [
    [async () => json({ error: 'PowerPoint conversion is not available here.', reason: 'unavailable' }, 503), 'unavailable'],
    [async () => json({ error: 'Too large', reason: 'too-large' }, 413), 'too-large'],
    [async () => json({ error: 'Could not convert', reason: 'failed' }, 422), 'failed'],
    [async () => json({ error: 'Forbidden' }, 403), 'unavailable'],
    [async () => new Response('<html>gateway timeout</html>', { status: 504 }), 'unavailable'],
    [async () => json({ pages: 3 }), 'unavailable'],
    [async () => { throw new Error('Offline') }, 'unavailable'],
  ]
  for (const [request, reason] of cases) {
    const result = await rules.convertStoredPresentation(request, { path: USER_PATH })
    assert.equal(result.reason, reason); assert.ok(result.message); assert.ok(!rules.isConvertedDeck(result))
  }
})

test('a converted deck is saved as its PDF; a .pptx that could not be converted is still used as it is; an old .ppt is refused with what to do', async () => {
  const pptx = { url: 'https://x/deck.pptx', path: USER_PATH, name: 'Seed deck.pptx' }, ppt = { url: 'https://x/old.ppt', path: 'customer-submissions/pdfs/1-old.ppt', name: 'Old.ppt' }
  assert.deepEqual(rules.deckAfterConversion(pptx, { file_url: 'https://x/deck.pdf', path: 'a/deck.pdf', pages: 14 }), { url: 'https://x/deck.pdf', converted: true })
  assert.deepEqual(rules.deckAfterConversion(pptx, { reason: 'unavailable', message: 'x' }), { url: 'https://x/deck.pptx', converted: false })
  assert.deepEqual(rules.deckAfterConversion(pptx, { reason: 'too-large', message: 'x' }), { url: 'https://x/deck.pptx', converted: false })
  assert.throws(() => rules.deckAfterConversion(ppt, { reason: 'unavailable', message: 'x' }), /Old\.ppt is an old PowerPoint file and could not be converted\. Save it as \.pptx or PDF/)
  assert.throws(() => rules.deckAfterConversion(ppt, { reason: 'too-large', message: 'x' }), /Old\.ppt is too large to convert\. Save it as PDF/)
  // A PDF or an image is never sent for conversion.
  let asked = 0
  const request = async () => { asked += 1; return json({ file_url: 'https://x/deck.pdf', path: 'a/deck.pdf', pages: 2 }) }
  assert.equal(await rules.storedDeckUrl(request, { path: 'customer-submissions/pdfs/1-deck.pdf', url: 'https://x/1-deck.pdf', name: 'deck.pdf' }), 'https://x/1-deck.pdf')
  assert.equal(await rules.storedDeckUrl(request, { path: 'customer-submissions/images/1-a.png', url: 'https://x/1-a.png', name: 'a.png' }), 'https://x/1-a.png')
  assert.equal(asked, 0)
  assert.equal(await rules.storedDeckUrl(request, pptx), 'https://x/deck.pdf'); assert.equal(asked, 1)
})

test('on a machine where LibreOffice was not prepared the conversion says so, and nothing is unpacked or started', async () => {
  assert.equal(pdf.presentationPdfAvailable(), false)
  await assert.rejects(pdf.presentationToPdf(new Uint8Array([1, 2, 3]), 'pptx'), error => error.name === 'PresentationPdfError' && error.reason === 'unavailable')
  await assert.rejects(pdf.presentationToPdf(new Uint8Array(pdf.PRESENTATION_PDF.maxInputBytes + 1), 'pptx'), error => error.reason === 'too-large' && /larger than 60 MB/.test(error.message))
  // A refused conversion does not block the next one.
  await assert.rejects(pdf.presentationToPdf(new Uint8Array([1]), 'ppt'), error => error.reason === 'unavailable')
})

test('fonts that are not on the site get a stand-in of the same kind, so a sans-serif deck stays sans-serif', () => {
  const xml = pdf.fontSettings(['/var/task/lo/static/fonts', '/tmp/lo/share/fonts & more'], '/tmp/lo-fontcache')
  assert.ok(xml.startsWith('<?xml version="1.0"?>') && xml.endsWith('</fontconfig>'))
  assert.match(xml, /<dir>\/var\/task\/lo\/static\/fonts<\/dir><dir>\/tmp\/lo\/share\/fonts &amp; more<\/dir><cachedir>\/tmp\/lo-fontcache<\/cachedir>/)
  const standIn = name => xml.match(new RegExp(`<family>${name}</family><prefer><family>([^<]+)</family>`))?.[1]
  assert.deepEqual(['Aptos', 'Segoe UI', 'Helvetica Neue', 'Montserrat', 'Georgia', 'Consolas', 'Microsoft JhengHei', 'PingFang HK', 'Microsoft YaHei', 'Hiragino Sans', 'Malgun Gothic'].map(standIn),
    ['Carlito', 'Carlito', 'Liberation Sans', 'Liberation Sans', 'Liberation Serif', 'Liberation Mono', 'Noto Sans CJK TC', 'Noto Sans CJK TC', 'Noto Sans CJK SC', 'Noto Sans CJK JP', 'Noto Sans CJK KR'])
  // Any other unknown font ends on a plain sans-serif, then Chinese.
  assert.match(xml, /mode="append_last"><string>Liberation Sans<\/string><string>Noto Sans CJK TC<\/string>/)
})

test('the build keeps the parts LibreOffice needs to open a deck and drops only what a headless conversion never uses', () => {
  const rpm = name => `${name}-26.8.3.1-1.x86_64.rpm`
  for (const kept of ['libobasis26.8-core', 'libobasis26.8-impress', 'libobasis26.8-draw', 'libobasis26.8-images', 'libobasis26.8-graphicfilter', 'libobasis26.8-ooofonts', 'libobasis26.8-en-US', 'libreoffice26.8', 'libreoffice26.8-impress', 'libreoffice26.8-ure']) assert.ok(!LIBREOFFICE.skipPackages.test(rpm(kept)), kept)
  for (const skipped of ['libobasis26.8-kde-integration', 'libobasis26.8-gnome-integration', 'libobasis26.8-firebird', 'libobasis26.8-onlineupdate', 'libreoffice26.8-dict-en', 'libobasis26.8-extension-pdf-import']) assert.ok(LIBREOFFICE.skipPackages.test(rpm(skipped)), skipped)
  // Removing the word processor, spreadsheet or scripting libraries made LibreOffice refuse every deck (22 December 2026).
  for (const needed of ['libswlo.so', 'libsclo.so', 'libscriptframe.so', 'libbasprovlo.so', 'libdbalo.so', 'libmergedlo.so', 'libsdlo.so', 'libpdffilterlo.so', 'libcuilo.so']) assert.ok(!LIBREOFFICE.removeLibraries.test(needed), needed)
  for (const unused of ['libvclplug_gtk3lo.so', 'libvclplug_gtk4lo.so', 'libvclplug_kf6lo.so', 'libvclplug_qt6lo.so', 'libavmediagst.so', 'python-core-3.11.14']) assert.ok(LIBREOFFICE.removeLibraries.test(unused), unused)
  assert.ok(!LIBREOFFICE.removeFiles.test('share/config/images_colibre.zip') && LIBREOFFICE.removeFiles.test('share/config/images_breeze_dark.zip') && !LIBREOFFICE.removeFiles.test('share/config/soffice.cfg'))
  for (const core of ['libc.so.6', 'libm.so.6', 'ld-linux-x86-64.so.2', 'libpthread.so.0']) assert.ok(LIBREOFFICE.neverCopy.test(core), core)
  for (const copied of ['libsoftokn3.so', 'libfreeblpriv3.so', 'libnss3.so', 'libcairo.so.2', 'libX11.so.6']) assert.ok(!LIBREOFFICE.neverCopy.test(copied), copied)
  assert.match(LIBREOFFICE.url(LIBREOFFICE.version), /^https:\/\/download\.documentfoundation\.org\/libreoffice\/stable\/\d+\.\d+\.\d+\/rpm\/x86_64\/LibreOffice_[\d.]+_Linux_x86-64_rpm\.tar\.gz$/)
  assert.ok(LIBREOFFICE.systemPackages.includes('strace') && LIBREOFFICE.systemPackages.includes('nss') && LIBREOFFICE.systemPackages.includes('google-noto-sans-cjk-ttc-fonts'))
})

// ─── The route ────────────────────────────────────────────────────────────────

function routeFixture({ signedIn = true, available = true, sourceSize = 1000, convert, competition = { cohort_id: COHORT, status: 'active', submission_opens_at: null, submission_closes_at: null }, uploadError = null } = {}) {
  const events = []
  const storage = {
    download: async path => { events.push(['download', path]); return sourceSize === null ? { data: null, error: { message: 'not found' } } : { data: { size: sourceSize, arrayBuffer: async () => new Uint8Array([80, 75, 3, 4]).buffer }, error: null } },
    upload: async (path, data, options) => { events.push(['upload', path, data.length, options]); return { error: uploadError } },
    getPublicUrl: path => ({ data: { publicUrl: `https://storage.example/${path}` } }),
  }
  class PresentationPdfError extends Error { constructor(reason, message) { super(message); this.reason = reason } }
  const route = loadWebSource('app/api/decks/convert/route.ts', {
    '@/lib/server-auth': {
      createServiceRoleClient: () => ({
        storage: { from: bucket => { assert.equal(bucket, 'pitch-decks'); return storage } },
        from: table => { assert.equal(table, 'cohorts'); return { select: () => ({ eq: (column, token) => { assert.equal(column, 'submit_token'); return { maybeSingle: async () => { events.push(['competition', token]); return { data: competition, error: null } } } } }) } },
      }),
      requireRole: async (_request, roles) => { events.push(['auth', roles.length]); return signedIn ? { user: { id: 'u1' } } : { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) } },
    },
    '@/lib/media/presentation-pdf': {
      PresentationPdfError, PRESENTATION_PDF: { maxInputBytes: 60 * 1024 * 1024 }, presentationPdfAvailable: () => available,
      presentationToPdf: async (bytes, extension) => { events.push(['convert', bytes.length, extension]); if (convert) return convert(PresentationPdfError); return { pdf: new Uint8Array(500), pages: 14, ms: 1200, firstUse: false } },
    },
  })
  const post = body => route.POST(new NextRequest('https://trieval.example/api/decks/convert', { method: 'POST', body: JSON.stringify(body) }))
  return { post, events }
}

test('a signed-in person gets the PDF stored beside their deck', async () => {
  const fixture = routeFixture()
  const response = await fixture.post({ path: USER_PATH })
  assert.equal(response.status, 200)
  const pdfPath = USER_PATH.replace('.pptx', '.pdf')
  assert.deepEqual(await response.json(), { file_url: `https://storage.example/${pdfPath}`, path: pdfPath, pages: 14 })
  assert.deepEqual(fixture.events, [['auth', 5], ['download', USER_PATH], ['convert', 4, 'pptx'], ['upload', pdfPath, 500, { contentType: 'application/pdf', upsert: true }]])
})

test('nobody converts without being signed in, and no path outside the upload folders is touched', async () => {
  const anonymous = routeFixture({ signedIn: false })
  assert.equal((await anonymous.post({ path: USER_PATH })).status, 401)
  assert.deepEqual(anonymous.events, [['auth', 5]])
  for (const path of ['customer-submissions/pdfs/deck.pdf', 'scout-private/a.pptx', 'customer-submissions/../x.pptx', FOUNDER_PATH, undefined]) {
    const fixture = routeFixture()
    assert.equal((await fixture.post({ path })).status, 400, String(path))
    assert.deepEqual(fixture.events, [['auth', 5]])
  }
})

test('a founder converts only a file uploaded through their own submit link, with no account', async () => {
  const fixture = routeFixture()
  const response = await fixture.post({ path: FOUNDER_PATH, token: TOKEN })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).path, FOUNDER_PATH.replace('.pptx', '.pdf'))
  assert.deepEqual(fixture.events.map(event => event[0]), ['competition', 'download', 'convert', 'upload'])
  // Another team's folder, a signed-in person's folder, a PDF, a bad or unknown link: nothing is read or written.
  const other = `competition-submissions/22222222-2222-4222-8222-222222222222/1766390000000-0123456789abcdef.pptx`
  for (const [body, status, options] of [[{ path: other, token: TOKEN }, 400], [{ path: USER_PATH, token: TOKEN }, 400], [{ path: FOUNDER_PATH.replace('.pptx', '.pdf'), token: TOKEN }, 400], [{ path: FOUNDER_PATH, token: 'short' }, 404], [{ path: FOUNDER_PATH, token: TOKEN }, 404, { competition: null }],
    // A team that has stopped taking decks converts nothing.
    [{ path: FOUNDER_PATH, token: TOKEN }, 409, { competition: { cohort_id: COHORT, status: 'active', submission_opens_at: null, submission_closes_at: '2020-01-01T00:00:00Z' } }]]) {
    const refused = routeFixture(options)
    assert.equal((await refused.post(body)).status, status, JSON.stringify(body))
    assert.ok(!refused.events.some(event => ['auth', 'download', 'convert', 'upload'].includes(event[0])))
  }
})

test('every reason there is no PDF is told apart, so the page knows whether the deck can still be used', async () => {
  const reason = async (options, body = { path: USER_PATH }) => { const fixture = routeFixture(options), response = await fixture.post(body); return [response.status, (await response.json()).reason, fixture.events.map(event => event[0]).join(',')] }
  // LibreOffice was not prepared (a laptop, or a build that could not fetch it): nothing is downloaded.
  assert.deepEqual(await reason({ available: false }), [503, 'unavailable', 'auth'])
  assert.deepEqual(await reason({ sourceSize: 60 * 1024 * 1024 + 1 }), [413, 'too-large', 'auth,download'])
  assert.deepEqual(await reason({ sourceSize: null }), [404, undefined, 'auth,download'])
  assert.deepEqual(await reason({ convert: Failure => { throw new Failure('failed', 'This PowerPoint file could not be converted to PDF.') } }), [422, 'failed', 'auth,download,convert'])
  assert.deepEqual(await reason({ convert: () => { throw new Error('spawn ENOENT') } }), [500, 'failed', 'auth,download,convert'])
  assert.deepEqual(await reason({ uploadError: { message: 'bucket full' } }), [502, 'failed', 'auth,download,convert,upload'])
})
