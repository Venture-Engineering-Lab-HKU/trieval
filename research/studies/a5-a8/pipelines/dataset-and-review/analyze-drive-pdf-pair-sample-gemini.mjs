import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

const DEFAULT_ROSTER = "_Pitch Decks' URL - Sheet1.csv"
const DEFAULT_MANIFEST = 'analysis/drive-pdf-downloads/manifest.csv'
const DEFAULT_OUTPUT_DIR = 'analysis/gemini-pair-sample-v1'
const DEFAULT_LIMIT = 5
const DEFAULT_MODEL = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash'

const STOPWORDS = new Set([
  'and',
  'the',
  'by',
  'co',
  'ltd',
  'limited',
  'company',
  'corp',
  'corporation',
  'team',
  'application',
  'platform',
  'app',
  'technologies',
  'technology',
  'solutions',
  'solution',
  'inc',
  'llc',
])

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

function parseArgs(argv) {
  const args = {
    roster: DEFAULT_ROSTER,
    manifest: DEFAULT_MANIFEST,
    outputDir: DEFAULT_OUTPUT_DIR,
    limit: DEFAULT_LIMIT,
    model: DEFAULT_MODEL,
    maxPages: 25,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--roster') {
      args.roster = next
      index += 1
    } else if (arg === '--manifest') {
      args.manifest = next
      index += 1
    } else if (arg === '--out') {
      args.outputDir = next
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--model') {
      args.model = next
      index += 1
    } else if (arg === '--max-pages') {
      args.maxPages = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (!Number.isInteger(args.limit) || args.limit < 1) throw new Error('--limit must be a positive integer')
  if (!Number.isInteger(args.maxPages) || args.maxPages < 1) throw new Error('--max-pages must be a positive integer')
  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/analyze-drive-pdf-pair-sample-gemini.mjs [options]

Options:
      --roster <csv>      Team roster CSV. Default: ${DEFAULT_ROSTER}
      --manifest <csv>    Validated PDF manifest. Default: ${DEFAULT_MANIFEST}
      --out <dir>         Output directory. Default: ${DEFAULT_OUTPUT_DIR}
      --limit <n>         Number of matched A5/A8 team pairs. Default: ${DEFAULT_LIMIT}
      --model <model>     Gemini model. Default: GEMINI_VISION_MODEL, GEMINI_MODEL, or gemini-3.5-flash
      --max-pages <n>     Only sample pairs where each deck is at or below this page count. Default: 25
  -h, --help              Show this help.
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
  for (const fileName of ['.env.local', '.env']) {
    const envPath = path.join(cwd, fileName)
    if (!await pathExists(envPath)) continue
    const text = await fs.readFile(envPath, 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const equalsIndex = line.indexOf('=')
      if (equalsIndex <= 0) continue
      const key = line.slice(0, equalsIndex).trim()
      let value = line.slice(equalsIndex + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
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
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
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
  return rows
}

function rowsToObjects(rows) {
  const headers = rows[0] || []
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => String(cell || '').trim()))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = Array.isArray(value) ? value.join('; ') : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
}

function compactName(value) {
  return normalizeName(value).replace(/_/g, '')
}

function teamTokens(teamName) {
  return normalizeName(teamName)
    .split('_')
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token))
}

function extractDriveFolderId(url) {
  const match = String(url || '').match(/folders\/([a-zA-Z0-9_-]+)/)
  return match?.[1] || ''
}

function hasA5Tag(norm) {
  return /(^|_)(a5|a05|w5|week5|assignment5|5)(_before|_|$)/.test(norm) || /202[0-9]katalyst_w5/.test(norm)
}

function hasA8Tag(norm) {
  return /(^|_)(a8|a08|w8|week8|assignment8|8)(_before|_|$)/.test(norm)
}

function deckVersionScore(norm, targetVersion) {
  const a5 = hasA5Tag(norm)
  const a8 = hasA8Tag(norm)
  if (targetVersion === 'A5') {
    if (a5) return 45
    if (a8) return -45
  } else {
    if (a8) return 45
    if (a5) return -45
  }
  return 0
}

function scoreDeckForTeam(deck, teamName, targetVersion) {
  const tokens = teamTokens(teamName)
  const stem = normalizeName(path.basename(deck.local_path || deck.file_title || '', '.pdf'))
  const compactStem = stem.replace(/_/g, '')
  const compactTeam = compactName(teamName)

  let score = 0
  let hits = 0
  if (compactTeam.length >= 4 && compactStem.includes(compactTeam)) score += 110

  for (const token of tokens) {
    if (stem.includes(token)) {
      hits += 1
      score += Math.min(18, 5 + token.length)
    }
  }

  if (tokens.length > 0) {
    score += (hits / tokens.length) * 30
    if (hits === 0) score -= 25
  }

  score += deckVersionScore(stem, targetVersion)
  return Math.round(score)
}

function classifyMatch(score) {
  if (score >= 90) return 'high'
  if (score >= 55) return 'medium'
  if (score >= 30) return 'low'
  return 'unmatched'
}

function pickDeck(candidates, teamName, targetVersion) {
  const scored = candidates
    .map((deck) => ({ deck, score: scoreDeckForTeam(deck, teamName, targetVersion) }))
    .sort((left, right) => right.score - left.score)
  const top = scored[0]
  return {
    deck: top?.score >= 30 ? top.deck : null,
    score: top?.score ?? 0,
    confidence: classifyMatch(top?.score ?? 0),
    candidates: scored.slice(0, 3).map((entry) => `${entry.score}:${entry.deck.file_title}`).join(' | '),
  }
}

function selectPairs(rosterRows, manifestRows, limit, maxPages) {
  const validPdfs = manifestRows
    .filter((row) => row.validation_status === 'valid_pdf' && row.local_path)
    .map((row) => ({ ...row, page_count_number: Number(row.page_count || 0) }))
    .filter((row) => row.page_count_number > 0 && row.page_count_number <= maxPages)

  const byFolder = new Map()
  for (const row of validPdfs) {
    if (!byFolder.has(row.folder_id)) byFolder.set(row.folder_id, [])
    byFolder.get(row.folder_id).push(row)
  }

  const pairs = []
  for (const rosterRow of rosterRows) {
    if (pairs.length >= limit) break
    const a5Folder = extractDriveFolderId(rosterRow.A5)
    const a8Folder = extractDriveFolderId(rosterRow.A8)
    const a5Match = pickDeck(byFolder.get(a5Folder) || [], rosterRow.Team, 'A5')
    const a8Match = pickDeck(byFolder.get(a8Folder) || [], rosterRow.Team, 'A8')
    if (!a5Match.deck || !a8Match.deck) continue
    if (a5Match.confidence !== 'high' || a8Match.confidence !== 'high') continue
    pairs.push({ roster: rosterRow, a5Match, a8Match })
  }
  return pairs
}

async function uploadPdfFile(pdfBytes, displayName, apiKey) {
  const boundary = `----GeminiBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const enc = new TextEncoder()
  const preamble = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
  )
  const postamble = enc.encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(preamble.length + pdfBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(pdfBytes, preamble.length)
  body.set(postamble, preamble.length + pdfBytes.length)

  const response = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
      'X-Goog-Upload-Protocol': 'multipart',
    },
    body,
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(`Gemini upload failed: ${payload?.error?.message || response.status}`)
  const file = payload?.file
  if (!file?.uri || !file?.name) throw new Error('Gemini upload returned no file reference')
  return { uri: file.uri, name: file.name, state: file.state || 'PROCESSING' }
}

async function waitForFileActive(fileName, apiKey) {
  const delays = [1000, 2000, 3000, 3000, 5000, 5000, 5000, 5000]
  for (const delay of delays) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`)
    if (!response.ok) continue
    const payload = await response.json().catch(() => null)
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName, apiKey) {
  await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`, {
    method: 'DELETE',
  }).catch(() => undefined)
}

function extractTextFromGeminiPayload(payload) {
  return payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim() || ''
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

function comparisonPrompt(pair) {
  const { roster, a5Match, a8Match } = pair
  return `You are producing the pilot A5-vs-A8 pitch deck comparison for a field experiment dataset.

The first attached PDF is A5, the week-5 before-intervention deck.
The second attached PDF is A8, the week-8 after-intervention deck.

Team: ${roster.Team}
Cohort: ${roster.Cohort}
Team ID: ${roster.ID}
A5 file: ${a5Match.deck.file_title}
A8 file: ${a8Match.deck.file_title}
A5 manifest page count: ${a5Match.deck.page_count}
A8 manifest page count: ${a8Match.deck.page_count}

Use only visible content in the PDFs. Estimate word counts from readable visible text. Count headings, labels, bullets, visible table text, and readable screenshot text when legible. Do not invent missing text.

Return strictly valid JSON in this exact shape:
{
  "team_name": ${JSON.stringify(roster.Team)},
  "a5": {
    "detected_startup_name": "string",
    "page_count_observed": 0,
    "estimated_word_count": 0,
    "text_readability": "none/low/medium/high",
    "ocr_risk": "short note",
    "deck_summary": "3-5 sentence factual summary",
    "sections": {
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
    "visual_counts": {
      "data_table_count": 0,
      "comparison_matrix_count": 0,
      "chart_graph_count": 0,
      "screenshot_count": 0,
      "photo_count": 0,
      "diagram_flow_count": 0,
      "infographic_count": 0,
      "text_box_card_count": 0
    }
  },
  "a8": {
    "detected_startup_name": "string",
    "page_count_observed": 0,
    "estimated_word_count": 0,
    "text_readability": "none/low/medium/high",
    "ocr_risk": "short note",
    "deck_summary": "3-5 sentence factual summary",
    "sections": {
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
    "visual_counts": {
      "data_table_count": 0,
      "comparison_matrix_count": 0,
      "chart_graph_count": 0,
      "screenshot_count": 0,
      "photo_count": 0,
      "diagram_flow_count": 0,
      "infographic_count": 0,
      "text_box_card_count": 0
    }
  },
  "changes": {
    "page_count_change": 0,
    "word_count_change": 0,
    "word_count_percent_change": 0,
    "overall_change_summary": "5-8 sentence comparison of what changed from A5 to A8",
    "sections_added": ["section keys"],
    "sections_removed": ["section keys"],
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
    "visual_change_summary": "summary of visible layout/object changes",
    "manual_review_flags": ["string"]
  }
}

Counting definitions: data tables require true row/column structure; comparison matrices include 2x2 maps and competitor matrices; charts are quantitative visualizations; screenshots are product/app/dashboard/UI captures; photos are substantive photographic images; diagram flows are process/system/journey maps; infographics are composed explanatory visuals; text_box_card_count includes pricing cards, persona cards, quote boxes, and feature cards. Do not use figure_count.`
}

async function analyzePair(pair, options) {
  const startedAt = performance.now()
  const a5Path = path.resolve(options.cwd, pair.a5Match.deck.local_path)
  const a8Path = path.resolve(options.cwd, pair.a8Match.deck.local_path)
  const uploaded = []
  try {
    const a5Upload = await uploadPdfFile(new Uint8Array(await fs.readFile(a5Path)), `A5 ${pair.a5Match.deck.file_title}`, options.apiKey)
    uploaded.push(a5Upload)
    const a8Upload = await uploadPdfFile(new Uint8Array(await fs.readFile(a8Path)), `A8 ${pair.a8Match.deck.file_title}`, options.apiKey)
    uploaded.push(a8Upload)
    for (const file of uploaded) {
      if (file.state !== 'ACTIVE') await waitForFileActive(file.name, options.apiKey)
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent?key=${options.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { file_data: { mime_type: 'application/pdf', file_uri: a5Upload.uri } },
                { file_data: { mime_type: 'application/pdf', file_uri: a8Upload.uri } },
                { text: comparisonPrompt(pair) },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        }),
      }
    )

    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(`Gemini analysis failed: ${payload?.error?.message || response.status}`)
    const parsed = parseJsonFromText(extractTextFromGeminiPayload(payload))
    return {
      status: 'ok',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      pair,
      analysis: parsed,
      error: '',
    }
  } catch (error) {
    return {
      status: 'failed',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      pair,
      analysis: null,
      error: error instanceof Error ? error.message : String(error),
    }
  } finally {
    for (const file of uploaded) void deleteGeminiFile(file.name, options.apiKey)
  }
}

async function analyzePairWithRetries(pair, options) {
  let lastResult = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const result = await analyzePair(pair, options)
    if (result.status === 'ok') return result
    lastResult = result
    if (attempt < 2) {
      console.log(`  retrying after failure: ${result.error}`)
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  }
  return lastResult
}

function numberDelta(a8Value, a5Value) {
  const a8 = Number(a8Value)
  const a5 = Number(a5Value)
  if (!Number.isFinite(a8) || !Number.isFinite(a5)) return ''
  return a8 - a5
}

function percentChange(deltaValue, baseValue) {
  const delta = Number(deltaValue)
  const base = Number(baseValue)
  if (!Number.isFinite(delta) || !Number.isFinite(base) || base === 0) return ''
  return Number(((delta / base) * 100).toFixed(1))
}

function flattenResult(result) {
  const pair = result.pair
  const a5 = result.analysis?.a5 || {}
  const a8 = result.analysis?.a8 || {}
  const changes = result.analysis?.changes || {}
  const a5Visual = a5.visual_counts || {}
  const a8Visual = a8.visual_counts || {}
  const wordDelta = changes.word_count_change ?? numberDelta(a8.estimated_word_count, a5.estimated_word_count)
  const pageDelta = changes.page_count_change ?? numberDelta(a8.page_count_observed, a5.page_count_observed)

  const row = {
    status: result.status,
    cohort: pair.roster.Cohort,
    team_id: pair.roster.ID,
    team_name: pair.roster.Team,
    model: result.model,
    duration_ms: result.duration_ms,
    a5_file: pair.a5Match.deck.file_title,
    a8_file: pair.a8Match.deck.file_title,
    a5_match_confidence: pair.a5Match.confidence,
    a8_match_confidence: pair.a8Match.confidence,
    a5_page_count_manifest: pair.a5Match.deck.page_count,
    a8_page_count_manifest: pair.a8Match.deck.page_count,
    a5_page_count_observed: a5.page_count_observed ?? '',
    a8_page_count_observed: a8.page_count_observed ?? '',
    page_count_change: pageDelta ?? '',
    a5_word_count: a5.estimated_word_count ?? '',
    a8_word_count: a8.estimated_word_count ?? '',
    word_count_change: wordDelta ?? '',
    word_count_percent_change: changes.word_count_percent_change ?? percentChange(wordDelta, a5.estimated_word_count),
    a5_text_readability: a5.text_readability ?? '',
    a8_text_readability: a8.text_readability ?? '',
    a5_ocr_risk: a5.ocr_risk ?? '',
    a8_ocr_risk: a8.ocr_risk ?? '',
    a5_deck_summary: a5.deck_summary ?? '',
    a8_deck_summary: a8.deck_summary ?? '',
    overall_change_summary: changes.overall_change_summary ?? '',
    sections_added: changes.sections_added || '',
    sections_removed: changes.sections_removed || '',
    visual_change_summary: changes.visual_change_summary ?? '',
    error: result.error,
  }

  for (const section of SECTION_KEYS) {
    row[`${section}_change`] = changes.section_change_summaries?.[section] ?? ''
  }

  for (const key of [
    'data_table_count',
    'comparison_matrix_count',
    'chart_graph_count',
    'screenshot_count',
    'photo_count',
    'diagram_flow_count',
    'infographic_count',
    'text_box_card_count',
  ]) {
    row[`a5_${key}`] = a5Visual[key] ?? ''
    row[`a8_${key}`] = a8Visual[key] ?? ''
    row[`${key}_change`] = numberDelta(a8Visual[key], a5Visual[key])
  }

  row.a5_local_path = pair.a5Match.deck.local_path
  row.a8_local_path = pair.a8Match.deck.local_path
  row.a5_candidates = pair.a5Match.candidates
  row.a8_candidates = pair.a8Match.candidates
  return row
}

async function main() {
  const cwd = process.cwd()
  const args = parseArgs(process.argv.slice(2))
  await loadLocalEnv(cwd)
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY in .env.local or shell environment')

  const outputDir = path.resolve(cwd, args.outputDir)
  await fs.mkdir(outputDir, { recursive: true })

  const rosterRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.roster), 'utf8')))
  const manifestRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.manifest), 'utf8')))
  const pairs = selectPairs(rosterRows, manifestRows, args.limit, args.maxPages)
  if (pairs.length < args.limit) throw new Error(`Only selected ${pairs.length} matched pair(s); expected ${args.limit}`)

  console.log(`Gemini model: ${args.model}`)
  console.log(`Matched team pairs: ${pairs.length}`)
  for (const pair of pairs) {
    console.log(`- ${pair.roster.Team}: A5=${pair.a5Match.deck.file_title} | A8=${pair.a8Match.deck.file_title}`)
  }

  const results = []
  for (let index = 0; index < pairs.length; index += 1) {
    const pair = pairs[index]
    console.log(`[${index + 1}/${pairs.length}] comparing ${pair.roster.Team}`)
    results.push(await analyzePairWithRetries(pair, { cwd, apiKey, model: args.model }))
  }

  await fs.writeFile(path.join(outputDir, 'pair_results.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8')
  await fs.writeFile(
    path.join(outputDir, 'pair_results.jsonl'),
    `${results.map((result) => JSON.stringify(result)).join('\n')}\n`,
    'utf8'
  )

  const rows = results.map(flattenResult)
  const headers = Object.keys(rows[0] || {})
  await fs.writeFile(
    path.join(outputDir, 'team_comparison.csv'),
    `${[
      headers.join(','),
      ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const summary = {
    model: args.model,
    team_pair_count: results.length,
    success_count: results.filter((result) => result.status === 'ok').length,
    failed_count: results.filter((result) => result.status !== 'ok').length,
    output_dir: path.relative(cwd, outputDir),
  }
  await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log('\nGemini pair comparison complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
