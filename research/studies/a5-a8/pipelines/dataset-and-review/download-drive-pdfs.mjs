import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { PDFParse } from 'pdf-parse'

const DEFAULT_INVENTORY = 'analysis/drive-roster-inventory/drive_pdf_inventory.csv'
const DEFAULT_OUTPUT_DIR = 'downloads/pitch-decks-drive-v1'
const DEFAULT_AUDIT_DIR = 'analysis/drive-pdf-downloads'
const DEFAULT_CONCURRENCY = 4
const DEFAULT_MIN_BYTES = 1024
const FETCH_TIMEOUT_MS = 120000

function parseArgs(argv) {
  const args = {
    inventory: DEFAULT_INVENTORY,
    outputDir: DEFAULT_OUTPUT_DIR,
    auditDir: DEFAULT_AUDIT_DIR,
    concurrency: DEFAULT_CONCURRENCY,
    minBytes: DEFAULT_MIN_BYTES,
    limit: null,
    force: false,
    saveInvalid: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--inventory') {
      args.inventory = next
      index += 1
    } else if (arg === '--out' || arg === '-o') {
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
  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new Error('--limit must be a positive integer')
  }

  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/download-drive-pdfs.mjs [options]

Options:
      --inventory <csv>    PDF inventory CSV. Default: ${DEFAULT_INVENTORY}
  -o, --out <dir>          Output directory for valid PDFs. Default: ${DEFAULT_OUTPUT_DIR}
      --audit-out <dir>    Audit output directory. Default: ${DEFAULT_AUDIT_DIR}
  -c, --concurrency <n>    Downloads to run in parallel. Default: ${DEFAULT_CONCURRENCY}
      --limit <n>          Download only first n PDF rows.
      --force              Redownload even if a local PDF already exists.
      --save-invalid       Save invalid bytes under the audit directory.
  -h, --help               Show this help.
`)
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
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function sanitizeFilePart(value) {
  return String(value || 'unknown')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 120) || 'unknown'
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

function localPathForRow(row, outputDir) {
  const folder = sanitizeFilePart(row.folder_title)
  const title = sanitizeFilePart(String(row.file_title || '').replace(/\.pdf$/i, ''))
  const id = sanitizeFilePart(row.drive_file_id)
  return path.join(outputDir, folder, `${title}_${id}.pdf`)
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

function appendCookies(cookieHeader, response) {
  const setCookie = response.headers.get('set-cookie')
  if (!setCookie) return cookieHeader
  const cookieParts = setCookie
    .split(/,(?=\s*[^;,=\s]+=[^;,]+)/)
    .map((cookie) => cookie.split(';')[0].trim())
    .filter(Boolean)
  return [cookieHeader, ...cookieParts].filter(Boolean).join('; ')
}

function extractGoogleConfirmUrl(html, baseUrl) {
  const hrefs = [...html.matchAll(/href="([^"]+)"/gi)]
    .map((match) => match[1].replace(/&amp;/g, '&'))
  const href = hrefs.find((candidate) => /confirm=/i.test(candidate) && /download|uc\?/i.test(candidate))
  if (!href) return ''
  try {
    return new URL(href, baseUrl).toString()
  } catch {
    return ''
  }
}

async function fetchPdfBytes(url) {
  const startedAt = performance.now()
  let cookieHeader = ''
  let response = await fetchWithTimeout(url, {
    headers: { 'user-agent': 'Mozilla/5.0 drive-pdf-downloader/1.0' },
  })
  cookieHeader = appendCookies(cookieHeader, response)
  let buffer = Buffer.from(await response.arrayBuffer())
  let contentType = response.headers.get('content-type') || ''
  let finalUrl = response.url

  const headText = buffer.subarray(0, 8192).toString('utf8')
  const confirmUrl = contentType.includes('text/html') ? extractGoogleConfirmUrl(headText, response.url) : ''
  if (confirmUrl) {
    response = await fetchWithTimeout(confirmUrl, {
      headers: {
        'user-agent': 'Mozilla/5.0 drive-pdf-downloader/1.0',
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
      },
    })
    cookieHeader = appendCookies(cookieHeader, response)
    buffer = Buffer.from(await response.arrayBuffer())
    contentType = response.headers.get('content-type') || ''
    finalUrl = response.url
  }

  return {
    ok: response.ok,
    httpStatus: response.status,
    httpStatusText: response.statusText,
    contentType,
    finalUrl,
    buffer,
    downloadMs: Math.round(performance.now() - startedAt),
  }
}

async function validatePdf(buffer, minBytes) {
  const reasons = []
  const headerOffset = buffer.indexOf(Buffer.from('%PDF-'))
  const tail = buffer.subarray(Math.max(0, buffer.length - 4096)).toString('latin1')
  let pageCount = null
  let parserError = ''

  if (buffer.length < minBytes) reasons.push('too_small')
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

  return {
    validation_status: reasons.length === 0 ? 'valid_pdf' : 'invalid_pdf',
    validation_reasons: [...new Set(reasons)].join(';'),
    byte_size: buffer.length,
    page_count: pageCount ?? '',
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    header_offset: headerOffset,
    has_eof: tail.includes('%%EOF'),
    parser_error: parserError,
  }
}

async function writeBufferAtomically(filePath, buffer) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const partialPath = `${filePath}.partial`
  await fs.writeFile(partialPath, buffer)
  await fs.rename(partialPath, filePath)
}

async function processRow(row, index, total, options) {
  const localPath = localPathForRow(row, options.outputDir)
  const relativeLocalPath = path.relative(options.cwd, localPath)
  const base = {
    folder_id: row.folder_id,
    folder_title: row.folder_title,
    folder_versions_in_roster: row.folder_versions_in_roster,
    drive_file_id: row.drive_file_id,
    file_title: row.file_title,
    file_view_url: row.file_view_url,
    downloadable_pdf_url: row.downloadable_pdf_url,
    local_path: relativeLocalPath,
    download_status: 'not_started',
    validation_status: '',
    validation_reasons: '',
    http_status: '',
    content_type: '',
    final_url: '',
    byte_size: '',
    page_count: '',
    sha256: '',
    header_offset: '',
    has_eof: '',
    download_ms: '',
    error: '',
  }

  if (!row.downloadable_pdf_url) {
    return {
      ...base,
      download_status: 'missing_download_url',
      validation_status: 'not_downloaded',
      validation_reasons: 'missing_download_url',
    }
  }

  if (!options.force && await pathExists(localPath)) {
    const existing = await fs.readFile(localPath)
    const validation = await validatePdf(existing, options.minBytes)
    console.log(`[${index + 1}/${total}] cached ${validation.validation_status}: ${row.file_title}`)
    return {
      ...base,
      download_status: 'cached',
      ...validation,
      error: validation.parser_error,
    }
  }

  try {
    const fetched = await fetchPdfBytes(row.downloadable_pdf_url)
    const validation = await validatePdf(fetched.buffer, options.minBytes)
    const out = {
      ...base,
      download_status: fetched.ok ? 'downloaded' : 'http_failed',
      http_status: fetched.httpStatus,
      content_type: fetched.contentType,
      final_url: fetched.finalUrl,
      download_ms: fetched.downloadMs,
      ...validation,
      error: fetched.ok ? validation.parser_error : fetched.httpStatusText,
    }

    if (fetched.ok && validation.validation_status === 'valid_pdf') {
      await writeBufferAtomically(localPath, fetched.buffer)
    } else if (options.saveInvalid) {
      const invalidPath = path.join(options.invalidDir, `${sanitizeFilePart(row.file_title)}_${sanitizeFilePart(row.drive_file_id)}.bin`)
      await writeBufferAtomically(invalidPath, fetched.buffer)
      out.local_path = path.relative(options.cwd, invalidPath)
    }

    console.log(`[${index + 1}/${total}] ${out.validation_status}: ${row.file_title}`)
    return out
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.log(`[${index + 1}/${total}] failed: ${row.file_title}`)
    return {
      ...base,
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
      const current = nextIndex
      nextIndex += 1
      results[current] = await worker(items[current], current)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()))
  return results
}

async function writeManifest(rows, auditDir) {
  const headers = [
    'folder_id',
    'folder_title',
    'folder_versions_in_roster',
    'drive_file_id',
    'file_title',
    'file_view_url',
    'downloadable_pdf_url',
    'local_path',
    'download_status',
    'validation_status',
    'validation_reasons',
    'http_status',
    'content_type',
    'final_url',
    'byte_size',
    'page_count',
    'sha256',
    'header_offset',
    'has_eof',
    'download_ms',
    'error',
  ]
  await fs.mkdir(auditDir, { recursive: true })
  await fs.writeFile(
    path.join(auditDir, 'manifest.csv'),
    `${[
      headers.join(','),
      ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )
  await fs.writeFile(
    path.join(auditDir, 'manifest.jsonl'),
    `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`,
    'utf8'
  )
  const failedRows = rows.filter((row) => row.validation_status !== 'valid_pdf')
  await fs.writeFile(
    path.join(auditDir, 'manual_recovery_queue.csv'),
    `${[
      headers.join(','),
      ...failedRows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const summary = rows.reduce((acc, row) => {
    acc.total += 1
    acc.download_status_counts[row.download_status] = (acc.download_status_counts[row.download_status] || 0) + 1
    acc.validation_status_counts[row.validation_status] = (acc.validation_status_counts[row.validation_status] || 0) + 1
    if (row.validation_status === 'valid_pdf') acc.valid_pdf_count += 1
    if (row.validation_reasons) {
      for (const reason of String(row.validation_reasons).split(';').filter(Boolean)) {
        acc.validation_reason_counts[reason] = (acc.validation_reason_counts[reason] || 0) + 1
      }
    }
    return acc
  }, {
    total: 0,
    valid_pdf_count: 0,
    download_status_counts: {},
    validation_status_counts: {},
    validation_reason_counts: {},
  })
  summary.invalid_or_missing_count = summary.total - summary.valid_pdf_count
  await fs.writeFile(path.join(auditDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  return summary
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const inventoryPath = path.resolve(cwd, args.inventory)
  const outputDir = path.resolve(cwd, args.outputDir)
  const auditDir = path.resolve(cwd, args.auditDir)
  const invalidDir = path.join(auditDir, 'invalid-downloads')

  await fs.mkdir(outputDir, { recursive: true })
  await fs.mkdir(auditDir, { recursive: true })
  if (args.saveInvalid) await fs.mkdir(invalidDir, { recursive: true })

  let rows = rowsToObjects(parseCsv(await fs.readFile(inventoryPath, 'utf8')))
    .filter((row) => row.is_pdf === '1')
  if (args.limit !== null) rows = rows.slice(0, args.limit)

  console.log(`PDF inventory rows: ${rows.length}`)
  console.log(`Writing valid PDFs to ${path.relative(cwd, outputDir)}`)
  console.log(`Writing audit files to ${path.relative(cwd, auditDir)}`)

  const results = await runWithConcurrency(
    rows,
    args.concurrency,
    (row, index) => processRow(row, index, rows.length, {
      cwd,
      outputDir,
      invalidDir,
      minBytes: args.minBytes,
      force: args.force,
      saveInvalid: args.saveInvalid,
    })
  )

  const summary = await writeManifest(results, auditDir)
  console.log('\nDrive PDF download complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
