import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { PDFParse } from 'pdf-parse'

const DEFAULT_OUTPUT_DIR = 'downloads/pitch-decks-v2'
const DEFAULT_AUDIT_DIR = 'analysis/download-audit-v2'
const DEFAULT_CONCURRENCY = 3
const DEFAULT_MIN_BYTES = 1024
const FETCH_TIMEOUT_MS = 120000

function parseArgs(argv) {
  const args = {
    outputDir: DEFAULT_OUTPUT_DIR,
    auditDir: DEFAULT_AUDIT_DIR,
    concurrency: DEFAULT_CONCURRENCY,
    minBytes: DEFAULT_MIN_BYTES,
    limit: null,
    force: false,
    dryRun: false,
    saveInvalid: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]

    if (arg === '--out' || arg === '-o') {
      args.outputDir = next
      index += 1
    } else if (arg === '--audit-out') {
      args.auditDir = next
      index += 1
    } else if (arg === '--concurrency' || arg === '-c') {
      args.concurrency = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--min-bytes') {
      args.minBytes = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--force') {
      args.force = true
    } else if (arg === '--dry-run') {
      args.dryRun = true
    } else if (arg === '--save-invalid') {
      args.saveInvalid = true
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (!Number.isInteger(args.concurrency) || args.concurrency < 1) {
    throw new Error('--concurrency must be a positive integer')
  }
  if (!Number.isInteger(args.minBytes) || args.minBytes < 0) {
    throw new Error('--min-bytes must be a non-negative integer')
  }
  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new Error('--limit must be a positive integer')
  }

  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/refetch-decks-v2.mjs [options]

Options:
  -o, --out <dir>           Output directory for validated PDFs. Default: ${DEFAULT_OUTPUT_DIR}
      --audit-out <dir>     Audit output directory. Default: ${DEFAULT_AUDIT_DIR}
  -c, --concurrency <n>     Number of downloads to run in parallel. Default: ${DEFAULT_CONCURRENCY}
      --min-bytes <n>       Reject files smaller than this. Default: ${DEFAULT_MIN_BYTES}
      --limit <n>           Refetch only the first n deck records.
      --force               Redownload even when a validated local file exists.
      --dry-run             Fetch metadata and write manifests without downloading.
      --save-invalid        Save invalid download bytes under the audit directory for debugging.
  -h, --help                Show this help.
`)
}

function sanitizeFilePart(value) {
  const text = String(value || 'unknown')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
  return text || 'unknown'
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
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

      if (key && process.env[key] === undefined) {
        process.env[key] = value
      }
    }
  }
}

function isVideoUrl(url) {
  return /(?:youtube\.com|youtu\.be|vimeo\.com)/i.test(url)
    || /\.(?:mp4|mov|m4v|avi|webm)(?:[?#].*)?$/i.test(url)
}

function extractGoogleId(url, patterns) {
  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match?.[1]) return match[1]
  }
  return ''
}

function normalizeSourceUrl(rawUrl) {
  const originalUrl = String(rawUrl || '').trim()
  if (!originalUrl) {
    return { status: 'missing_url', originalUrl, fetchUrl: '', sourceType: 'missing', notes: '' }
  }
  if (isVideoUrl(originalUrl)) {
    return { status: 'unsupported_video', originalUrl, fetchUrl: '', sourceType: 'video', notes: '' }
  }

  let parsed = null
  try {
    parsed = new URL(originalUrl)
  } catch {
    return { status: 'invalid_url', originalUrl, fetchUrl: '', sourceType: 'unknown', notes: '' }
  }

  const host = parsed.hostname.toLowerCase()
  if (host.includes('drive.google.com')) {
    if (/\/folders\//i.test(parsed.pathname)) {
      return { status: 'unsupported_drive_folder', originalUrl, fetchUrl: '', sourceType: 'google_drive_folder', notes: '' }
    }

    const fileId = extractGoogleId(originalUrl, [
      /\/file\/d\/([^/?#]+)/i,
      /[?&]id=([^&#]+)/i,
      /\/uc\?[^#]*id=([^&#]+)/i,
    ])
    if (!fileId) {
      return { status: 'unsupported_drive_url', originalUrl, fetchUrl: '', sourceType: 'google_drive', notes: '' }
    }

    const resourceKey = parsed.searchParams.get('resourcekey')
    const resourcePart = resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : ''
    return {
      status: 'ok',
      originalUrl,
      fetchUrl: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}${resourcePart}`,
      sourceType: 'google_drive_file',
      notes: '',
    }
  }

  if (host.includes('docs.google.com')) {
    const docId = extractGoogleId(originalUrl, [/\/(?:presentation|document|spreadsheets)\/d\/([^/?#]+)/i])
    if (!docId) {
      return { status: 'unsupported_google_docs_url', originalUrl, fetchUrl: '', sourceType: 'google_docs', notes: '' }
    }

    if (/\/presentation\/d\//i.test(parsed.pathname)) {
      return {
        status: 'ok',
        originalUrl,
        fetchUrl: `https://docs.google.com/presentation/d/${encodeURIComponent(docId)}/export/pdf`,
        sourceType: 'google_slides',
        notes: 'export_pdf',
      }
    }

    if (/\/document\/d\//i.test(parsed.pathname)) {
      return {
        status: 'ok',
        originalUrl,
        fetchUrl: `https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=pdf`,
        sourceType: 'google_doc',
        notes: 'export_pdf',
      }
    }

    if (/\/spreadsheets\/d\//i.test(parsed.pathname)) {
      return {
        status: 'ok',
        originalUrl,
        fetchUrl: `https://docs.google.com/spreadsheets/d/${encodeURIComponent(docId)}/export?format=pdf`,
        sourceType: 'google_sheet',
        notes: 'export_pdf',
      }
    }
  }

  return { status: 'ok', originalUrl, fetchUrl: originalUrl, sourceType: 'direct_url', notes: '' }
}

function appendCookies(cookieHeader, response) {
  const setCookie = response.headers.get('set-cookie')
  if (!setCookie) return cookieHeader

  const cookieParts = setCookie
    .split(/,(?=\s*[^;,=\s]+=[^;,]+)/)
    .map((cookie) => cookie.split(';')[0].trim())
    .filter(Boolean)

  if (cookieParts.length === 0) return cookieHeader
  return [cookieHeader, ...cookieParts].filter(Boolean).join('; ')
}

function htmlLooksLikeGoogleConfirm(html) {
  return /confirm=/i.test(html) && /download/i.test(html)
}

function extractGoogleConfirmUrl(html, baseUrl) {
  const hrefMatches = [...html.matchAll(/href="([^"]+)"/gi)].map((match) => match[1].replace(/&amp;/g, '&'))
  const confirmHref = hrefMatches.find((href) => /confirm=/i.test(href) && /download|uc\?/i.test(href))
  if (!confirmHref) return ''
  try {
    return new URL(confirmHref, baseUrl).toString()
  } catch {
    return ''
  }
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' })
  } finally {
    clearTimeout(timeout)
  }
}

async function fetchDeckBytes(fetchUrl) {
  const startedAt = performance.now()
  let cookieHeader = ''
  let response = await fetchWithTimeout(fetchUrl, {
    headers: {
      'user-agent': 'Mozilla/5.0 deck-refetch-audit/1.0',
    },
  })
  cookieHeader = appendCookies(cookieHeader, response)

  let arrayBuffer = await response.arrayBuffer()
  let buffer = Buffer.from(arrayBuffer)
  let finalUrl = response.url
  let contentType = response.headers.get('content-type') || ''

  const headText = buffer.subarray(0, 8192).toString('utf8')
  if (contentType.includes('text/html') && htmlLooksLikeGoogleConfirm(headText)) {
    const confirmUrl = extractGoogleConfirmUrl(headText, response.url)
    if (confirmUrl) {
      response = await fetchWithTimeout(confirmUrl, {
        headers: {
          'user-agent': 'Mozilla/5.0 deck-refetch-audit/1.0',
          ...(cookieHeader ? { cookie: cookieHeader } : {}),
        },
      })
      cookieHeader = appendCookies(cookieHeader, response)
      arrayBuffer = await response.arrayBuffer()
      buffer = Buffer.from(arrayBuffer)
      finalUrl = response.url
      contentType = response.headers.get('content-type') || ''
    }
  }

  return {
    ok: response.ok,
    httpStatus: response.status,
    httpStatusText: response.statusText,
    finalUrl,
    contentType,
    buffer,
    downloadMs: Math.round(performance.now() - startedAt),
  }
}

async function validatePdfBuffer(buffer, options) {
  const reasons = []
  const byteSize = buffer.length
  const headerOffset = buffer.indexOf(Buffer.from('%PDF-'))
  const tail = buffer.subarray(Math.max(0, buffer.length - 4096)).toString('latin1')
  let pageCount = null
  let parserError = ''

  if (byteSize < options.minBytes) reasons.push('too_small')
  if (headerOffset < 0) reasons.push('no_pdf_header')
  if (headerOffset > 0) reasons.push('pdf_header_not_at_start')
  if (!tail.includes('%%EOF')) reasons.push('missing_eof')

  try {
    const parser = new PDFParse({ data: buffer })
    const info = await parser.getInfo({ parsePageInfo: false })
    await parser.destroy().catch(() => {})
    if (typeof info?.total === 'number' && info.total > 0) {
      pageCount = info.total
    } else {
      reasons.push('page_count_missing')
    }
  } catch (error) {
    parserError = error instanceof Error ? error.message : String(error)
    reasons.push('parser_open_failed')
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex')
  const validationStatus = reasons.length === 0 ? 'valid_pdf' : 'invalid_pdf'

  return {
    validationStatus,
    validationReasons: [...new Set(reasons)],
    byteSize,
    headerOffset,
    hasEof: tail.includes('%%EOF'),
    pageCount,
    sha256,
    parserError,
  }
}

async function fetchDeckRecords(supabase) {
  const { data, error } = await supabase
    .from('decks')
    .select(`
      deck_id,
      version,
      file_url,
      teams (
        team_name
      )
    `)
    .order('deck_id', { ascending: true })

  if (error) {
    const message = error.message || error.details || JSON.stringify(error)
    throw new Error(`Failed to fetch deck records: ${message}`)
  }
  return data || []
}

function teamNameFromDeck(deck) {
  const team = Array.isArray(deck.teams) ? deck.teams[0] : deck.teams
  return team?.team_name || 'Unknown Team'
}

function localPdfPathForDeck(deck, outputDir) {
  const teamName = teamNameFromDeck(deck)
  const filename = [
    sanitizeFilePart(teamName),
    sanitizeFilePart(deck.version || 'unknown_version'),
    sanitizeFilePart(deck.deck_id),
  ].join('_')
  return path.join(outputDir, `${filename}.pdf`)
}

async function writeBufferAtomically(finalPath, buffer) {
  const partialPath = `${finalPath}.partial`
  await fs.writeFile(partialPath, buffer)
  await fs.rename(partialPath, finalPath)
}

async function processDeck(deck, index, total, options) {
  const teamName = teamNameFromDeck(deck)
  const normalized = normalizeSourceUrl(deck.file_url)
  const localPath = localPdfPathForDeck(deck, options.outputDir)
  const relativeLocalPath = path.relative(options.cwd, localPath)
  const fetchedAt = new Date().toISOString()

  const baseRow = {
    deck_id: deck.deck_id || '',
    team_name: teamName,
    version: deck.version || '',
    original_url: normalized.originalUrl,
    source_type: normalized.sourceType,
    normalized_status: normalized.status,
    fetch_url: normalized.fetchUrl,
    resolved_url: '',
    local_path: relativeLocalPath,
    download_status: 'not_started',
    validation_status: '',
    validation_reasons: '',
    content_type: '',
    http_status: '',
    byte_size: '',
    page_count: '',
    sha256: '',
    header_offset: '',
    has_eof: '',
    download_ms: '',
    error: '',
    fetched_at: fetchedAt,
  }

  if (normalized.status !== 'ok') {
    return {
      ...baseRow,
      download_status: normalized.status,
      validation_status: 'not_downloaded',
      validation_reasons: normalized.status,
    }
  }

  if (options.dryRun) {
    return {
      ...baseRow,
      download_status: 'dry_run',
      validation_status: 'not_downloaded',
    }
  }

  if (!options.force && await pathExists(localPath)) {
    const existingBuffer = await fs.readFile(localPath)
    const validation = await validatePdfBuffer(existingBuffer, options)
    return {
      ...baseRow,
      download_status: 'cached',
      validation_status: validation.validationStatus,
      validation_reasons: validation.validationReasons.join(';'),
      byte_size: validation.byteSize,
      page_count: validation.pageCount ?? '',
      sha256: validation.sha256,
      header_offset: validation.headerOffset,
      has_eof: validation.hasEof,
      error: validation.parserError,
    }
  }

  try {
    const fetched = await fetchDeckBytes(normalized.fetchUrl)
    const validation = await validatePdfBuffer(fetched.buffer, options)
    const row = {
      ...baseRow,
      resolved_url: fetched.finalUrl,
      download_status: fetched.ok ? 'downloaded' : 'http_failed',
      validation_status: validation.validationStatus,
      validation_reasons: validation.validationReasons.join(';'),
      content_type: fetched.contentType,
      http_status: fetched.httpStatus,
      byte_size: validation.byteSize,
      page_count: validation.pageCount ?? '',
      sha256: validation.sha256,
      header_offset: validation.headerOffset,
      has_eof: validation.hasEof,
      download_ms: fetched.downloadMs,
      error: fetched.ok ? validation.parserError : fetched.httpStatusText,
    }

    if (fetched.ok && validation.validationStatus === 'valid_pdf') {
      await writeBufferAtomically(localPath, fetched.buffer)
    } else if (options.saveInvalid) {
      const invalidName = path.basename(localPath, '.pdf')
      const invalidPath = path.join(options.invalidDir, `${invalidName}.bin`)
      await writeBufferAtomically(invalidPath, fetched.buffer)
      row.local_path = path.relative(options.cwd, invalidPath)
    }

    console.log(`[${index + 1}/${total}] ${row.validation_status}: ${row.team_name} (${row.version})`)
    return row
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.log(`[${index + 1}/${total}] failed: ${teamName} (${deck.version || ''})`)
    return {
      ...baseRow,
      download_status: 'failed',
      validation_status: 'not_downloaded',
      validation_reasons: 'download_error',
      error: message,
    }
  }
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex
      nextIndex += 1
      results[currentIndex] = await worker(items[currentIndex], currentIndex)
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()))
  return results
}

async function writeManifestFiles(rows, auditDir) {
  const headers = [
    'deck_id',
    'team_name',
    'version',
    'original_url',
    'source_type',
    'normalized_status',
    'fetch_url',
    'resolved_url',
    'local_path',
    'download_status',
    'validation_status',
    'validation_reasons',
    'content_type',
    'http_status',
    'byte_size',
    'page_count',
    'sha256',
    'header_offset',
    'has_eof',
    'download_ms',
    'error',
    'fetched_at',
  ]

  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n')

  await fs.writeFile(path.join(auditDir, 'manifest.csv'), `${csv}\n`, 'utf8')
  await fs.writeFile(
    path.join(auditDir, 'manifest.jsonl'),
    `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`,
    'utf8'
  )

  const manualRows = rows.filter((row) => row.validation_status !== 'valid_pdf')
  const manualCsv = [
    headers.join(','),
    ...manualRows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n')
  await fs.writeFile(path.join(auditDir, 'manual_recovery_queue.csv'), `${manualCsv}\n`, 'utf8')

  const summary = rows.reduce(
    (acc, row) => {
      acc.total += 1
      acc.download_status_counts[row.download_status] = (acc.download_status_counts[row.download_status] || 0) + 1
      acc.validation_status_counts[row.validation_status] = (acc.validation_status_counts[row.validation_status] || 0) + 1
      if (row.validation_reasons) {
        for (const reason of String(row.validation_reasons).split(';').filter(Boolean)) {
          acc.validation_reason_counts[reason] = (acc.validation_reason_counts[reason] || 0) + 1
        }
      }
      if (row.validation_status === 'valid_pdf') {
        acc.valid_pdf_count += 1
        acc.valid_total_bytes += Number(row.byte_size || 0)
      }
      return acc
    },
    {
      total: 0,
      valid_pdf_count: 0,
      valid_total_bytes: 0,
      download_status_counts: {},
      validation_status_counts: {},
      validation_reason_counts: {},
    }
  )
  summary.invalid_or_missing_count = summary.total - summary.valid_pdf_count

  await fs.writeFile(path.join(auditDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  return summary
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  await loadLocalEnv(cwd)

  const outputDir = path.resolve(cwd, args.outputDir)
  const auditDir = path.resolve(cwd, args.auditDir)
  const invalidDir = path.join(auditDir, 'invalid-downloads')

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.')
  }

  await fs.mkdir(outputDir, { recursive: true })
  await fs.mkdir(auditDir, { recursive: true })
  if (args.saveInvalid) await fs.mkdir(invalidDir, { recursive: true })

  const supabase = createClient(supabaseUrl, supabaseServiceKey)
  let decks = await fetchDeckRecords(supabase)
  if (args.limit !== null) decks = decks.slice(0, args.limit)

  console.log(`Fetched ${decks.length} deck record(s).`)
  console.log(`Validated PDFs will be written to ${path.relative(cwd, outputDir)}`)
  console.log(`Audit files will be written to ${path.relative(cwd, auditDir)}`)

  const rows = await runWithConcurrency(
    decks,
    args.concurrency,
    (deck, index) => processDeck(deck, index, decks.length, {
      cwd,
      outputDir,
      auditDir,
      invalidDir,
      minBytes: args.minBytes,
      force: args.force,
      dryRun: args.dryRun,
      saveInvalid: args.saveInvalid,
    })
  )

  const summary = await writeManifestFiles(rows, auditDir)
  console.log('\nRefetch audit complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
