import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

const CODEBOOK_VARIABLES = [
  ['problem_section_added', '0/1: A8 adds a problem section not present in A5.'],
  ['solution_section_added', '0/1: A8 adds a solution/product section not present in A5.'],
  ['customer_section_added', '0/1: A8 adds a customer/user/segment section not present in A5.'],
  ['market_section_added', '0/1: A8 adds a market/opportunity section not present in A5.'],
  ['competition_section_added', '0/1: A8 adds a competition/competitor section not present in A5.'],
  ['business_model_section_added', '0/1: A8 adds revenue/pricing/business model content not present in A5.'],
  ['traction_section_added', '0/1: A8 adds traction/progress/metrics content not present in A5.'],
  ['financials_section_added', '0/1: A8 adds financials/fundraising/ask/use-of-funds content not present in A5.'],
  ['problem_section_substantially_revised', '0/1: problem content is materially changed, clarified, narrowed, or reframed.'],
  ['solution_section_substantially_revised', '0/1: solution/product content is materially changed, clarified, narrowed, or reframed.'],
  ['customer_section_substantially_revised', '0/1: customer/user content is materially changed, clarified, narrowed, or reframed.'],
  ['market_section_substantially_revised', '0/1: market content is materially changed, clarified, narrowed, or reframed.'],
  ['competition_section_substantially_revised', '0/1: competition content is materially changed, clarified, narrowed, or reframed.'],
  ['business_model_section_substantially_revised', '0/1: business model content is materially changed.'],
  ['traction_section_substantially_revised', '0/1: traction/progress/metrics content is materially changed.'],
  ['team_section_substantially_revised', '0/1: team/advisor content is materially changed.'],
  ['customer_evidence_added', '0/1: A8 adds interviews, surveys, pilots, quotes, usage proof, validation, or testimonials.'],
  ['quantitative_data_added', '0/1: A8 adds new quantitative claims, market numbers, financial numbers, traction metrics, or numeric evidence.'],
  ['competitor_comparison_added', '0/1: A8 adds named competitors, alternatives, competitor matrix/map/table, or feature comparison.'],
  ['value_proposition_substantially_revised', '0/1: core value proposition, positioning, or benefit framing is substantially revised.'],
  ['target_customer_narrowed_or_specified', '0/1: A8 narrows, specifies, or clarifies target customer/persona/segment/ICP.'],
  ['gtm_strategy_added_or_detailed', '0/1: A8 adds or materially details go-to-market, channels, sales, marketing, launch, or acquisition strategy.'],
  ['visual_design_overhauled', '0/1: A8 has a broad visual redesign, new template, typography, color system, or layout system.'],
  ['stock_photos_or_logos_added', '0/1: A8 adds stock/decorative photos or additional logos.'],
  ['slide_order_reorganized', '0/1: slide sequence is reorganized beyond simple additions/deletions.'],
  ['cover_slide_redesigned', '0/1: cover/title slide is visually redesigned.'],
  ['bullet_format_changed_without_content_change', '0/1: bullet/paragraph formatting changes but substantive content is unchanged.'],
  ['a5_slide_count', 'integer: number of A5 PDF pages/slides.'],
  ['a8_slide_count', 'integer: number of A8 PDF pages/slides.'],
  ['slides_added_net', 'integer: A8 slide count minus A5 slide count.'],
  ['slides_with_substantive_new_content', 'integer: count of A8 slides with substantive content not present in A5.'],
  ['overall_change_magnitude', '1-5: overall amount of change from A5 to A8.'],
  ['substantive_change_magnitude', '1-5: content/business/story change from A5 to A8.'],
  ['surface_change_magnitude', '1-5: visual/design/formatting change from A5 to A8.'],
  ['change_summary', 'short factual summary of the most important A5-to-A8 changes.'],
]

function parseArgs(argv) {
  const args = { model: 'gemini-2.5-flash', timeoutMs: 600000, maxOutputTokens: 8192, pdfOverrides: null, a8Parts: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = argv[i + 1]
    if (arg === '--pair-plan') { args.pairPlan = next; i += 1 }
    else if (arg === '--out-dir') { args.outDir = next; i += 1 }
    else if (arg === '--team') { args.team = next; i += 1 }
    else if (arg === '--model') { args.model = next; i += 1 }
    else if (arg === '--pdf-overrides') { args.pdfOverrides = next; i += 1 }
    else if (arg === '--a8-parts') { args.a8Parts = next.split(',').map((part) => part.trim()).filter(Boolean); i += 1 }
    else if (arg === '--max-output-tokens') { args.maxOutputTokens = Number.parseInt(next, 10); i += 1 }
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (!args.pairPlan || !args.outDir || !args.team) throw new Error('Usage: node scripts/repair-single-pair-direct-gemini.mjs --pair-plan plan.csv --out-dir output_dir --team "Team" [--pdf-overrides overrides.csv]')
  return args
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    const next = text[i + 1]
    if (quoted) {
      if (char === '"' && next === '"') { field += '"'; i += 1 }
      else if (char === '"') quoted = false
      else field += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = '' }
    else field += char
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row) }
  return rows.filter((row) => row.some((cell) => String(cell || '').trim()))
}

function rowsToObjects(rows) {
  const headers = rows[0] || []
  return rows.slice(1).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
}

function stableId(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 16)
}

function pairKey(row) {
  return stableId(`${row.cohort}|${row.team_id}|${row.team_name}|${row.a5_local_path}|${row.a8_local_path}`)
}

async function pathExists(filePath) {
  try { await fs.access(filePath); return true } catch { return false }
}

async function loadLocalEnv(cwd) {
  for (const envPath of [path.join(cwd, '.env.local'), path.join(cwd, '.env'), path.resolve(cwd, '../vcdeck/.env.local'), path.resolve(cwd, '../vcdeck/.env')]) {
    if (!await pathExists(envPath)) continue
    const text = await fs.readFile(envPath, 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const equals = line.indexOf('=')
      if (equals <= 0) continue
      const key = line.slice(0, equals).trim()
      let value = line.slice(equals + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
      if (process.env[key] === undefined) process.env[key] = value
    }
  }
}

async function loadPdfOverrides(cwd, filePath) {
  if (!filePath) return new Map()
  const rows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, filePath), 'utf8')))
  return new Map(rows.filter((row) => row.local_path && row.override_local_path).map((row) => [row.local_path, row.override_local_path]))
}

async function resolveLocalPdfPath(cwd, localPath, overrides) {
  if (overrides.has(localPath)) {
    const overridePath = path.resolve(cwd, overrides.get(localPath))
    if (await pathExists(overridePath)) return overridePath
  }
  const directPath = path.resolve(cwd, localPath)
  if (await pathExists(directPath)) return directPath
  if (String(localPath).startsWith('downloads/')) {
    const movedPath = path.resolve(cwd, 'downloads/vcdeck_downloads', String(localPath).slice('downloads/'.length))
    if (await pathExists(movedPath)) return movedPath
  }
  return directPath
}

function fetchWithTimeout(url, options = {}, timeoutMs = 600000) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timeout))
}

async function uploadPdfFile(pdfBytes, displayName, options) {
  const boundary = `----GeminiBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const enc = new TextEncoder()
  const preamble = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`)
  const postamble = enc.encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(preamble.length + pdfBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(pdfBytes, preamble.length)
  body.set(postamble, preamble.length + pdfBytes.length)
  const response = await fetchWithTimeout(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${options.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}`, 'X-Goog-Upload-Protocol': 'multipart' },
    body,
  }, options.timeoutMs)
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini upload failed: ${payload?.error?.message || response.status}`)
  return payload.file
}

async function waitForFileActive(fileName, options) {
  for (const delay of [1000, 2000, 3000, 5000, 8000, 10000]) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${options.apiKey}`, {}, options.timeoutMs)
    const payload = await response.json().catch(() => null)
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName, options) {
  await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${options.apiKey}`, { method: 'DELETE' }, options.timeoutMs).catch(() => undefined)
}

function parseJsonFromText(text) {
  try { return JSON.parse(text) } catch {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('Gemini returned non-JSON content')
    return JSON.parse(match[0])
  }
}

async function generateJson(parts, options) {
  const response = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent?key=${options.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: options.maxOutputTokens },
    }),
  }, options.timeoutMs)
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini analysis failed: ${payload?.error?.message || response.status}`)
  const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim() || ''
  return parseJsonFromText(text)
}

function promptForPair(pair) {
  const variableSpec = Object.fromEntries(CODEBOOK_VARIABLES)
  const shape = Object.fromEntries(CODEBOOK_VARIABLES.map(([name]) => [name, '']))
  return `Code A5-to-A8 pitch deck changes for one startup research pair.
Use only the two attached PDFs. A5 is the before deck. A8 is the after deck.
Return every variable exactly once. Binary values must be 0/1. Counts and ratings must be integers. No justifications.

Metadata: ${JSON.stringify({ team_name: pair.team_name, a5_file: pair.a5_file_title, a8_file: pair.a8_file_title, a5_page_count: pair.a5_page_count, a8_page_count: pair.a8_page_count })}
Variables: ${JSON.stringify(variableSpec)}

Return strictly valid JSON:
{
  "codebook_variables": ${JSON.stringify(shape)},
  "overall_change_summary": "short factual summary",
  "confidence_overall": "low/medium/high",
  "LLM_handled_well": "yes/no",
  "manual_review_flags": []
}`
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  await loadLocalEnv(cwd)
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY')
  const rows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.pairPlan), 'utf8')))
  const pair = rows.find((row) => row.team_name === args.team && row.run_final_analysis === '1')
  if (!pair) throw new Error(`No runnable pair found for team: ${args.team}`)
  const overrides = await loadPdfOverrides(cwd, args.pdfOverrides)
  const startedAt = performance.now()
  let a5File = null
  let a8File = null
  const extraA8Files = []
  try {
    const a5Path = await resolveLocalPdfPath(cwd, pair.a5_local_path, overrides)
    const a8Path = await resolveLocalPdfPath(cwd, pair.a8_local_path, overrides)
    a5File = await uploadPdfFile(new Uint8Array(await fs.readFile(a5Path)), `A5 ${pair.a5_file_title}`, { apiKey, timeoutMs: args.timeoutMs })
    if (args.a8Parts?.length) {
      for (let index = 0; index < args.a8Parts.length; index += 1) {
        const partPath = path.resolve(cwd, args.a8Parts[index])
        extraA8Files.push(await uploadPdfFile(new Uint8Array(await fs.readFile(partPath)), `A8 ${pair.a8_file_title} part ${index + 1}`, { apiKey, timeoutMs: args.timeoutMs }))
      }
    } else {
      a8File = await uploadPdfFile(new Uint8Array(await fs.readFile(a8Path)), `A8 ${pair.a8_file_title}`, { apiKey, timeoutMs: args.timeoutMs })
    }
    if (a5File.state !== 'ACTIVE') await waitForFileActive(a5File.name, { apiKey, timeoutMs: args.timeoutMs })
    if (a8File && a8File.state !== 'ACTIVE') await waitForFileActive(a8File.name, { apiKey, timeoutMs: args.timeoutMs })
    for (const file of extraA8Files) {
      if (file.state !== 'ACTIVE') await waitForFileActive(file.name, { apiKey, timeoutMs: args.timeoutMs })
    }
    const parts = [
      { file_data: { mime_type: 'application/pdf', file_uri: a5File.uri } },
    ]
    if (extraA8Files.length) {
      for (const file of extraA8Files) parts.push({ file_data: { mime_type: 'application/pdf', file_uri: file.uri } })
      parts.push({ text: `${promptForPair(pair)}\n\nImportant: A8 is attached as multiple PDF parts in page order after the A5 PDF. Treat all A8 parts together as one A8 deck.` })
    } else {
      parts.push({ file_data: { mime_type: 'application/pdf', file_uri: a8File.uri } })
      parts.push({ text: promptForPair(pair) })
    }
    const analysis = await generateJson(parts, { apiKey, model: args.model, timeoutMs: args.timeoutMs, maxOutputTokens: args.maxOutputTokens })
    const result = {
      status: 'ok',
      model: args.model,
      duration_ms: Math.round(performance.now() - startedAt),
      pair_key: pairKey(pair),
      analysis: { ...analysis, direct_pair_level_repair: true },
      error: '',
      analyzed_at: new Date().toISOString(),
    }
    const pairCacheDir = path.resolve(cwd, args.outDir, 'pair-cache')
    await fs.mkdir(pairCacheDir, { recursive: true })
    const outPath = path.join(pairCacheDir, `${pairKey(pair)}.json`)
    await fs.writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    console.log(`Wrote direct pair repair cache: ${outPath}`)
  } finally {
    if (a5File?.name) await deleteGeminiFile(a5File.name, { apiKey, timeoutMs: args.timeoutMs })
    if (a8File?.name) await deleteGeminiFile(a8File.name, { apiKey, timeoutMs: args.timeoutMs })
    for (const file of extraA8Files) {
      if (file?.name) await deleteGeminiFile(file.name, { apiKey, timeoutMs: args.timeoutMs })
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
