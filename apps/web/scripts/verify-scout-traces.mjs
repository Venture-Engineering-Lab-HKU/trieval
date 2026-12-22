import assert from 'node:assert/strict'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = fileURLToPath(new URL('../', import.meta.url))
// Scout, research and intelligence call DeepSeek over fetch; the only
// runtime package they load is pdf-parse-fork (reading uploaded files).
const routes = {
  'evaluation-profile-assistant': ['pdf-parse-fork'],
  'versions/[versionId]/growth/competitors/research': ['pdf-parse-fork'],
  'versions/[versionId]/intelligence/[kind]': ['pdf-parse-fork'],
}

// Inspect the actual production output, not just the configuration. This runs
// after local and Vercel builds without importing providers or making requests.
for (const [route, packages] of Object.entries(routes)) {
  const traceFile = path.join(webRoot, '.next/server/app/api/user', route, 'route.js.nft.json')
  const trace = JSON.parse(readFileSync(traceFile, 'utf8'))
  const files = new Set(trace.files.map(file => path.resolve(path.dirname(traceFile), file)))
  for (const name of packages) {
    const packagePath = path.join(webRoot, 'node_modules', name)
    const realPackagePath = realpathSync(packagePath)
    if (lstatSync(packagePath).isSymbolicLink()) {
      assert.ok(files.has(packagePath), `${route}: missing runtime package link for ${name}`)
    }
    assert.ok(files.has(path.join(realPackagePath, 'package.json')), `${route}: missing ${name}/package.json`)
    assert.ok(['index.js', 'index.mjs'].some(file => files.has(path.join(realPackagePath, file))), `${route}: missing ${name} runtime entry`)
    for (const file of files) {
      if (file.startsWith(realPackagePath + path.sep)) assert.ok(existsSync(file), `${route}: missing traced file ${file}`)
    }
    console.log(`[scout-build] /api/user/${route}: ${name} runtime files verified`)
  }
}

// Scoring reads PDFs with pdf-parse (lib/evaluation-agent/question-panel/
// material.ts). pdf.js finds its worker and @napi-rs/canvas by paths the
// tracer cannot follow, so material.ts loads them through pdf-parse/worker.
// Every route that runs scoring must ship these files, or every PDF fails on
// Vercel with "Setting up fake worker failed" (as on 17 Dec 2026).
const scoringRoutes = [
  'evaluations/queue',
  'evaluations/re-evaluate',
  'user/versions/[versionId]/evaluate',
  'user/team-versions/[versionId]/evaluate',
  'user/evaluation-jobs/[jobId]/retry',
  'comparison-groups/[id]/run',
  // Founder submit link: queues the deck and starts a scoring run in-process.
  'submit/[token]',
  // Blind rubric study: reads each deck's pages (blind-rubric/run.ts).
  'cohorts/[id]/rubric',
]
const pdfParseRoot = realpathSync(path.join(webRoot, 'node_modules/pdf-parse'))
const fromPdfParse = createRequire(path.join(pdfParseRoot, 'package.json'))
const scoringFiles = {
  'pdf-parse worker': path.join(pdfParseRoot, 'dist/worker/esm/index.js'),
  'pdf.js worker': fromPdfParse.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs'),
  '@napi-rs/canvas': path.join(path.dirname(fromPdfParse.resolve('@napi-rs/canvas/package.json')), 'index.js'),
}
// The blind rubric study renders PDF pages only; it never reads an uploaded image or a PowerPoint deck.
const readsPagesOnly = new Set(['cohorts/[id]/rubric'])
const sharpEntry = path.join(realpathSync(path.join(webRoot, 'node_modules/sharp')), 'lib/index.js')
for (const route of scoringRoutes) {
  const traceFile = path.join(webRoot, '.next/server/app/api', route, 'route.js.nft.json')
  const trace = JSON.parse(readFileSync(traceFile, 'utf8'))
  const files = new Set(trace.files.map(file => realpathOrSelf(path.resolve(path.dirname(traceFile), file))))
  for (const [label, file] of Object.entries(scoringFiles)) {
    assert.ok(files.has(file), `/api/${route}: missing ${label} (${file})`)
  }
  // Pictures from an uploaded image or a PowerPoint deck are scaled with sharp
  // (lib/media/reader-picture.ts). It needs its own code and the native
  // library built for the machine the function runs on.
  if (!readsPagesOnly.has(route)) {
    assert.ok(files.has(sharpEntry), `/api/${route}: missing sharp (${sharpEntry})`)
    assert.ok([...files].some(file => /@img[+/]sharp-[a-z0-9-]+[\\/].*\.node$/.test(file)), `/api/${route}: missing sharp's native library`)
  }
  console.log(`[scoring-build] /api/${route}: PDF reading files verified`)
}

// PowerPoint to PDF: when LibreOffice was prepared (scripts/prepare-libreoffice.mjs), the convert route
// must carry all of it, and no other route may (each would grow by 200 MB and stop deploying).
const loDir = path.join(webRoot, 'lo')
if (existsSync(path.join(loDir, 'lo.pack.br'))) {
  const traced = (route) => new Set(JSON.parse(readFileSync(path.join(webRoot, '.next/server/app/api', route, 'route.js.nft.json'), 'utf8')).files
    .map(file => path.resolve(path.join(webRoot, '.next/server/app/api', route), file)))
  const convert = traced('decks/convert')
  for (const file of ['lo.pack.br', 'manifest.json']) assert.ok(convert.has(path.join(loDir, file)), `/api/decks/convert: missing lo/${file}`)
  assert.ok([...convert].some(file => file.startsWith(path.join(loDir, 'static/syslib') + path.sep)), '/api/decks/convert: missing the system libraries')
  assert.ok([...convert].some(file => file.startsWith(path.join(loDir, 'static/fonts') + path.sep)), '/api/decks/convert: missing the fonts')
  for (const route of scoringRoutes) assert.ok(![...traced(route)].some(file => file.startsWith(loDir + path.sep)), `/api/${route}: must not carry LibreOffice`)
  // With LibreOffice the convert route is about 220 MB of Vercel's 250 MB; the scoring libraries would push it over.
  const heavy = [...convert].filter(file => /node_modules[\\/](?:\.pnpm[\\/])?(?:pdf-parse|pdfjs-dist|@napi-rs|sharp|@img)/.test(file))
  assert.equal(heavy.length, 0, `/api/decks/convert must not import the scoring code; it carries ${heavy.length} files such as ${heavy[0]}`)
  const manifest = JSON.parse(readFileSync(path.join(loDir, 'manifest.json'), 'utf8'))
  console.log(`[convert-build] /api/decks/convert: LibreOffice ${manifest.version} verified (${manifest.packedMb} MB packed, ${manifest.staticMb} MB of libraries and fonts)`)
} else {
  console.log('[convert-build] LibreOffice is not in this build: PowerPoint decks are read directly, not converted to PDF')
}

function realpathOrSelf(file) {
  try {
    return realpathSync(file)
  } catch {
    return file
  }
}
