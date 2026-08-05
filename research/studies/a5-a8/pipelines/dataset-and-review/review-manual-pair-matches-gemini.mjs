import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'

const DEFAULT_PAIR_PLAN = 'comparison_output/pitch_deck_comparison_output/final_pair_plan.csv'
const DEFAULT_OUT = 'notes/manual_pair_match_llm_review.csv'
const DEFAULT_WORK_DIR = 'working_analysis/vcdeck_analysis/manual-pair-match-review'
const DEFAULT_MODEL = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-2.5-flash'

function parseArgs(argv) {
  const args = {
    pairPlan: DEFAULT_PAIR_PLAN,
    out: DEFAULT_OUT,
    workDir: DEFAULT_WORK_DIR,
    model: DEFAULT_MODEL,
    pages: 3,
    limit: null,
    team: null,
    requestTimeoutMs: 600000,
    maxOutputTokens: 2048,
    force: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--pair-plan') {
      args.pairPlan = next
      index += 1
    } else if (arg === '--out') {
      args.out = next
      index += 1
    } else if (arg === '--work-dir') {
      args.workDir = next
      index += 1
    } else if (arg === '--model') {
      args.model = next
      index += 1
    } else if (arg === '--pages') {
      args.pages = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--team') {
      args.team = next
      index += 1
    } else if (arg === '--request-timeout-ms') {
      args.requestTimeoutMs = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--max-output-tokens') {
      args.maxOutputTokens = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--force') {
      args.force = true
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  if (!Number.isInteger(args.pages) || args.pages < 1) throw new Error('--pages must be a positive integer')
  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) throw new Error('--limit must be a positive integer')
  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/review-manual-pair-matches-gemini.mjs [options]

Options:
      --pair-plan <csv>        Pair plan CSV. Default: ${DEFAULT_PAIR_PLAN}
      --out <csv>              Output LLM review CSV. Default: ${DEFAULT_OUT}
      --work-dir <dir>         Preview/cache directory. Default: ${DEFAULT_WORK_DIR}
      --model <model>          Gemini model. Default: ${DEFAULT_MODEL}
      --pages <n>              First pages to include from each PDF. Default: 3
      --limit <n>              Review only first n manual-review pairs.
      --team <name>            Review one team only.
      --force                  Re-run even if review cache exists.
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
      const equals = line.indexOf('=')
      if (equals <= 0) continue
      const key = line.slice(0, equals).trim()
      let value = line.slice(equals + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
      if (process.env[key] === undefined) process.env[key] = value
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

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function stableId(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 16)
}

function reviewKey(row) {
  return stableId(`${row.cohort}|${row.team_id}|${row.team_name}|${row.a5_local_path}|${row.a8_local_path}`)
}

async function resolveLocalPdfPath(cwd, localPath) {
  const directPath = path.resolve(cwd, localPath)
  if (await pathExists(directPath)) return directPath
  if (String(localPath || '').startsWith('downloads/')) {
    const movedPath = path.resolve(cwd, 'downloads/vcdeck_downloads', String(localPath).slice('downloads/'.length))
    if (await pathExists(movedPath)) return movedPath
  }
  return directPath
}

function runCommand(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, options)
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString() })
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString() })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(`${cmd} exited ${code}: ${stderr || stdout}`))
    })
  })
}

async function createPreview(cwd, sourcePath, previewPath, pages) {
  if (await pathExists(previewPath)) return
  await fs.mkdir(path.dirname(previewPath), { recursive: true })
  await runCommand(
    'swift',
    [
      path.join(cwd, 'tools/create_pdf_preview.swift'),
      '--input', sourcePath,
      '--output', previewPath,
      '--pages', String(pages),
    ],
    {
      cwd,
      env: { ...process.env, CLANG_MODULE_CACHE_PATH: '/private/tmp/clang-module-cache' },
    }
  )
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
  return payload.file
}

async function waitForFileActive(fileName, options) {
  for (const delay of [1000, 2000, 3000, 5000, 8000, 10000]) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${options.apiKey}`, {}, options.requestTimeoutMs)
    const payload = await response.json().catch(() => null)
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName, options) {
  await fetchWithTimeout(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${options.apiKey}`, { method: 'DELETE' }, options.requestTimeoutMs).catch(() => undefined)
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
  if (!response.ok) throw new Error(`Gemini analysis failed: ${payload?.error?.message || response.status}`)
  const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim() || ''
  return parseJsonFromText(text)
}

function reviewPrompt(row, pages) {
  return `You are reviewing whether two startup pitch deck previews belong to the same company/team.

Use only:
- The attached A5 preview PDF, first ${pages} page(s).
- The attached A8 preview PDF, first ${pages} page(s).
- The filenames and row metadata below.

Do not judge whether the deck changed. Only judge whether A5 and A8 appear to be the same startup/company/team.

Row metadata:
${JSON.stringify({
    cohort: row.cohort,
    team_id: row.team_id,
    expected_team_name: row.team_name,
    a5_file_title: row.a5_file_title,
    a8_file_title: row.a8_file_title,
    a5_candidates: row.a5_candidates,
    a8_candidates: row.a8_candidates,
  })}

Return strictly valid JSON:
{
  "match_decision": "same_company/different_company/uncertain",
  "confidence": "high/medium/low",
  "recommended_action": "accept_pair/reject_pair/manual_check",
  "a5_observed_company": "company/team name seen in A5 preview or empty",
  "a8_observed_company": "company/team name seen in A8 preview or empty",
  "filename_signal": "brief note about filename evidence",
  "preview_signal": "brief note about visible preview evidence",
  "concerns": "brief note or empty string"
}`
}

async function reviewPair(row, options) {
  const key = reviewKey(row)
  const cachePath = path.join(options.cacheDir, `${key}.json`)
  if (!options.force && await pathExists(cachePath)) return JSON.parse(await fs.readFile(cachePath, 'utf8'))

  const a5Path = await resolveLocalPdfPath(options.cwd, row.a5_local_path)
  const a8Path = await resolveLocalPdfPath(options.cwd, row.a8_local_path)
  const previewDir = path.join(options.workDir, 'previews')
  const a5Preview = path.join(previewDir, `${key}_a5_first${options.pages}.pdf`)
  const a8Preview = path.join(previewDir, `${key}_a8_first${options.pages}.pdf`)
  await createPreview(options.cwd, a5Path, a5Preview, options.pages)
  await createPreview(options.cwd, a8Path, a8Preview, options.pages)

  let a5File = null
  let a8File = null
  try {
    a5File = await uploadPdfFile(new Uint8Array(await fs.readFile(a5Preview)), `A5 preview ${row.a5_file_title}`, options)
    a8File = await uploadPdfFile(new Uint8Array(await fs.readFile(a8Preview)), `A8 preview ${row.a8_file_title}`, options)
    if (a5File.state !== 'ACTIVE') await waitForFileActive(a5File.name, options)
    if (a8File.state !== 'ACTIVE') await waitForFileActive(a8File.name, options)
    const analysis = await generateJson([
      { file_data: { mime_type: 'application/pdf', file_uri: a5File.uri } },
      { file_data: { mime_type: 'application/pdf', file_uri: a8File.uri } },
      { text: reviewPrompt(row, options.pages) },
    ], options)
    const result = {
      status: 'ok',
      model: options.model,
      pages_reviewed_per_pdf: options.pages,
      review_key: key,
      cohort: row.cohort,
      team_id: row.team_id,
      team_name: row.team_name,
      a5_file_title: row.a5_file_title,
      a8_file_title: row.a8_file_title,
      a5_local_path: row.a5_local_path,
      a8_local_path: row.a8_local_path,
      analysis,
      error: '',
      reviewed_at: new Date().toISOString(),
    }
    await fs.mkdir(path.dirname(cachePath), { recursive: true })
    await fs.writeFile(cachePath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    return result
  } catch (error) {
    const result = {
      status: 'failed',
      model: options.model,
      pages_reviewed_per_pdf: options.pages,
      review_key: key,
      cohort: row.cohort,
      team_id: row.team_id,
      team_name: row.team_name,
      a5_file_title: row.a5_file_title,
      a8_file_title: row.a8_file_title,
      a5_local_path: row.a5_local_path,
      a8_local_path: row.a8_local_path,
      analysis: null,
      error: error instanceof Error ? error.message : String(error),
      reviewed_at: new Date().toISOString(),
    }
    await fs.mkdir(path.dirname(cachePath), { recursive: true })
    await fs.writeFile(cachePath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    return result
  } finally {
    if (a5File?.name) await deleteGeminiFile(a5File.name, options)
    if (a8File?.name) await deleteGeminiFile(a8File.name, options)
  }
}

async function writeCsv(filePath, rows) {
  const headers = [
    'status', 'cohort', 'team_id', 'team_name', 'match_decision', 'confidence', 'recommended_action',
    'a5_observed_company', 'a8_observed_company', 'filename_signal', 'preview_signal', 'concerns',
    'a5_file_title', 'a8_file_title', 'a5_local_path', 'a8_local_path', 'pages_reviewed_per_pdf', 'error',
  ]
  const csv = [
    headers.join(','),
    ...rows.map((row) => {
      const analysis = row.analysis || {}
      const flat = {
        ...row,
        match_decision: analysis.match_decision || '',
        confidence: analysis.confidence || '',
        recommended_action: analysis.recommended_action || '',
        a5_observed_company: analysis.a5_observed_company || '',
        a8_observed_company: analysis.a8_observed_company || '',
        filename_signal: analysis.filename_signal || '',
        preview_signal: analysis.preview_signal || '',
        concerns: analysis.concerns || '',
      }
      return headers.map((header) => csvEscape(flat[header])).join(',')
    }),
  ].join('\n')
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, `${csv}\n`, 'utf8')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  await loadLocalEnv(cwd)
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY in .env.local or shell environment')

  const pairRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.pairPlan), 'utf8')))
  let reviewRows = pairRows.filter((row) => row.pair_status === 'needs_manual_match_review' && row.a5_local_path && row.a8_local_path)
  if (args.team) reviewRows = reviewRows.filter((row) => row.team_name === args.team)
  if (args.limit !== null) reviewRows = reviewRows.slice(0, args.limit)

  const workDir = path.resolve(cwd, args.workDir)
  const options = {
    cwd,
    apiKey,
    model: args.model,
    pages: args.pages,
    workDir,
    cacheDir: path.join(workDir, 'review-cache'),
    requestTimeoutMs: args.requestTimeoutMs,
    maxOutputTokens: args.maxOutputTokens,
    force: args.force,
  }

  console.log(`Manual-review pairs selected: ${reviewRows.length}`)
  console.log(`Preview pages per PDF: ${args.pages}`)
  console.log(`Output: ${args.out}`)

  const results = []
  for (let index = 0; index < reviewRows.length; index += 1) {
    const row = reviewRows[index]
    console.log(`[${index + 1}/${reviewRows.length}] reviewing ${row.team_name}`)
    results.push(await reviewPair(row, options))
  }
  await writeCsv(path.resolve(cwd, args.out), results)
  console.log(`Wrote ${results.length} rows to ${path.resolve(cwd, args.out)}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
