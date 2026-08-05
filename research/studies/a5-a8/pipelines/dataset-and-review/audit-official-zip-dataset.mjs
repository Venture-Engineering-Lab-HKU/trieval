import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PDFParse } from 'pdf-parse'

const DEFAULT_ROSTER = "162 Teams - Pitch Decks' URL.xlsx - Sheet1.csv"
const DEFAULT_DATASET = 'downloads/official-162-zip-v1'
const DEFAULT_OUTPUT = 'working_analysis/official-162-zip-audit'
const DEFAULT_CONCURRENCY = 6

function parseArgs(argv) {
  const args = {
    roster: DEFAULT_ROSTER,
    dataset: DEFAULT_DATASET,
    output: DEFAULT_OUTPUT,
    concurrency: DEFAULT_CONCURRENCY,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--roster') {
      args.roster = next
      index += 1
    } else if (arg === '--dataset') {
      args.dataset = next
      index += 1
    } else if (arg === '--out') {
      args.output = next
      index += 1
    } else if (arg === '--concurrency') {
      args.concurrency = Number.parseInt(next, 10)
      index += 1
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (!Number.isInteger(args.concurrency) || args.concurrency < 1) {
    throw new Error('--concurrency must be a positive integer')
  }

  return args
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    const next = text[index + 1]
    if (quoted) {
      if (character === '"' && next === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        field += character
      }
      continue
    }

    if (character === '"') quoted = true
    else if (character === ',') {
      row.push(field)
      field = ''
    } else if (character === '\n') {
      row.push(field.replace(/\r$/, ''))
      rows.push(row)
      row = []
      field = ''
    } else {
      field += character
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
  return rows.slice(1).map((row) =>
    Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])),
  )
}

function validRosterRows(rows) {
  return rows
    .filter((row) => /^[1-4]$/.test(String(row.Cohort || '').trim()))
    .filter((row) => String(row.Team || '').trim())
    .map((row, index) => ({
      rosterIndex: index + 1,
      cohort: Number(row.Cohort),
      teamId: String(row.ID || '').trim(),
      teamName: String(row.Team || '').trim(),
    }))
}

async function walkFiles(directory) {
  const files = []
  const entries = await fs.readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await walkFiles(fullPath))
    else if (entry.isFile()) files.push(fullPath)
  }
  return files
}

function normalizeName(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '')
}

function parseFileIdentity(filePath, datasetRoot) {
  const relativePath = path.relative(datasetRoot, filePath)
  const directoryName = path.dirname(relativePath)
  const filename = path.basename(filePath)
  const cohort = Number(
    directoryName.match(/cohort\s*([1-4])/i)?.[1]
      || filename.match(/^C([1-4])_/i)?.[1]
      || 0,
  )
  const wave = /week\s*5/i.test(directoryName)
    ? 'A5'
    : /week\s*8/i.test(directoryName)
      ? 'A8'
      : filename.match(/_A(5|8)(?:\b|[_.( ])/i)?.[1]
        ? `A${filename.match(/_A(5|8)(?:\b|[_.( ])/i)[1]}`
        : ''
  const filenameId = filename.match(/^C[1-4]_(\d{3})_/i)?.[1] || ''
  const normalizedStem = normalizeName(filename.replace(/\.pdf$/i, ''))

  return {
    absolutePath: filePath,
    relativePath,
    filename,
    cohort,
    wave,
    filenameId,
    normalizedStem,
  }
}

async function validatePdf(identity) {
  const buffer = await fs.readFile(identity.absolutePath)
  const headerOffset = buffer.indexOf(Buffer.from('%PDF-'))
  const tail = buffer.subarray(Math.max(0, buffer.length - 4096)).toString('latin1')
  const reasons = []
  let pageCount = null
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
    ...identity,
    byteSize: buffer.length,
    pageCount,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    validationStatus: reasons.length ? 'invalid_pdf' : 'valid_pdf',
    validationReasons: [...new Set(reasons)],
    parserError,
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

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()),
  )
  return results
}

function nameScore(file, rosterRow) {
  const normalizedTeam = normalizeName(rosterRow.teamName)
  if (!normalizedTeam) return 0
  if (file.normalizedStem.includes(normalizedTeam)) return 100

  const tokens = String(rosterRow.teamName)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3)
  const hits = tokens.filter((token) => file.normalizedStem.includes(token)).length
  return tokens.length ? Math.round((hits / tokens.length) * 80) : 0
}

function candidatesFor(rosterRow, wave, files) {
  const sameGroup = files.filter(
    (file) => file.cohort === rosterRow.cohort && file.wave === wave,
  )
  const numericRosterId = rosterRow.teamId
    ? String(Number(rosterRow.teamId)).padStart(3, '0')
    : ''
  const exactId = numericRosterId
    ? sameGroup.filter((file) => file.filenameId === numericRosterId)
    : []
  const pool = exactId.length
    ? exactId
    : sameGroup
        .map((file) => ({ file, score: nameScore(file, rosterRow) }))
        .filter((entry) => entry.score >= 55)
        .sort((left, right) => right.score - left.score)
        .filter((entry, index, entries) => entry.score === entries[0]?.score)
        .map((entry) => entry.file)

  return pool.sort((left, right) => left.filename.localeCompare(right.filename))
}

function statusFor(a5Candidates, a8Candidates) {
  if (!a5Candidates.length || !a8Candidates.length) return 'missing'
  if (
    [...a5Candidates, ...a8Candidates]
      .some((file) => file.validationStatus !== 'valid_pdf')
  ) return 'invalid_pdf'
  if (a5Candidates.length > 1 || a8Candidates.length > 1) return 'duplicate_candidates'
  return 'ready'
}

function buildPairAudit(rosterRows, files) {
  const assignedPaths = new Set()
  const pairs = rosterRows.map((rosterRow) => {
    const a5Candidates = candidatesFor(rosterRow, 'A5', files)
    const a8Candidates = candidatesFor(rosterRow, 'A8', files)
    for (const file of [...a5Candidates, ...a8Candidates]) {
      assignedPaths.add(file.relativePath)
    }
    return {
      ...rosterRow,
      status: statusFor(a5Candidates, a8Candidates),
      a5Candidates: a5Candidates.map((file) => file.relativePath),
      a8Candidates: a8Candidates.map((file) => file.relativePath),
      a5PageCounts: a5Candidates.map((file) => file.pageCount),
      a8PageCounts: a8Candidates.map((file) => file.pageCount),
    }
  })

  const unmatchedFiles = files
    .filter((file) => !assignedPaths.has(file.relativePath))
    .map((file) => file.relativePath)

  return { pairs, unmatchedFiles }
}

function countBy(items, keyFn) {
  const counts = {}
  for (const item of items) {
    const key = keyFn(item)
    counts[key] = (counts[key] || 0) + 1
  }
  return Object.fromEntries(Object.entries(counts).sort())
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const rosterPath = path.resolve(cwd, args.roster)
  const datasetRoot = path.resolve(cwd, args.dataset)
  const outputDirectory = path.resolve(cwd, args.output)

  const rosterRows = validRosterRows(
    rowsToObjects(parseCsv(await fs.readFile(rosterPath, 'utf8'))),
  )
  const allFiles = await walkFiles(datasetRoot)
  const pdfPaths = allFiles.filter((filePath) => /\.pdf$/i.test(filePath)).sort()
  const identities = pdfPaths.map((filePath) => parseFileIdentity(filePath, datasetRoot))

  console.log(`Validating ${identities.length} PDFs from ${rosterRows.length} roster teams.`)
  const manifest = await runWithConcurrency(
    identities,
    args.concurrency,
    async (identity, index) => {
      const result = await validatePdf(identity)
      console.log(`[${index + 1}/${identities.length}] ${result.validationStatus}: ${identity.filename}`)
      return result
    },
  )

  const { pairs, unmatchedFiles } = buildPairAudit(rosterRows, manifest)
  const summary = {
    generatedAt: new Date().toISOString(),
    rosterPath: path.relative(cwd, rosterPath),
    datasetRoot: path.relative(cwd, datasetRoot),
    rosterTeams: rosterRows.length,
    extractedFiles: allFiles.length,
    pdfFiles: manifest.length,
    supportingFiles: allFiles.length - manifest.length,
    validationCounts: countBy(manifest, (file) => file.validationStatus),
    pdfCountsByCohortWave: countBy(
      manifest,
      (file) => `cohort_${file.cohort}_${file.wave || 'unknown'}`,
    ),
    pairStatusCounts: countBy(pairs, (pair) => pair.status),
    unmatchedFileCount: unmatchedFiles.length,
  }

  await fs.mkdir(outputDirectory, { recursive: true })
  await fs.writeFile(
    path.join(outputDirectory, 'summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8',
  )
  await fs.writeFile(
    path.join(outputDirectory, 'pdf-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )
  await fs.writeFile(
    path.join(outputDirectory, 'pair-audit.json'),
    `${JSON.stringify({ pairs, unmatchedFiles }, null, 2)}\n`,
    'utf8',
  )

  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
