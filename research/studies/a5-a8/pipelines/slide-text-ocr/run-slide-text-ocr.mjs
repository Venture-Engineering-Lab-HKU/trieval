#!/usr/bin/env node

import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../..')
const WORKSPACE_ROOT = path.dirname(REPO_ROOT)
const DEFAULT_MANIFEST = path.join(WORKSPACE_ROOT, 'Cohorts/raw_text_pairs/manifest.csv')
const DEFAULT_KEY = path.join(REPO_ROOT, 'data/processed/a5-a8/working-analysis/blind-review-official-v1/admin-pair-key.csv')
const DEFAULT_AUDIT = path.join(REPO_ROOT, 'data/processed/a5-a8/working-analysis/official-162-zip-audit/pair-audit.json')
const DEFAULT_ZIP_DIR = path.join(WORKSPACE_ROOT, 'Cohorts')
const DEFAULT_OUTPUT = path.join(REPO_ROOT, 'data/processed/a5-a8/slide-text-ocr-2026-08')
const DEFAULT_INTERIM = path.join(REPO_ROOT, 'data/interim/a5-a8/slide-text-ocr-2026-08')

function parseArgs(argv) {
  const args = {
    manifest: DEFAULT_MANIFEST,
    key: DEFAULT_KEY,
    audit: DEFAULT_AUDIT,
    zipDir: DEFAULT_ZIP_DIR,
    output: DEFAULT_OUTPUT,
    interim: DEFAULT_INTERIM,
    concurrency: 3,
    width: 1800,
    limit: null,
    force: false,
    aggregateOnly: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--manifest') args.manifest = path.resolve(next), index += 1
    else if (arg === '--key') args.key = path.resolve(next), index += 1
    else if (arg === '--audit') args.audit = path.resolve(next), index += 1
    else if (arg === '--zip-dir') args.zipDir = path.resolve(next), index += 1
    else if (arg === '--output') args.output = path.resolve(next), index += 1
    else if (arg === '--interim') args.interim = path.resolve(next), index += 1
    else if (arg === '--concurrency') args.concurrency = Number.parseInt(next, 10), index += 1
    else if (arg === '--width') args.width = Number.parseInt(next, 10), index += 1
    else if (arg === '--limit') args.limit = Number.parseInt(next, 10), index += 1
    else if (arg === '--force') args.force = true
    else if (arg === '--aggregate-only') args.aggregateOnly = true
    else if (arg === '--help' || arg === '-h') {
      process.stdout.write(`Run local Thai+English OCR on every page while retaining native PDF text separately.\n\n`)
      process.stdout.write(`Options: --limit N --concurrency N --width PX --force --aggregate-only\n`)
      process.exit(0)
    } else throw new Error(`Unknown argument: ${arg}`)
  }
  if (!Number.isInteger(args.concurrency) || args.concurrency < 1) throw new Error('--concurrency must be positive')
  if (!Number.isInteger(args.width) || args.width < 800) throw new Error('--width must be at least 800')
  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) throw new Error('--limit must be positive')
  args.tessdata = path.join(args.interim, 'tessdata')
  return args
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') field += '"', index += 1
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') row.push(field), field = ''
    else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') field += char
  }
  if (field || row.length) row.push(field), rows.push(row)
  const [headers, ...data] = rows
  return data.filter((values) => values.some(Boolean))
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])))
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

async function writeCsv(filePath, headers, rows) {
  const text = [headers.join(','), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))].join('\n')
  await fsp.writeFile(filePath, `${text}\n`, 'utf8')
}

function safeId(value) {
  return String(value || '').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 140)
}

function visibleChars(text) {
  return String(text || '').replace(/\s/g, '').length
}

function countThai(text) {
  return (String(text || '').match(/[\u0E00-\u0E7F]/g) || []).length
}

function countWords(text) {
  return (String(text || '').match(/[\p{L}\p{N}]+/gu) || []).length
}

function outputMethod(value) {
  return ({ 'native+ocr': 'mixed', native_only: 'native', ocr_only: 'ocr', blank: 'blank' })[value] || value
}

function outputVersion(value) {
  if (value === 'selected_official') return 'selected'
  if (value === 'alternate_candidate') return 'alternate'
  if (value === 'sole_candidate_unselected') return 'sole_candidate'
  return value
}

async function runProcess(command, arguments_, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, arguments_, { ...options, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(`${command} exited ${code}: ${stderr.trim()}`))
    })
  })
}

async function extractZipMember(zipPath, memberPath, destinationPath) {
  await fsp.mkdir(path.dirname(destinationPath), { recursive: true })
  await new Promise((resolve, reject) => {
    const child = spawn('unzip', ['-p', zipPath, memberPath], { stdio: ['ignore', 'pipe', 'pipe'] })
    const output = fs.createWriteStream(destinationPath)
    let stderr = ''
    let processClosed = false
    let streamFinished = false
    let exitCode = null
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.on('error', reject)
    output.on('error', reject)
    child.stdout.pipe(output)
    const done = () => {
      if (!processClosed || !streamFinished) return
      if (exitCode === 0) resolve()
      else reject(new Error(`unzip exited ${exitCode}: ${stderr.trim()}`))
    }
    child.on('close', (code) => { processClosed = true; exitCode = code; done() })
    output.on('finish', () => { streamFinished = true; done() })
  })
}

function parseTsv(tsv) {
  const lines = String(tsv || '').trim().split(/\r?\n/)
  if (lines.length < 2) return { text: '', confidence: null, wordCount: 0 }
  const header = lines[0].split('\t')
  const confIndex = header.indexOf('conf')
  const textIndex = header.indexOf('text')
  const blockIndex = header.indexOf('block_num')
  const paragraphIndex = header.indexOf('par_num')
  const lineIndex = header.indexOf('line_num')
  const scores = []
  const textLines = []
  let lineKey = ''
  for (const line of lines.slice(1)) {
    const fields = line.split('\t')
    const word = fields[textIndex]?.trim()
    const score = Number(fields[confIndex])
    if (!word || !Number.isFinite(score) || score < 0) continue
    scores.push(score)
    const nextKey = `${fields[blockIndex]}:${fields[paragraphIndex]}:${fields[lineIndex]}`
    if (nextKey !== lineKey) {
      textLines.push([])
      lineKey = nextKey
    }
    textLines.at(-1).push(word)
  }
  return {
    text: textLines.map((words) => words.join(' ')).join('\n').trim(),
    confidence: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) / 10 : null,
    wordCount: scores.length,
  }
}

function buildVersionMetadata(manifestRows, keyRows, audit) {
  const selected = new Map()
  for (const row of keyRows) {
    const a5Path = row.deck_x_actual_wave === 'A5' ? row.deck_x_source_path : row.deck_y_source_path
    const a8Path = row.deck_x_actual_wave === 'A8' ? row.deck_x_source_path : row.deck_y_source_path
    selected.set(a5Path, { canonical_key: row.pair_id, canonical_team_name: row.team_name, version_status: 'selected_official', selection_reason: row.a5_selection_reason })
    selected.set(a8Path, { canonical_key: row.pair_id, canonical_team_name: row.team_name, version_status: 'selected_official', selection_reason: row.a8_selection_reason })
  }
  const candidates = new Map()
  for (const pair of audit.pairs || []) {
    for (const wave of ['A5', 'A8']) {
      const paths = pair[`${wave.toLowerCase()}Candidates`] || []
      for (const candidate of paths) candidates.set(candidate, { pair, candidateCount: paths.length })
    }
  }
  return manifestRows.map((row) => {
    const selectedValue = selected.get(row.source_pdf_path_in_zip)
    const candidate = candidates.get(row.source_pdf_path_in_zip)
    const alternateStatus = candidate ? (candidate.candidateCount > 1 ? 'alternate_candidate' : 'sole_candidate_unselected') : 'unmatched_source'
    return {
      ...row,
      deck_id: safeId(`${row.pair_id}_${row.stage}_${row.sha256.slice(0, 10)}`),
      canonical_key: selectedValue?.canonical_key || row.pair_id,
      canonical_team_name: selectedValue?.canonical_team_name || candidate?.pair?.teamName || row.team_name_from_filename,
      official_team_id: candidate?.pair?.teamId || '',
      version_status: selectedValue?.version_status || alternateStatus,
      selection_reason: selectedValue?.selection_reason || (candidate ? `${candidate.candidateCount}_candidate_source_not_selected` : 'not_in_official_pair_audit'),
    }
  }).sort((left, right) => Number(left.cohort) - Number(right.cohort) || left.canonical_team_name.localeCompare(right.canonical_team_name) || left.stage.localeCompare(right.stage) || left.source_pdf_path_in_zip.localeCompare(right.source_pdf_path_in_zip))
}

async function ocrPage(imagePath, outputBase, tessdata) {
  await runProcess('tesseract', [imagePath, outputBase, '--tessdata-dir', tessdata, '-l', 'tha+eng', '--psm', '6', 'tsv'])
  const tsv = await fsp.readFile(`${outputBase}.tsv`, 'utf8').catch(() => '')
  const quality = parseTsv(tsv)
  return quality
}

async function processPdf(row, args, PDFParse, engine) {
  const cachePath = path.join(args.interim, 'pdf-results', `${row.deck_id}.json`)
  if (!args.force) {
    const cached = await fsp.readFile(cachePath, 'utf8').then((text) => JSON.parse(text)).catch(() => null)
    if (cached?.status === 'ok' && cached.source_pdf_sha256 === row.sha256 && cached.render_width === args.width && cached.ocr_languages === 'tha+eng') {
      return { ...cached, cache_status: 'reused' }
    }
  }
  const startedAt = Date.now()
  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'a5-a8-ocr-'))
  const pdfPath = path.join(tempDir, 'source.pdf')
  let parser = null
  try {
    await extractZipMember(path.join(args.zipDir, row.source_zip), row.source_pdf_path_in_zip, pdfPath)
    const buffer = await fsp.readFile(pdfPath)
    const sha = crypto.createHash('sha256').update(buffer).digest('hex')
    if (sha !== row.sha256) throw new Error('extracted PDF checksum mismatch')
    parser = new PDFParse({ data: buffer })
    const nativeResult = await parser.getText({ pageJoiner: '' })
    if (nativeResult.total !== Number(row.page_count)) throw new Error(`page-count mismatch: expected ${row.page_count}, parsed ${nativeResult.total}`)
    const pages = []
    for (let pageNumber = 1; pageNumber <= nativeResult.total; pageNumber += 1) {
      const screenshot = await parser.getScreenshot({ partial: [pageNumber], desiredWidth: args.width, imageBuffer: true, imageDataUrl: false })
      const rendered = screenshot.pages[0]
      if (!rendered?.data?.length) throw new Error(`page ${pageNumber} produced no screenshot`)
      const imagePath = path.join(tempDir, `page-${String(pageNumber).padStart(3, '0')}.png`)
      const outputBase = path.join(tempDir, `ocr-${String(pageNumber).padStart(3, '0')}`)
      await fsp.writeFile(imagePath, rendered.data)
      const ocr = await ocrPage(imagePath, outputBase, args.tessdata)
      const nativeText = nativeResult.getPageText(pageNumber).trim()
      const nativeCount = visibleChars(nativeText)
      const ocrCount = visibleChars(ocr.text)
      pages.push({
        slide_no: pageNumber,
        slide_text_native: nativeText,
        slide_text_ocr: ocr.text,
        extraction_method: nativeCount > 0 && ocrCount > 0 ? 'native+ocr' : nativeCount > 0 ? 'native_only' : ocrCount > 0 ? 'ocr_only' : 'blank',
        native_chars: nativeCount,
        ocr_chars: ocrCount,
        native_words: countWords(nativeText),
        ocr_words: countWords(ocr.text),
        native_thai_chars: countThai(nativeText),
        ocr_thai_chars: countThai(ocr.text),
        ocr_confidence: ocr.confidence,
        ocr_confident_words: ocr.wordCount,
        render_width: rendered.width,
        render_height: rendered.height,
      })
      if (pageNumber % 10 === 0) process.stdout.write(`  ${row.deck_id}: ${pageNumber}/${nativeResult.total} pages\n`)
    }
    const result = {
      status: 'ok', cache_status: 'fresh', deck_id: row.deck_id,
      source_pdf_sha256: row.sha256, page_count: pages.length,
      render_width: args.width, ocr_languages: 'tha+eng', engine,
      duration_ms: Date.now() - startedAt, timestamp: new Date().toISOString(), pages, error: '',
    }
    await fsp.mkdir(path.dirname(cachePath), { recursive: true })
    await fsp.writeFile(cachePath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    return result
  } catch (error) {
    const result = {
      status: 'failed', cache_status: 'fresh', deck_id: row.deck_id,
      source_pdf_sha256: row.sha256, page_count: 0,
      render_width: args.width, ocr_languages: 'tha+eng', engine,
      duration_ms: Date.now() - startedAt, timestamp: new Date().toISOString(), pages: [],
      error: error instanceof Error ? error.message : String(error),
    }
    await fsp.mkdir(path.dirname(cachePath), { recursive: true })
    await fsp.writeFile(cachePath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
    return result
  } finally {
    if (parser) await parser.destroy().catch(() => undefined)
    await fsp.rm(tempDir, { recursive: true, force: true })
  }
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await mapper(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

async function aggregate(rows, args) {
  await fsp.mkdir(args.output, { recursive: true })
  const results = []
  for (const row of rows) {
    const cachePath = path.join(args.interim, 'pdf-results', `${row.deck_id}.json`)
    const value = await fsp.readFile(cachePath, 'utf8').then((text) => JSON.parse(text)).catch(() => null)
    if (value) results.push(value)
  }
  const resultById = new Map(results.map((result) => [result.deck_id, result]))
  const sourceRows = rows.map((row) => {
    const result = resultById.get(row.deck_id)
    return {
      deck_id: row.deck_id, canonical_key: row.canonical_key, canonical_team_name: row.canonical_team_name,
      source_team_name: row.team_name_from_filename, cohort: row.cohort, wave: row.stage,
      official_team_id: row.official_team_id, version_status: row.version_status, selection_reason: row.selection_reason,
      source_zip: row.source_zip, source_pdf_path_in_zip: row.source_pdf_path_in_zip,
      source_pdf_filename: path.basename(row.source_pdf_path_in_zip), source_pdf_sha256: row.sha256,
      expected_page_count: row.page_count, processing_status: result?.status || 'not_run', processed_page_count: result?.page_count || 0,
      duration_ms: result?.duration_ms || '', error: result?.error || '',
    }
  })
  const longRows = []
  for (const row of rows) {
    const result = resultById.get(row.deck_id)
    if (result?.status !== 'ok') continue
    for (const page of result.pages) {
      longRows.push({
        deck_id: row.deck_id, canonical_key: row.canonical_key, team_name: row.canonical_team_name,
        source_team_name: row.team_name_from_filename, cohort: row.cohort, wave: row.stage,
        slide_no: page.slide_no, slide_text_native: page.slide_text_native, slide_text_ocr: page.slide_text_ocr,
        extraction_method: outputMethod(page.extraction_method), native_chars: page.native_chars, ocr_chars: page.ocr_chars,
        native_words: page.native_words, ocr_words: page.ocr_words, native_thai_chars: page.native_thai_chars,
        ocr_thai_chars: page.ocr_thai_chars, ocr_confidence: page.ocr_confidence ?? '',
        source_pdf_filename: path.basename(row.source_pdf_path_in_zip), source_pdf_sha256: row.sha256,
        version_status: outputVersion(row.version_status),
      })
    }
  }
  const sourceHeaders = Object.keys(sourceRows[0] || {})
  const longHeaders = Object.keys(longRows[0] || {
    deck_id: '', canonical_key: '', team_name: '', source_team_name: '', cohort: '', wave: '', slide_no: '',
    slide_text_native: '', slide_text_ocr: '', extraction_method: '', native_chars: '', ocr_chars: '', native_words: '',
    ocr_words: '', native_thai_chars: '', ocr_thai_chars: '', ocr_confidence: '', source_pdf_filename: '',
    source_pdf_sha256: '', version_status: '',
  })
  await Promise.all([
    writeCsv(path.join(args.output, 'source_version_manifest.csv'), sourceHeaders, sourceRows),
    writeCsv(path.join(args.interim, 'slide_text_long.csv'), longHeaders, longRows),
    fsp.writeFile(path.join(args.interim, 'slide_text_long.jsonl'), `${longRows.map((row) => JSON.stringify(row)).join('\n')}${longRows.length ? '\n' : ''}`, 'utf8'),
  ])
  const ok = sourceRows.filter((row) => row.processing_status === 'ok')
  const summary = {
    generated_at: new Date().toISOString(), scope: 'all PDF sources in the immutable raw_text_pairs manifest',
    source_pdfs_expected: rows.length, source_pdfs_processed: ok.length,
    unique_source_contents: new Set(sourceRows.map((row) => row.source_pdf_sha256)).size,
    byte_identical_duplicate_rows: sourceRows.length - new Set(sourceRows.map((row) => row.source_pdf_sha256)).size,
    source_pdfs_failed: sourceRows.filter((row) => row.processing_status === 'failed').length,
    source_pdfs_not_run: sourceRows.filter((row) => row.processing_status === 'not_run').length,
    pages_expected: sourceRows.reduce((sum, row) => sum + Number(row.expected_page_count || 0), 0),
    pages_processed: longRows.length,
    selected_official_pdfs_processed: sourceRows.filter((row) => row.version_status === 'selected_official' && row.processing_status === 'ok').length,
    pages_with_native_text: longRows.filter((row) => Number(row.native_chars) > 0).length,
    pages_with_ocr_text: longRows.filter((row) => Number(row.ocr_chars) > 0).length,
    pages_with_thai_ocr: longRows.filter((row) => Number(row.ocr_thai_chars) > 0).length,
    pages_recovered_by_ocr_only: longRows.filter((row) => Number(row.native_chars) === 0 && Number(row.ocr_chars) > 0).length,
    pages_native_sparse_ocr_substantive: longRows.filter((row) => Number(row.native_chars) < 80 && Number(row.ocr_chars) >= 80).length,
    mean_ocr_confidence: (() => {
      const values = longRows.filter((row) => row.ocr_confidence !== '').map((row) => Number(row.ocr_confidence)).filter(Number.isFinite)
      return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 : null
    })(),
    ocr_confidence_bands: Object.fromEntries([
      ['below_50', longRows.filter((row) => row.ocr_confidence !== '' && Number(row.ocr_confidence) < 50).length],
      ['50_to_69_9', longRows.filter((row) => row.ocr_confidence !== '' && Number(row.ocr_confidence) >= 50 && Number(row.ocr_confidence) < 70).length],
      ['70_to_84_9', longRows.filter((row) => row.ocr_confidence !== '' && Number(row.ocr_confidence) >= 70 && Number(row.ocr_confidence) < 85).length],
      ['85_plus', longRows.filter((row) => row.ocr_confidence !== '' && Number(row.ocr_confidence) >= 85).length],
    ]),
    low_word_pages: {
      below_5_ocr_words: longRows.filter((row) => Number(row.ocr_words) < 5).length,
      below_10_ocr_words: longRows.filter((row) => Number(row.ocr_words) < 10).length,
      below_5_native_words: longRows.filter((row) => Number(row.native_words) < 5).length,
      below_10_native_words: longRows.filter((row) => Number(row.native_words) < 10).length,
    },
    layout_text_markers: {
      native_pages_with_line_breaks: longRows.filter((row) => String(row.slide_text_native).includes('\n')).length,
      native_pages_with_tabs: longRows.filter((row) => String(row.slide_text_native).includes('\t')).length,
      ocr_pages_with_line_breaks: longRows.filter((row) => String(row.slide_text_ocr).includes('\n')).length,
    },
    mixed_script_token_proxy: (() => {
      const tokens = longRows.flatMap((row) => String(row.slide_text_ocr).match(/\S+/g) || [])
      const mixed = tokens.filter((token) => /[A-Za-z]/.test(token) && /[\u0E00-\u0E7F]/.test(token)).length
      return { mixed_thai_latin_tokens: mixed, total_ocr_tokens: tokens.length, rate: tokens.length ? Math.round(mixed / tokens.length * 100000) / 100000 : null }
    })(),
    exemplar_decks: ['primo', 'theomelet', 'nabsolute', 'healthtag', 'ev'].map((name) => {
      const matching = longRows.filter((row) => String(row.team_name).toLowerCase().replace(/[^a-z0-9]/g, '') === name)
      return { exemplar: name, source_pdfs: new Set(matching.map((row) => row.source_pdf_sha256)).size, pages: matching.length, pages_with_thai_ocr: matching.filter((row) => Number(row.ocr_thai_chars) > 0).length }
    }),
    extraction_contract: {
      native_and_ocr_kept_separate: true, ocr_languages: 'tha+eng', renderer_width: args.width,
      raw_pdf_mutated: false, cache_directory: path.relative(REPO_ROOT, path.join(args.interim, 'pdf-results')),
      page_text_directory: path.relative(REPO_ROOT, args.interim),
      thai_traineddata_source: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/tha.traineddata',
      generating_command: 'pnpm research:a5-a8:slide-ocr -- --concurrency 5 --width 1600',
    },
  }
  await fsp.writeFile(path.join(args.output, 'qa_summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  return summary
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  for (const language of ['eng', 'tha']) {
    await fsp.access(path.join(args.tessdata, `${language}.traineddata`)).catch(() => {
      throw new Error(`Missing ${language}.traineddata under ${args.tessdata}`)
    })
  }
  const [manifestRows, keyRows, audit, tesseractVersion] = await Promise.all([
    fsp.readFile(args.manifest, 'utf8').then(parseCsv),
    fsp.readFile(args.key, 'utf8').then(parseCsv),
    fsp.readFile(args.audit, 'utf8').then(JSON.parse),
    runProcess('tesseract', ['--version']).then((result) => result.stdout.split(/\r?\n/)[0]),
  ])
  const rows = buildVersionMetadata(manifestRows, keyRows, audit)
  if (rows.length !== 340) throw new Error(`Expected 340 source PDFs, found ${rows.length}`)
  await fsp.mkdir(path.join(args.interim, 'pdf-results'), { recursive: true })
  if (!args.aggregateOnly) {
    const { PDFParse } = await import(pathToFileURL(path.join(REPO_ROOT, 'apps/web/node_modules/pdf-parse/dist/pdf-parse/esm/index.js')).href)
    const selectedRows = args.limit === null ? rows : rows.slice(0, args.limit)
    process.stdout.write(`Local OCR: ${selectedRows.length}/${rows.length} PDFs, ${selectedRows.reduce((sum, row) => sum + Number(row.page_count), 0)} pages, concurrency ${args.concurrency}\n`)
    let completed = 0
    await mapWithConcurrency(selectedRows, args.concurrency, async (row) => {
      const result = await processPdf(row, args, PDFParse, tesseractVersion)
      completed += 1
      process.stdout.write(`[${completed}/${selectedRows.length}] ${row.deck_id}: ${result.status}, ${result.page_count} pages, ${Math.round(result.duration_ms / 1000)}s, ${result.cache_status}\n`)
      return result
    })
  }
  const summary = await aggregate(rows, args)
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

await main()
