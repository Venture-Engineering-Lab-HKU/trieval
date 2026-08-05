import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { PDFParse } from 'pdf-parse'

const DEFAULT_QUEUE = 'analysis/drive-pdf-downloads/manual_recovery_queue.csv'
const DEFAULT_OUT_DIR = 'analysis/drive-pdf-downloads/recovery-attempts'
const FETCH_TIMEOUT_MS = 120000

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
  if (field.length || row.length) row.push(field.replace(/\r$/, '')), rows.push(row)
  return rows
}

function rowsToObjects(rows) {
  const headers = rows[0] || []
  return rows.slice(1)
    .filter((row) => row.some((cell) => String(cell || '').trim()))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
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

async function fetchWithTimeout(url, headers = {}) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': 'Mozilla/5.0 drive-pdf-recovery/1.0',
        accept: 'application/pdf,text/html,*/*',
        ...headers,
      },
    })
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

function extractConfirmUrls(html, baseUrl) {
  const urls = new Set()
  for (const match of html.matchAll(/href="([^"]+)"/gi)) {
    const href = match[1].replace(/&amp;/g, '&')
    if (/confirm=/i.test(href) || /download/i.test(href)) {
      try {
        urls.add(new URL(href, baseUrl).toString())
      } catch {}
    }
  }
  for (const match of html.matchAll(/"(https?:\/\/[^"]*(?:confirm|download)[^"]*)"/gi)) {
    try {
      urls.add(match[1].replace(/\\u003d/g, '=').replace(/\\u0026/g, '&'))
    } catch {}
  }
  return [...urls]
}

async function validatePdf(buffer) {
  const reasons = []
  const headerOffset = buffer.indexOf(Buffer.from('%PDF-'))
  const tail = buffer.subarray(Math.max(0, buffer.length - 4096)).toString('latin1')
  let pageCount = ''
  let parserError = ''

  if (buffer.length < 1024) reasons.push('too_small')
  if (headerOffset < 0) reasons.push('no_pdf_header')
  if (headerOffset > 0) reasons.push('pdf_header_not_at_start')
  if (!tail.includes('%%EOF')) reasons.push('missing_eof')

  try {
    const parser = new PDFParse({ data: buffer })
    const info = await parser.getInfo({ parsePageInfo: false })
    await parser.destroy().catch(() => {})
    if (typeof info?.total === 'number' && info.total > 0) pageCount = info.total
    else reasons.push('page_count_missing')
  } catch (error) {
    parserError = error instanceof Error ? error.message : String(error)
    reasons.push('parser_open_failed')
  }

  return {
    validation_status: reasons.length ? 'invalid_pdf' : 'valid_pdf',
    validation_reasons: [...new Set(reasons)].join(';'),
    byte_size: buffer.length,
    page_count: pageCount,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    header_offset: headerOffset,
    has_eof: tail.includes('%%EOF'),
    parser_error: parserError,
  }
}

function candidateUrls(fileId) {
  return [
    `https://drive.google.com/uc?export=download&id=${fileId}`,
    `https://drive.google.com/uc?export=download&confirm=t&id=${fileId}`,
    `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
    `https://docs.google.com/uc?export=download&id=${fileId}`,
    `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
  ]
}

async function attemptUrl(url) {
  const startedAt = performance.now()
  let cookie = ''
  let response = await fetchWithTimeout(url)
  cookie = appendCookies(cookie, response)
  let buffer = Buffer.from(await response.arrayBuffer())
  let contentType = response.headers.get('content-type') || ''
  const chain = [{ url, final_url: response.url, http_status: response.status, content_type: contentType, byte_size: buffer.length }]

  if (contentType.includes('text/html')) {
    const html = buffer.subarray(0, 64_000).toString('utf8')
    for (const confirmUrl of extractConfirmUrls(html, response.url).slice(0, 5)) {
      response = await fetchWithTimeout(confirmUrl, cookie ? { cookie } : {})
      cookie = appendCookies(cookie, response)
      buffer = Buffer.from(await response.arrayBuffer())
      contentType = response.headers.get('content-type') || ''
      chain.push({ url: confirmUrl, final_url: response.url, http_status: response.status, content_type: contentType, byte_size: buffer.length })
      if (!contentType.includes('text/html')) break
    }
  }

  return {
    ok: response.ok,
    http_status: response.status,
    content_type: contentType,
    final_url: response.url,
    buffer,
    chain,
    download_ms: Math.round(performance.now() - startedAt),
  }
}

async function main() {
  const cwd = process.cwd()
  const queuePath = path.resolve(cwd, process.argv[2] || DEFAULT_QUEUE)
  const outDir = path.resolve(cwd, process.argv[3] || DEFAULT_OUT_DIR)
  await fs.mkdir(outDir, { recursive: true })

  const rows = rowsToObjects(parseCsv(await fs.readFile(queuePath, 'utf8')))
  const attempts = []
  const recovered = []

  for (const row of rows) {
    if (!row.drive_file_id || row.validation_status === 'valid_pdf') continue
    for (const url of candidateUrls(row.drive_file_id)) {
      const fetched = await attemptUrl(url)
      const validation = await validatePdf(fetched.buffer)
      const record = {
        drive_file_id: row.drive_file_id,
        file_title: row.file_title,
        source_url: url,
        http_status: fetched.http_status,
        content_type: fetched.content_type,
        final_url: fetched.final_url,
        download_ms: fetched.download_ms,
        ...validation,
        chain: fetched.chain,
      }
      attempts.push(record)
      console.log(`${validation.validation_status}: ${row.file_title} via ${url}`)

      const prefix = `${sanitizeFilePart(row.file_title)}_${sanitizeFilePart(row.drive_file_id)}_${attempts.length}`
      await fs.writeFile(path.join(outDir, `${prefix}.head.txt`), fetched.buffer.subarray(0, 4096).toString('utf8'))

      if (validation.validation_status === 'valid_pdf') {
        const targetPath = path.resolve(cwd, row.local_path)
        await fs.mkdir(path.dirname(targetPath), { recursive: true })
        await fs.writeFile(targetPath, fetched.buffer)
        recovered.push({ ...record, local_path: row.local_path })
        break
      }
    }
  }

  await fs.writeFile(path.join(outDir, 'attempts.json'), `${JSON.stringify(attempts, null, 2)}\n`)
  await fs.writeFile(path.join(outDir, 'recovered.json'), `${JSON.stringify(recovered, null, 2)}\n`)
  console.log(`Recovered ${recovered.length} of ${rows.length} queued files.`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
