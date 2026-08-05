import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { spawn } from 'node:child_process'

const DEFAULT_PAIR_PLAN = '../pitch_deck_comparison_output/final_pair_plan.csv'
const DEFAULT_OUTPUT_DIR = 'analysis/final-pitch-deck-report'
const DEFAULT_MODEL = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash'
const DEFAULT_REQUEST_TIMEOUT_MS = 600000
const DEFAULT_MAX_OUTPUT_TOKENS = 16384

const SECTION_KEYS = [
  'problem',
  'solution',
  'customer',
  'market',
  'business_model',
  'traction',
  'competition',
  'team',
  'financials_ask',
]

const VISUAL_KEYS = [
  'data_table_count',
  'comparison_matrix_count',
  'chart_graph_count',
  'screenshot_count',
  'photo_count',
  'decorative_photo_count',
  'diagram_flow_count',
  'infographic_count',
  'text_box_card_count',
]

const CODEBOOK_VARIABLES = [
  ['problem_section_added', 'binary 0/1: A8 adds a problem section that was not present in A5.'],
  ['solution_section_added', 'binary 0/1: A8 adds a solution/product section that was not present in A5.'],
  ['customer_section_added', 'binary 0/1: A8 adds a customer/user/segment section that was not present in A5.'],
  ['market_section_added', 'binary 0/1: A8 adds a market/TAM/SAM/SOM/opportunity section that was not present in A5.'],
  ['competition_section_added', 'binary 0/1: A8 adds a competition/competitor/alternatives section that was not present in A5.'],
  ['business_model_section_added', 'binary 0/1: A8 adds a revenue/pricing/business model section that was not present in A5.'],
  ['traction_section_added', 'binary 0/1: A8 adds a traction/progress/metrics section that was not present in A5.'],
  ['financials_section_added', 'binary 0/1: A8 adds financials/fundraising/ask/use-of-funds content that was not present in A5.'],
  ['problem_section_substantially_revised', 'binary 0/1: existing problem content is materially changed, clarified, narrowed, or reframed.'],
  ['solution_section_substantially_revised', 'binary 0/1: existing solution/product content is materially changed, clarified, narrowed, or reframed.'],
  ['customer_section_substantially_revised', 'binary 0/1: existing customer/user content is materially changed, clarified, narrowed, or reframed.'],
  ['market_section_substantially_revised', 'binary 0/1: existing market content is materially changed, clarified, narrowed, or reframed.'],
  ['competition_section_substantially_revised', 'binary 0/1: existing competition content is materially changed, clarified, narrowed, or reframed.'],
  ['business_model_section_substantially_revised', 'binary 0/1: existing revenue/pricing/business model content is materially changed.'],
  ['traction_section_substantially_revised', 'binary 0/1: existing traction/progress/metrics content is materially changed.'],
  ['team_section_substantially_revised', 'binary 0/1: existing team/advisor content is materially changed.'],
  ['customer_evidence_added', 'binary 0/1: A8 adds interviews, surveys, pilots, quotes, testimonials, usage proof, validation, or similar customer evidence.'],
  ['quantitative_data_added', 'binary 0/1: A8 adds new quantitative claims, metrics, market numbers, financial numbers, traction numbers, or other numeric evidence.'],
  ['competitor_comparison_added', 'binary 0/1: A8 adds named competitors, alternatives, competitor table/matrix/map, or feature comparison.'],
  ['value_proposition_substantially_revised', 'binary 0/1: the core value proposition, positioning, or benefit framing is substantially revised.'],
  ['target_customer_narrowed_or_specified', 'binary 0/1: A8 narrows, specifies, or clarifies target customer/persona/segment/ICP.'],
  ['gtm_strategy_added_or_detailed', 'binary 0/1: A8 adds or materially details go-to-market, channels, sales, marketing, launch, distribution, or acquisition strategy.'],
  ['visual_design_overhauled', 'binary 0/1: A8 has an overall visual redesign such as new template, typography, color system, layout system, or substantially different visual identity.'],
  ['stock_photos_or_logos_added', 'binary 0/1: A8 adds stock/decorative photos or additional logos that were not present in A5.'],
  ['slide_order_reorganized', 'binary 0/1: slide sequence is reorganized beyond simple additions/deletions.'],
  ['cover_slide_redesigned', 'binary 0/1: the cover/title slide is visually redesigned.'],
  ['bullet_format_changed_without_content_change', 'binary 0/1: bullet/paragraph formatting changes but substantive content is unchanged.'],
  ['a5_slide_count', 'integer: number of A5 PDF pages/slides.'],
  ['a8_slide_count', 'integer: number of A8 PDF pages/slides.'],
  ['slides_added_net', 'integer: A8 slide count minus A5 slide count.'],
  ['slides_with_substantive_new_content', 'integer: number of A8 slides containing substantive content not present in A5.'],
  ['overall_change_magnitude', 'rating 1-5: overall amount of change from A5 to A8. 1 none, 5 very large.'],
  ['substantive_change_magnitude', 'rating 1-5: amount of content/business/story change from A5 to A8. 1 none, 5 very large.'],
  ['surface_change_magnitude', 'rating 1-5: amount of visual/design/formatting change from A5 to A8. 1 none, 5 very large.'],
  ['change_summary', 'text: concise factual summary of the most important A5-to-A8 changes.'],
]

function parseArgs(argv) {
  const args = {
    pairPlan: DEFAULT_PAIR_PLAN,
    outputDir: DEFAULT_OUTPUT_DIR,
    model: DEFAULT_MODEL,
    limit: null,
    offset: 0,
    deckDelayMs: 10000,
    pairDelayMs: 2000,
    deckConcurrency: 1,
    pairConcurrency: 1,
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    maxOutputTokens: DEFAULT_MAX_OUTPUT_TOKENS,
    maxAttempts: 1,
    forceDecks: false,
    forcePairs: false,
    includeJustifications: false,
    pdfOverrides: null,
    dryRun: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--pair-plan') {
      args.pairPlan = next
      index += 1
    } else if (arg === '--out') {
      args.outputDir = next
      index += 1
    } else if (arg === '--model') {
      args.model = next
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--offset') {
      args.offset = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--deck-delay-ms') {
      args.deckDelayMs = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--pair-delay-ms') {
      args.pairDelayMs = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--deck-concurrency') {
      args.deckConcurrency = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--pair-concurrency') {
      args.pairConcurrency = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--request-timeout-ms') {
      args.requestTimeoutMs = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--max-output-tokens') {
      args.maxOutputTokens = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--max-attempts') {
      args.maxAttempts = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--pdf-overrides') {
      args.pdfOverrides = next
      index += 1
    } else if (arg === '--force-decks') {
      args.forceDecks = true
    } else if (arg === '--force-pairs') {
      args.forcePairs = true
    } else if (arg === '--include-justifications') {
      args.includeJustifications = true
    } else if (arg === '--dry-run') {
      args.dryRun = true
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) throw new Error('--limit must be a positive integer')
  if (!Number.isInteger(args.offset) || args.offset < 0) throw new Error('--offset must be a non-negative integer')
  if (!Number.isInteger(args.deckDelayMs) || args.deckDelayMs < 0) throw new Error('--deck-delay-ms must be a non-negative integer')
  if (!Number.isInteger(args.pairDelayMs) || args.pairDelayMs < 0) throw new Error('--pair-delay-ms must be a non-negative integer')
  if (!Number.isInteger(args.deckConcurrency) || args.deckConcurrency < 1) throw new Error('--deck-concurrency must be a positive integer')
  if (!Number.isInteger(args.pairConcurrency) || args.pairConcurrency < 1) throw new Error('--pair-concurrency must be a positive integer')
  if (!Number.isInteger(args.requestTimeoutMs) || args.requestTimeoutMs < 10000) throw new Error('--request-timeout-ms must be at least 10000')
  if (!Number.isInteger(args.maxOutputTokens) || args.maxOutputTokens < 4096) throw new Error('--max-output-tokens must be at least 4096')
  if (!Number.isInteger(args.maxAttempts) || args.maxAttempts < 1) throw new Error('--max-attempts must be a positive integer')
  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/analyze-final-pitch-deck-report-gemini.mjs [options]

Options:
      --pair-plan <csv>        Final pair plan CSV. Default: ${DEFAULT_PAIR_PLAN}
      --out <dir>              Output directory. Default: ${DEFAULT_OUTPUT_DIR}
      --model <model>          Gemini model. Default: GEMINI_VISION_MODEL, GEMINI_MODEL, or gemini-3.5-flash
      --limit <n>              Analyze only n high-confidence pairs.
      --offset <n>             Skip first n high-confidence pairs.
      --deck-delay-ms <n>      Delay between uncached deck analyses. Default: 10000
      --pair-delay-ms <n>      Delay between uncached pair comparisons. Default: 2000
      --deck-concurrency <n>   Parallel deck analyses. Default: 1
      --pair-concurrency <n>   Parallel pair comparisons. Default: 1
      --request-timeout-ms <n> Timeout for each Gemini HTTP request. Default: ${DEFAULT_REQUEST_TIMEOUT_MS}
      --max-output-tokens <n> Gemini output token budget. Default: ${DEFAULT_MAX_OUTPUT_TOKENS}
      --max-attempts <n>       Gemini retry attempts. Default: 1
      --pdf-overrides <csv>    Optional CSV with local_path,override_local_path for compressed/repaired PDFs.
      --force-decks            Re-run deck analyses even if cached.
      --force-pairs            Re-run pair comparisons even if cached.
      --include-justifications Include per-variable justification columns and ask Gemini to generate justifications.
      --dry-run                Build/print run plan without Gemini calls.
`)
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function loadLocalEnv(cwd) {
  const envPaths = [
    path.join(cwd, '.env.local'),
    path.join(cwd, '.env'),
    path.resolve(cwd, '../vcdeck/.env.local'),
    path.resolve(cwd, '../vcdeck/.env'),
  ]
  for (const envPath of envPaths) {
    if (!await pathExists(envPath)) continue
    const text = await fs.readFile(envPath, 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const equalsIndex = line.indexOf('=')
      if (equalsIndex <= 0) continue
      const key = line.slice(0, equalsIndex).trim()
      let value = line.slice(equalsIndex + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
      if (key && process.env[key] === undefined) process.env[key] = value
    }
  }
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]
    if (quoted) {
      if (char === '"' && next === '"') {
        field += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''))
      rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ''))
    rows.push(row)
  }
  return rows.filter((row) => row.some((cell) => String(cell || '').trim()))
}

function rowsToObjects(rows) {
  const headers = rows[0] || []
  return rows.slice(1).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
}

async function loadPdfOverrides(cwd, filePath) {
  if (!filePath) return new Map()
  const resolvedPath = path.resolve(cwd, filePath)
  const rows = rowsToObjects(parseCsv(await fs.readFile(resolvedPath, 'utf8')))
  return new Map(rows
    .filter((row) => row.local_path && row.override_local_path)
    .map((row) => [row.local_path, row.override_local_path]))
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = Array.isArray(value) ? value.join('; ') : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

async function writeCsv(filePath, headers, rows) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(
    filePath,
    `${[
      headers.join(','),
      ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )
}

function stableId(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 16)
}

function deckKey(localPath) {
  return stableId(localPath)
}

function pairKey(row) {
  return stableId(`${row.cohort}|${row.team_id}|${row.team_name}|${row.a5_local_path}|${row.a8_local_path}`)
}

async function resolveLocalPdfPath(cwd, localPath, pdfOverrides = new Map()) {
  if (pdfOverrides.has(localPath)) {
    const overridePath = path.resolve(cwd, pdfOverrides.get(localPath))
    if (await pathExists(overridePath)) return overridePath
  }
  const directPath = path.resolve(cwd, localPath)
  if (await pathExists(directPath)) return directPath

  if (String(localPath || '').startsWith('downloads/')) {
    const movedPath = path.resolve(cwd, 'downloads/vcdeck_downloads', String(localPath).slice('downloads/'.length))
    if (await pathExists(movedPath)) return movedPath
  }

  return directPath
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error(`Gemini request timed out after ${Math.round(timeoutMs / 1000)}s`)
    throw error
  } finally {
    clearTimeout(timeout)
  }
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

  const response = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${options.apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'X-Goog-Upload-Protocol': 'multipart',
      },
      body,
    },
    options.requestTimeoutMs
  )
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini upload failed: ${payload?.error?.message || response.status}`)
  const file = payload?.file
  if (!file?.uri || !file?.name) throw new Error('Gemini upload returned no file reference')
  return { uri: file.uri, name: file.name, state: file.state || 'PROCESSING' }
}

async function waitForFileActive(fileName, options) {
  const delays = [1000, 2000, 3000, 5000, 5000, 8000, 8000, 10000, 10000]
  for (const delay of delays) {
    await sleep(delay)
    const response = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${options.apiKey}`,
      {},
      options.requestTimeoutMs
    )
    if (!response.ok) continue
    const payload = await response.json().catch(() => null)
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName, options) {
  await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${options.apiKey}`,
    { method: 'DELETE' },
    options.requestTimeoutMs
  ).catch(() => undefined)
}

function extractTextFromGeminiPayload(payload) {
  return payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim() || ''
}

function parseJsonFromText(text) {
  try {
    return JSON.parse(text)
  } catch {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('Gemini returned non-JSON content')
    return JSON.parse(match[0])
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryDelayMs(error, attempt) {
  const text = String(error?.message || error || '')
  const quotaMatch = text.match(/retryDelay["']?\s*:\s*["']?(\d+)s/i) || text.match(/retry.*?(\d+)\s*s/i)
  if (/429|quota|rate|resource exhausted/i.test(text)) {
    return quotaMatch ? (Number(quotaMatch[1]) + 5) * 1000 : Math.min(180000, 45000 * attempt)
  }
  return Math.min(60000, 8000 * attempt)
}

function isNonRetryableFailure(error) {
  const text = String(error || '')
  return /Gemini returned non-JSON content|Expected .* after property value in JSON|Unexpected token|Unterminated string|Bad control character|JSON at position/i.test(text)
}

function deckPrompt(deck) {
  const expectedPageCount = Number(deck.page_count || 0)
  return `You are coding a startup pitch deck for a research dataset comparing A5 before-intervention decks with A8 after-intervention decks.

Use only visible content in the attached PDF. Do not infer from outside knowledge. Be conservative: false positives in visual counts are worse than under-counting.
Keep JSON compact and valid: no markdown, no multiline strings, no unescaped quotes inside strings. Keep each page-level string under 120 characters.

Deck metadata:
- Team: ${deck.team_name}
- Cohort: ${deck.cohort}
- Team ID: ${deck.team_id}
- Version: ${deck.version}
- File: ${deck.file_title}
- Manifest page count: ${expectedPageCount}

Return strictly valid JSON in this shape:
{
  "detected_startup_name": "string or Unknown",
  "version": ${JSON.stringify(deck.version)},
  "page_count_observed": ${expectedPageCount},
  "pitch_sections_present": ["problem", "solution", "customer", "market", "business_model", "traction", "competition", "team", "financials_ask"],
  "text_extraction": {
    "overall_readability": "none/low/medium/high",
    "estimated_total_words": 0,
    "ocr_risk": "short factual note"
  },
  "deck_text_summary": "4-6 sentence factual summary of pitch content",
  "section_summaries": {
    "problem": "summary or empty string",
    "solution": "summary or empty string",
    "customer": "summary or empty string",
    "market": "summary or empty string",
    "business_model": "summary or empty string",
    "traction": "summary or empty string",
    "competition": "summary or empty string",
    "team": "summary or empty string",
    "financials_ask": "summary or empty string"
  },
  "totals": {
    "data_table_count": 0,
    "comparison_matrix_count": 0,
    "chart_graph_count": 0,
    "screenshot_count": 0,
    "photo_count": 0,
    "decorative_photo_count": 0,
    "diagram_flow_count": 0,
    "infographic_count": 0,
    "text_box_card_count": 0,
    "visual_heavy_page_count": 0,
    "text_heavy_page_count": 0
  },
  "visual_evidence_summary": "2-4 sentences describing important visual evidence and image-heavy changes",
  "confidence": "low/medium/high",
  "manual_review_flags": ["string"],
  "counting_notes": "short note about ambiguous counts"
}

Counting definitions:
- data_table_count: true structured tables with at least 2 rows and 2 columns, repeated cells, or clear row/column headings. Exclude card grids, bullet columns, unlabeled text boxes, and normal slide layouts.
- comparison_matrix_count: 2x2 maps, competitor matrices, feature matrices, quadrant maps.
- chart_graph_count: quantitative bar, line, pie, area, scatter, funnel, forecast, market-size, traction, or financial charts. Exclude standalone big numbers.
- screenshot_count: product/app/website/dashboard/prototype/UI screenshots.
- photo_count: substantive photos such as team headshots, product photos, customer photos, or location photos. Exclude decorative backgrounds.
- decorative_photo_count: stock/ambience/background photos that do not provide evidence about product, team, customer, or market.
- diagram_flow_count: process flows, customer journeys, architecture maps, relationship diagrams, system maps.
- infographic_count: composed explanatory visuals where layout, icons, numbers, and text act as one explanation. Exclude single charts/tables/screenshots.
- text_box_card_count: deliberate bounded content cards such as persona cards, quote boxes, pricing cards, feature cards, problem/benefit cards. Exclude table cells and normal paragraphs.
- visual_heavy_page_count: pages where visuals/images/charts/screenshots dominate.
- text_heavy_page_count: pages where readable text dominates.`
}

async function generateJson(parts, options) {
  const response = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent?key=${options.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0,
          maxOutputTokens: options.maxOutputTokens,
        },
      }),
    },
    options.requestTimeoutMs
  )
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini analysis failed: ${payload?.error?.message || response.status} ${JSON.stringify(payload?.error?.details || '')}`)
  return parseJsonFromText(extractTextFromGeminiPayload(payload))
}

async function analyzeDeckOnce(deck, options) {
  const startedAt = performance.now()
  const pdfPath = await resolveLocalPdfPath(options.cwd, deck.local_path, options.pdfOverrides)
  const uploaded = await uploadPdfFile(new Uint8Array(await fs.readFile(pdfPath)), `${deck.version} ${deck.file_title}`, options)
  try {
    if (uploaded.state !== 'ACTIVE') await waitForFileActive(uploaded.name, options)
    const analysis = await generateJson([
      { file_data: { mime_type: 'application/pdf', file_uri: uploaded.uri } },
      { text: deckPrompt(deck) },
    ], options)
    return {
      status: 'ok',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      deck,
      analysis,
      error: '',
      analyzed_at: new Date().toISOString(),
    }
  } catch (error) {
    return {
      status: 'failed',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      deck,
      analysis: null,
      error: error instanceof Error ? error.message : String(error),
      analyzed_at: new Date().toISOString(),
    }
  } finally {
    void deleteGeminiFile(uploaded.name, options)
  }
}

async function withRetries(label, fn, maxAttempts) {
  let last = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await fn()
    if (result.status === 'ok') return result
    last = result
    if (isNonRetryableFailure(result.error)) {
      console.log(`  ${label} failed with malformed JSON; not retrying: ${result.error}`)
      return result
    }
    if (attempt < maxAttempts) {
      const delay = retryDelayMs(result.error, attempt)
      console.log(`  ${label} failed; retry ${attempt + 1}/${maxAttempts} after ${Math.round(delay / 1000)}s: ${result.error}`)
      await sleep(delay)
    }
  }
  return last
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length)
  let nextIndex = 0
  async function runWorker(workerId) {
    let uncachedJobsStarted = 0
    while (nextIndex < items.length) {
      const currentIndex = nextIndex
      nextIndex += 1
      const workerResult = await worker(items[currentIndex], currentIndex, workerId, uncachedJobsStarted)
      results[currentIndex] = workerResult.value
      if (workerResult.uncachedStarted) uncachedJobsStarted += 1
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, (_, index) => runWorker(index)))
  return results
}

async function maybeDelayWorker(workerId, uncachedJobsStarted, delayMs) {
  if (delayMs <= 0) return
  if (uncachedJobsStarted === 0) {
    if (workerId > 0) await sleep(workerId * delayMs)
    return
  }
  await sleep(delayMs)
}

function normalizePages(analysis, expectedPageCount) {
  const existing = Array.isArray(analysis?.pages) ? analysis.pages : []
  const byNumber = new Map(existing.map((page) => [Number(page.page_number), page]))
  return Array.from({ length: Number(expectedPageCount || 0) }, (_, index) => {
    const pageNumber = index + 1
    return byNumber.get(pageNumber) || {
      page_number: pageNumber,
      likely_section: 'unknown',
      primary_layout: 'unknown',
      confidence: 'low',
      ambiguity_note: 'Gemini did not return this page row.',
    }
  })
}

function safeNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function delta(a8, a5) {
  return safeNumber(a8) - safeNumber(a5)
}

function pct(deltaValue, baseValue) {
  const base = safeNumber(baseValue)
  if (base === 0) return ''
  return Number(((safeNumber(deltaValue) / base) * 100).toFixed(1))
}

function sectionPresence(sectionSummary) {
  return String(sectionSummary || '').trim().length > 0
}

function pairPrompt(pair, a5Result, a8Result, options = {}) {
  const a5 = a5Result.analysis || {}
  const a8 = a8Result.analysis || {}
  const compact = {
    team_name: pair.team_name,
    cohort: pair.cohort,
    team_id: pair.team_id,
    a5: {
      file: pair.a5_file_title,
      page_count: a5.page_count_observed,
      word_count: a5.text_extraction?.estimated_total_words,
      readability: a5.text_extraction?.overall_readability,
      deck_summary: a5.deck_text_summary,
      sections: a5.section_summaries || {},
      totals: a5.totals || {},
    },
    a8: {
      file: pair.a8_file_title,
      page_count: a8.page_count_observed,
      word_count: a8.text_extraction?.estimated_total_words,
      readability: a8.text_extraction?.overall_readability,
      deck_summary: a8.deck_text_summary,
      sections: a8.section_summaries || {},
      totals: a8.totals || {},
    },
  }
  const variableSpec = Object.fromEntries(CODEBOOK_VARIABLES.map(([name, definition]) => [name, definition]))
  const codebookShape = options.includeJustifications
    ? Object.fromEntries(CODEBOOK_VARIABLES.map(([name]) => [name, { answer: '', justification: '' }]))
    : Object.fromEntries(CODEBOOK_VARIABLES.map(([name]) => [name, '']))
  const outputInstruction = options.includeJustifications
    ? 'For every codebook variable, return an object with answer and justification. Keep each justification under 25 words.'
    : 'For every codebook variable, return only the coded value. Do not include justifications.'
  return `You are coding A5-vs-A8 startup pitch deck changes for a research dataset.

Use only the supplied extracted deck text, page summaries, section summaries, and visual counts. Do not add outside facts.
Be conservative. If the evidence is unclear, code 0 for binary variables.
${outputInstruction}
Return every listed variable exactly once. Do not add extra variable names.
Binary variables must be 0 or 1. Count variables must be integers. Magnitude ratings must be integers from 1 to 5.

Input JSON:
${JSON.stringify(compact)}

Variable definitions:
${JSON.stringify(variableSpec)}

Return strictly valid JSON:
{
  "codebook_variables": ${JSON.stringify(codebookShape)},
  "overall_change_summary": "3-6 sentence factual comparison",
  "section_change_summaries": {
    "problem": "what changed or empty string",
    "solution": "what changed or empty string",
    "customer": "what changed or empty string",
    "market": "what changed or empty string",
    "business_model": "what changed or empty string",
    "traction": "what changed or empty string",
    "competition": "what changed or empty string",
    "team": "what changed or empty string",
    "financials_ask": "what changed or empty string"
  },
  "visual_change_summary": "1-3 sentence comparison of visual/design changes",
  "confidence_overall": "low/medium/high",
  "LLM_handled_well": "yes/no",
  "manual_review_flags": ["string"]
}`
}

async function comparePairOnce(pair, a5Result, a8Result, options) {
  const startedAt = performance.now()
  if (a5Result?.status !== 'ok' || a8Result?.status !== 'ok') {
    return {
      status: 'failed',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      pair_key: pairKey(pair),
      analysis: null,
      error: `Deck analysis incomplete: A5=${a5Result?.status || 'missing'}, A8=${a8Result?.status || 'missing'}`,
      analyzed_at: new Date().toISOString(),
    }
  }
  try {
    const analysis = await generateJson([{ text: pairPrompt(pair, a5Result, a8Result, options) }], options)
    return {
      status: 'ok',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      pair_key: pairKey(pair),
      analysis,
      error: '',
      analyzed_at: new Date().toISOString(),
    }
  } catch (error) {
    return {
      status: 'failed',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      pair_key: pairKey(pair),
      analysis: null,
      error: error instanceof Error ? error.message : String(error),
      analyzed_at: new Date().toISOString(),
    }
  }
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, 'utf8'))
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function runNodeScript(scriptPath, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], { cwd, stdio: 'inherit' })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${scriptPath} exited with code ${code}`))
    })
  })
}

function timestampMs(value) {
  const parsed = Date.parse(String(value || ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function pairCacheIsFresh(cached, a5Result, a8Result) {
  if (cached?.status !== 'ok') return false
  if (a5Result?.status !== 'ok' || a8Result?.status !== 'ok') return false
  const cachedAt = timestampMs(cached.analyzed_at)
  const newestDeckAt = Math.max(timestampMs(a5Result?.analyzed_at), timestampMs(a8Result?.analyzed_at))
  return cachedAt >= newestDeckAt
}

function deckRowsFromPairs(pairs) {
  const decks = []
  const seen = new Set()
  for (const pair of pairs) {
    for (const version of ['a5', 'a8']) {
      const localPath = pair[`${version}_local_path`]
      const key = deckKey(localPath)
      if (seen.has(key)) continue
      seen.add(key)
      decks.push({
        key,
        cohort: pair.cohort,
        team_id: pair.team_id,
        team_name: pair.team_name,
        version: version.toUpperCase(),
        file_title: pair[`${version}_file_title`],
        local_path: localPath,
        page_count: pair[`${version}_page_count`],
        match_confidence: pair[`${version}_match_confidence`],
        validation_status: pair[`${version}_validation_status`],
      })
    }
  }
  return decks
}

function flattenDeck(result) {
  const deck = result.deck || {}
  const analysis = result.analysis || {}
  const text = analysis.text_extraction || {}
  const totals = analysis.totals || {}
  const sections = analysis.section_summaries || {}
  const row = {
    status: result.status,
    cohort: deck.cohort,
    team_id: deck.team_id,
    team_name: deck.team_name,
    version: deck.version,
    file_title: deck.file_title,
    local_path: deck.local_path,
    model: result.model,
    duration_ms: result.duration_ms,
    manifest_page_count: deck.page_count,
    observed_page_count: analysis.page_count_observed ?? '',
    detected_startup_name: analysis.detected_startup_name || '',
    readability: text.overall_readability || '',
    estimated_word_count: text.estimated_total_words ?? '',
    ocr_risk: text.ocr_risk || '',
    confidence: analysis.confidence || '',
    deck_text_summary: analysis.deck_text_summary || '',
    pitch_sections_present: analysis.pitch_sections_present || '',
    manual_review_flags: analysis.manual_review_flags || '',
    counting_notes: analysis.counting_notes || '',
    error: result.error || '',
  }
  for (const key of VISUAL_KEYS) row[key] = totals[key] ?? ''
  row.visual_heavy_page_count = totals.visual_heavy_page_count ?? ''
  row.text_heavy_page_count = totals.text_heavy_page_count ?? ''
  for (const section of SECTION_KEYS) row[`${section}_summary`] = sections[section] ?? ''
  return row
}

function flattenPages(result) {
  const deck = result.deck || {}
  const pages = normalizePages(result.analysis || {}, deck.page_count)
  return pages.map((page) => {
    const row = {
      status: result.status,
      cohort: deck.cohort,
      team_id: deck.team_id,
      team_name: deck.team_name,
      version: deck.version,
      file_title: deck.file_title,
      local_path: deck.local_path,
      page_number: page.page_number ?? '',
      likely_section: page.likely_section ?? '',
      primary_layout: page.primary_layout ?? '',
      logo_usage: page.logo_usage ?? '',
      icon_density: page.icon_density ?? '',
      readable_text_quality: page.readable_text_quality ?? '',
      word_count_estimate: page.word_count_estimate ?? '',
      text_density: page.text_density ?? '',
      visual_density: page.visual_density ?? '',
      page_confidence: page.confidence ?? '',
      visible_text_excerpt: page.visible_text_excerpt ?? '',
      page_text_summary: page.page_text_summary ?? '',
      key_claims: page.key_claims || '',
      evidence: page.evidence ?? '',
      ambiguity_note: page.ambiguity_note ?? '',
      error: result.error || '',
    }
    for (const key of VISUAL_KEYS) row[key] = page[key] ?? ''
    return row
  })
}

function flattenTeam(pair, a5Result, a8Result, comparison) {
  const a5 = a5Result.analysis || {}
  const a8 = a8Result.analysis || {}
  const a5Text = a5.text_extraction || {}
  const a8Text = a8.text_extraction || {}
  const a5Totals = a5.totals || {}
  const a8Totals = a8.totals || {}
  const pageChange = delta(a8.page_count_observed, a5.page_count_observed)
  const wordChange = delta(a8Text.estimated_total_words, a5Text.estimated_total_words)
  const comp = comparison.analysis || {}
  const row = {
    status: a5Result.status === 'ok' && a8Result.status === 'ok' && comparison.status === 'ok' ? 'ok' : 'partial_or_failed',
    cohort: pair.cohort,
    team_id: pair.team_id,
    team_name: pair.team_name,
    model: comparison.model || a5Result.model || a8Result.model,
    pair_status: pair.pair_status,
    a5_file: pair.a5_file_title,
    a8_file: pair.a8_file_title,
    a5_local_path: pair.a5_local_path,
    a8_local_path: pair.a8_local_path,
    a5_page_count: a5.page_count_observed ?? pair.a5_page_count,
    a8_page_count: a8.page_count_observed ?? pair.a8_page_count,
    page_count_change: pageChange,
    a5_word_count: a5Text.estimated_total_words ?? '',
    a8_word_count: a8Text.estimated_total_words ?? '',
    word_count_change: wordChange,
    word_count_percent_change: pct(wordChange, a5Text.estimated_total_words),
    a5_readability: a5Text.overall_readability || '',
    a8_readability: a8Text.overall_readability || '',
    a5_ocr_risk: a5Text.ocr_risk || '',
    a8_ocr_risk: a8Text.ocr_risk || '',
    a5_deck_summary: a5.deck_text_summary || '',
    a8_deck_summary: a8.deck_text_summary || '',
    overall_change_summary: comp.overall_change_summary || '',
    material_change_level: comp.material_change_level || '',
    sections_added: comp.sections_added || SECTION_KEYS.filter((section) => !sectionPresence(a5.section_summaries?.[section]) && sectionPresence(a8.section_summaries?.[section])),
    sections_removed: comp.sections_removed || SECTION_KEYS.filter((section) => sectionPresence(a5.section_summaries?.[section]) && !sectionPresence(a8.section_summaries?.[section])),
    visual_change_summary: comp.visual_change_summary || '',
    manual_review_flags: [...(a5.manual_review_flags || []), ...(a8.manual_review_flags || []), ...(comp.manual_review_flags || [])],
    error: [a5Result.error, a8Result.error, comparison.error].filter(Boolean).join(' | '),
  }
  for (const key of VISUAL_KEYS) {
    row[`a5_${key}`] = a5Totals[key] ?? ''
    row[`a8_${key}`] = a8Totals[key] ?? ''
    row[`${key}_change`] = delta(a8Totals[key], a5Totals[key])
  }
  for (const section of SECTION_KEYS) row[`${section}_change`] = comp.section_change_summaries?.[section] || ''
  return row
}

function flattenSections(pair, a5Result, a8Result, comparison) {
  const a5Sections = a5Result.analysis?.section_summaries || {}
  const a8Sections = a8Result.analysis?.section_summaries || {}
  const changeSections = comparison.analysis?.section_change_summaries || {}
  return SECTION_KEYS.map((section) => ({
    cohort: pair.cohort,
    team_id: pair.team_id,
    team_name: pair.team_name,
    section,
    a5_present: sectionPresence(a5Sections[section]) ? 1 : 0,
    a8_present: sectionPresence(a8Sections[section]) ? 1 : 0,
    change_type: !sectionPresence(a5Sections[section]) && sectionPresence(a8Sections[section])
      ? 'added'
      : sectionPresence(a5Sections[section]) && !sectionPresence(a8Sections[section])
        ? 'removed'
        : sectionPresence(a5Sections[section]) && sectionPresence(a8Sections[section])
          ? 'retained_or_revised'
          : 'absent_both',
    a5_summary: a5Sections[section] || '',
    a8_summary: a8Sections[section] || '',
    change_summary: changeSections[section] || '',
  }))
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  await loadLocalEnv(cwd)
  const apiKey = process.env.GEMINI_API_KEY
  if (!args.dryRun && !apiKey) throw new Error('Missing GEMINI_API_KEY in .env.local or shell environment')

  const pairPlanPath = path.resolve(cwd, args.pairPlan)
  const outputDir = path.resolve(cwd, args.outputDir)
  const pdfOverrides = await loadPdfOverrides(cwd, args.pdfOverrides)
  const deckCacheDir = path.join(outputDir, 'deck-cache')
  const pairCacheDir = path.join(outputDir, 'pair-cache')
  await fs.mkdir(deckCacheDir, { recursive: true })
  await fs.mkdir(pairCacheDir, { recursive: true })

  const allRows = rowsToObjects(parseCsv(await fs.readFile(pairPlanPath, 'utf8')))
  const readyRows = allRows.filter((row) => row.run_final_analysis === '1')
  const selectedPairs = readyRows.slice(args.offset, args.limit === null ? undefined : args.offset + args.limit)
  const manualRows = allRows.filter((row) => row.run_final_analysis !== '1')
  const decks = deckRowsFromPairs(selectedPairs)

  console.log(`Gemini model: ${args.model}`)
  console.log(`Selected high-confidence pairs: ${selectedPairs.length} of ${readyRows.length}`)
  console.log(`Unique PDFs to analyze: ${decks.length}`)
  console.log(`Concurrency: decks=${args.deckConcurrency}, pairs=${args.pairConcurrency}`)
  console.log(`Output: ${path.relative(cwd, outputDir)}`)

  if (args.dryRun) {
    await writeJson(path.join(outputDir, 'dry_run_plan.json'), { selected_pairs: selectedPairs.length, unique_decks: decks.length, manual_rows: manualRows.length, selectedPairs, decks })
    return
  }

  const deckResultEntries = await runWithConcurrency(decks, args.deckConcurrency, async (deck, index, workerId, uncachedJobsStarted) => {
    const cachePath = path.join(deckCacheDir, `${deck.key}.json`)
    if (!args.forceDecks && await pathExists(cachePath)) {
      const cached = await readJson(cachePath)
      if (cached.status === 'ok') {
        console.log(`[deck ${index + 1}/${decks.length}] cached ${deck.version} ${deck.team_name}: ${deck.file_title}`)
        return { value: [deck.key, cached], uncachedStarted: false }
      }
      console.log(`[deck ${index + 1}/${decks.length}] retrying failed cache ${deck.version} ${deck.team_name}: ${deck.file_title}`)
    }
    await maybeDelayWorker(workerId, uncachedJobsStarted, args.deckDelayMs)
    console.log(`[deck ${index + 1}/${decks.length}] worker ${workerId + 1}/${args.deckConcurrency} analyzing ${deck.version} ${deck.team_name}: ${deck.file_title}`)
    const result = await withRetries(
      deck.file_title,
      () => analyzeDeckOnce(deck, {
        cwd,
        apiKey,
        model: args.model,
        requestTimeoutMs: args.requestTimeoutMs,
        maxOutputTokens: args.maxOutputTokens,
        includeJustifications: args.includeJustifications,
        pdfOverrides,
      }),
      args.maxAttempts
    )
    await writeJson(cachePath, result)
    return { value: [deck.key, result], uncachedStarted: true }
  })
  const deckResultsByKey = new Map(deckResultEntries)

  const pairResultEntries = await runWithConcurrency(selectedPairs, args.pairConcurrency, async (pair, index, workerId, uncachedJobsStarted) => {
    const key = pairKey(pair)
    const cachePath = path.join(pairCacheDir, `${key}.json`)
    const a5Result = deckResultsByKey.get(deckKey(pair.a5_local_path))
    const a8Result = deckResultsByKey.get(deckKey(pair.a8_local_path))
    if (!args.forcePairs && await pathExists(cachePath)) {
      const cached = await readJson(cachePath)
      if (pairCacheIsFresh(cached, a5Result, a8Result)) {
        console.log(`[pair ${index + 1}/${selectedPairs.length}] cached ${pair.team_name}`)
        return { value: [key, cached], uncachedStarted: false }
      }
      console.log(`[pair ${index + 1}/${selectedPairs.length}] refreshing stale/failed cache ${pair.team_name}`)
    }
    await maybeDelayWorker(workerId, uncachedJobsStarted, args.pairDelayMs)
    console.log(`[pair ${index + 1}/${selectedPairs.length}] worker ${workerId + 1}/${args.pairConcurrency} comparing ${pair.team_name}`)
    const result = await withRetries(
      pair.team_name,
      () => comparePairOnce(pair, a5Result, a8Result, {
        apiKey,
        model: args.model,
        requestTimeoutMs: args.requestTimeoutMs,
        maxOutputTokens: args.maxOutputTokens,
      }),
      args.maxAttempts
    )
    await writeJson(cachePath, result)
    return { value: [key, result], uncachedStarted: true }
  })
  const comparisonByPair = new Map(pairResultEntries)

  const codebookDatasetFile = 'pitch_deck_35_variable_coding_dataset.csv'
  const codebookArgs = [
    '--pair-plan', path.relative(cwd, pairPlanPath),
    '--input-dir', path.relative(cwd, outputDir),
    '--out', path.join(path.relative(cwd, outputDir), codebookDatasetFile),
    '--offset', String(args.offset),
  ]
  if (args.limit !== null) codebookArgs.push('--limit', String(args.limit))
  if (args.includeJustifications) codebookArgs.push('--include-justifications')
  await runNodeScript(
    path.join('scripts', 'build-codebook-coding-dataset.mjs'),
    codebookArgs,
    cwd
  )

  const deckResults = [...deckResultsByKey.values()]
  const pairResults = [...comparisonByPair.values()]
  const summary = {
    generated_at: new Date().toISOString(),
    model: args.model,
    pair_plan: path.relative(cwd, pairPlanPath),
    selected_high_confidence_pairs: selectedPairs.length,
    total_high_confidence_pairs_available: readyRows.length,
    manual_or_missing_pairs: manualRows.length,
    unique_decks_analyzed: deckResults.length,
    failed_deck_analyses: deckResults.filter((result) => result.status !== 'ok').length,
    failed_pair_comparisons: pairResults.filter((result) => result.status !== 'ok').length,
    include_justifications: args.includeJustifications,
    output_files: [codebookDatasetFile],
  }
  await writeJson(path.join(outputDir, 'summary.json'), summary)
  console.log('Final 35-variable coding CSV written.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
