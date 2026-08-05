import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import pdfParseModule from 'pdf-parse-fork'

const pdfParse = pdfParseModule.default ?? pdfParseModule

const DEFAULT_INPUT_DIR = 'downloads/pitch-decks'
const DEFAULT_OUTPUT_DIR = 'analysis/pdf-text'
const DEFAULT_CONCURRENCY = 4
const DEFAULT_MIN_CHARS = 80
const parserWarnings = []

process.on('unhandledRejection', (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason)
  parserWarnings.push(message)
})

function parseArgs(argv) {
  const args = {
    inputDir: DEFAULT_INPUT_DIR,
    outputDir: DEFAULT_OUTPUT_DIR,
    concurrency: DEFAULT_CONCURRENCY,
    minChars: DEFAULT_MIN_CHARS,
    limit: null,
    force: false,
    verbose: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]

    if (arg === '--input' || arg === '-i') {
      args.inputDir = next
      index += 1
    } else if (arg === '--out' || arg === '-o') {
      args.outputDir = next
      index += 1
    } else if (arg === '--concurrency' || arg === '-c') {
      args.concurrency = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--min-chars') {
      args.minChars = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--force') {
      args.force = true
    } else if (arg === '--verbose') {
      args.verbose = true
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

  if (!Number.isInteger(args.minChars) || args.minChars < 0) {
    throw new Error('--min-chars must be a non-negative integer')
  }

  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new Error('--limit must be a positive integer')
  }

  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/extract-pdf-text.mjs [options]

Options:
  -i, --input <dir>        Directory containing PDFs. Default: ${DEFAULT_INPUT_DIR}
  -o, --out <dir>          Output directory. Default: ${DEFAULT_OUTPUT_DIR}
  -c, --concurrency <n>    Number of PDFs to parse in parallel. Default: ${DEFAULT_CONCURRENCY}
      --min-chars <n>      Mark PDFs below this text length as low_text. Default: ${DEFAULT_MIN_CHARS}
      --limit <n>          Only parse the first n PDFs, useful for a smoke test.
      --force              Re-parse even when a text output already exists.
      --verbose            Show parser warnings.
  -h, --help               Show this help.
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

async function findPdfFiles(rootDir) {
  const files = []

  async function walk(currentDir) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      const entryPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        await walk(entryPath)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        files.push(entryPath)
      }
    }
  }

  await walk(rootDir)
  files.sort((left, right) => left.localeCompare(right))
  return files
}

function countWords(text) {
  const matches = text.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g)
  return matches ? matches.length : 0
}

function normalizeText(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function safeTextFileName(pdfPath) {
  return `${path.basename(pdfPath, path.extname(pdfPath))}.txt`
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

async function parsePdf(pdfPath, options) {
  const startedAt = performance.now()
  const textFileName = safeTextFileName(pdfPath)
  const textPath = path.join(options.textDir, textFileName)
  const relativePdfPath = path.relative(options.cwd, pdfPath)
  const relativeTextPath = path.relative(options.cwd, textPath)

  if (!options.force && await pathExists(textPath)) {
    const existingText = await fs.readFile(textPath, 'utf8')
    return {
      source_path: relativePdfPath,
      text_path: relativeTextPath,
      status: existingText.length >= options.minChars ? 'ok_cached' : 'low_text_cached',
      page_count: null,
      char_count: existingText.length,
      word_count: countWords(existingText),
      extraction_ms: 0,
      error: '',
    }
  }

  try {
    const buffer = await fs.readFile(pdfPath)
    const parsed = await pdfParse(buffer)
    const text = normalizeText((parsed?.text || '').toString())
    await fs.writeFile(textPath, text ? `${text}\n` : '', 'utf8')

    return {
      source_path: relativePdfPath,
      text_path: relativeTextPath,
      status: text.length >= options.minChars ? 'ok' : 'low_text',
      page_count: typeof parsed?.numpages === 'number' ? parsed.numpages : null,
      char_count: text.length,
      word_count: countWords(text),
      extraction_ms: Math.round(performance.now() - startedAt),
      error: '',
    }
  } catch (error) {
    return {
      source_path: relativePdfPath,
      text_path: relativeTextPath,
      status: 'failed',
      page_count: null,
      char_count: 0,
      word_count: 0,
      extraction_ms: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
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

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker()
  )
  await Promise.all(workers)
  return results
}

async function main() {
  const cwd = process.cwd()
  const args = parseArgs(process.argv.slice(2))
  if (!args.verbose) {
    console.warn = () => {}
    const originalStdoutWrite = process.stdout.write.bind(process.stdout)
    process.stdout.write = (chunk, encoding, callback) => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      if (text.startsWith('Warning:')) {
        if (typeof callback === 'function') callback()
        return true
      }
      return originalStdoutWrite(chunk, encoding, callback)
    }

    const originalStderrWrite = process.stderr.write.bind(process.stderr)
    process.stderr.write = (chunk, encoding, callback) => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      if (text.startsWith('Warning:')) {
        if (typeof callback === 'function') callback()
        return true
      }
      return originalStderrWrite(chunk, encoding, callback)
    }
  }

  const inputDir = path.resolve(cwd, args.inputDir)
  const outputDir = path.resolve(cwd, args.outputDir)
  const textDir = path.join(outputDir, 'texts')

  await fs.mkdir(textDir, { recursive: true })

  let pdfFiles = await findPdfFiles(inputDir)
  if (args.limit !== null) {
    pdfFiles = pdfFiles.slice(0, args.limit)
  }

  console.log(`Found ${pdfFiles.length} PDF file(s).`)
  console.log(`Writing extracted text to ${path.relative(cwd, textDir)}`)

  const results = await runWithConcurrency(
    pdfFiles,
    args.concurrency,
    async (pdfPath, index) => {
      const result = await parsePdf(pdfPath, {
        cwd,
        textDir,
        minChars: args.minChars,
        force: args.force,
      })
      const progress = `${index + 1}/${pdfFiles.length}`
      console.log(`[${progress}] ${result.status}: ${result.source_path}`)
      return result
    }
  )

  const manifestJsonl = results.map((row) => JSON.stringify(row)).join('\n')
  await fs.writeFile(path.join(outputDir, 'manifest.jsonl'), `${manifestJsonl}\n`, 'utf8')

  const csvHeaders = [
    'source_path',
    'text_path',
    'status',
    'page_count',
    'char_count',
    'word_count',
    'extraction_ms',
    'error',
  ]
  const csvRows = [
    csvHeaders.join(','),
    ...results.map((row) => csvHeaders.map((header) => csvEscape(row[header])).join(',')),
  ]
  await fs.writeFile(path.join(outputDir, 'manifest.csv'), `${csvRows.join('\n')}\n`, 'utf8')

  const summary = results.reduce(
    (acc, row) => {
      acc.total += 1
      acc.status_counts[row.status] = (acc.status_counts[row.status] || 0) + 1
      acc.total_words += row.word_count
      acc.total_chars += row.char_count
      return acc
    },
    { total: 0, total_words: 0, total_chars: 0, status_counts: {} }
  )
  if (parserWarnings.length > 0) {
    const uniqueWarnings = [...new Set(parserWarnings)].slice(0, 50)
    await fs.writeFile(
      path.join(outputDir, 'parser-warnings.txt'),
      `${uniqueWarnings.join('\n')}\n`,
      'utf8'
    )
    summary.parser_warning_count = parserWarnings.length
  }

  await fs.writeFile(
    path.join(outputDir, 'summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8'
  )

  console.log('\nExtraction complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
