import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { PDFParse } from 'pdf-parse'

const DEFAULT_INPUT_DIR = 'downloads/pitch-decks'
const DEFAULT_OUTPUT_DIR = 'analysis/pdf-visuals'
const DEFAULT_CONCURRENCY = 3
const DEFAULT_IMAGE_THRESHOLD = 80

process.on('unhandledRejection', () => {})

function parseArgs(argv) {
  const args = {
    inputDir: DEFAULT_INPUT_DIR,
    outputDir: DEFAULT_OUTPUT_DIR,
    concurrency: DEFAULT_CONCURRENCY,
    imageThreshold: DEFAULT_IMAGE_THRESHOLD,
    limit: null,
    force: false,
    deep: false,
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
    } else if (arg === '--image-threshold') {
      args.imageThreshold = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--force') {
      args.force = true
    } else if (arg === '--deep') {
      args.deep = true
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

  if (!Number.isInteger(args.imageThreshold) || args.imageThreshold < 0) {
    throw new Error('--image-threshold must be a non-negative integer')
  }

  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) {
    throw new Error('--limit must be a positive integer')
  }

  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/extract-pdf-visuals.mjs [options]

Options:
  -i, --input <dir>            Directory containing PDFs. Default: ${DEFAULT_INPUT_DIR}
  -o, --out <dir>              Output directory. Default: ${DEFAULT_OUTPUT_DIR}
  -c, --concurrency <n>        Number of PDFs to parse in parallel. Default: ${DEFAULT_CONCURRENCY}
      --image-threshold <px>   Ignore embedded images at/below this size. Default: ${DEFAULT_IMAGE_THRESHOLD}
      --limit <n>              Only parse the first n PDFs.
      --force                  Recompute rows even when cached output exists.
      --deep                   Use pdf.js image/table extraction where possible. Slower and less stable.
      --verbose                Show parser warnings.
  -h, --help                   Show this help.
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

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function countOccurrences(text, regex) {
  return (text.match(regex) || []).length
}

function estimateFromPdfBytes(buffer) {
  const latin = buffer.toString('latin1')
  const image_object_count = countOccurrences(latin, /\/Subtype\s*\/Image\b/g)
  const form_xobject_count = countOccurrences(latin, /\/Subtype\s*\/Form\b/g)
  const page_object_count = Math.max(
    countOccurrences(latin, /\/Type\s*\/Page\b/g),
    countOccurrences(latin, /\/Page\b/g) - countOccurrences(latin, /\/Pages\b/g)
  )

  return {
    image_object_count,
    form_xobject_count,
    page_object_count: page_object_count > 0 ? page_object_count : null,
  }
}

function summarizeImagePages(pages) {
  const pageDetails = []
  let embedded_image_count = 0
  let large_image_count = 0
  let visual_pages = 0
  let max_images_on_page = 0

  for (const page of pages || []) {
    const images = page.images || []
    const largeImages = images.filter((image) => {
      const width = Number(image.width || 0)
      const height = Number(image.height || 0)
      return width >= 300 || height >= 300
    })

    embedded_image_count += images.length
    large_image_count += largeImages.length
    if (images.length > 0) visual_pages += 1
    max_images_on_page = Math.max(max_images_on_page, images.length)

    pageDetails.push({
      page_number: page.pageNumber,
      image_count: images.length,
      large_image_count: largeImages.length,
      max_width: images.reduce((max, image) => Math.max(max, Number(image.width || 0)), 0),
      max_height: images.reduce((max, image) => Math.max(max, Number(image.height || 0)), 0),
    })
  }

  return {
    embedded_image_count,
    large_image_count,
    visual_pages,
    max_images_on_page,
    page_details: pageDetails,
  }
}

function summarizeTables(tableResult) {
  const pages = tableResult?.pages || []
  let table_count = 0
  let table_pages = 0

  for (const page of pages) {
    const tables = page.tables || []
    table_count += tables.length
    if (tables.length > 0) table_pages += 1
  }

  return { table_count, table_pages }
}

async function parsePdfVisuals(pdfPath, options) {
  const startedAt = performance.now()
  const relativePdfPath = path.relative(options.cwd, pdfPath)
  const cachePath = path.join(options.rowsDir, `${path.basename(pdfPath, path.extname(pdfPath))}.json`)

  if (!options.force && await pathExists(cachePath)) {
    const cached = JSON.parse(await fs.readFile(cachePath, 'utf8'))
    return { ...cached, status: cached.status === 'ok' ? 'ok_cached' : cached.status }
  }

  const buffer = await fs.readFile(pdfPath)
  const byteEstimate = estimateFromPdfBytes(buffer)
  const estimatedVisualPages = byteEstimate.page_object_count
    ? Math.min(byteEstimate.page_object_count, Math.ceil(byteEstimate.image_object_count / 2))
    : null
  const base = {
    source_path: relativePdfPath,
    status: 'failed',
    parser: 'pdf-parse',
    page_count: byteEstimate.page_object_count,
    embedded_image_count: 0,
    large_image_count: 0,
    visual_pages: 0,
    max_images_on_page: 0,
    table_count: 0,
    table_pages: 0,
    image_object_count: byteEstimate.image_object_count,
    form_xobject_count: byteEstimate.form_xobject_count,
    extraction_ms: 0,
    error: '',
  }

  if (!options.deep) {
    const row = {
      ...base,
      status: 'fast_bytes',
      parser: 'byte-scan',
      embedded_image_count: byteEstimate.image_object_count,
      large_image_count: null,
      visual_pages: estimatedVisualPages,
      max_images_on_page: null,
      table_count: null,
      table_pages: null,
      extraction_ms: Math.round(performance.now() - startedAt),
      error: '',
    }
    await fs.writeFile(cachePath, `${JSON.stringify(row)}\n`, 'utf8')
    return row
  }

  const parser = new PDFParse({ data: buffer })
  try {
    let info = null
    try {
      info = await parser.getInfo({ parsePageInfo: true })
      if (typeof info?.total === 'number') {
        base.page_count = info.total
      }
    } catch {
      // Keep byte-estimated page count when info parsing fails.
    }

    const imageResult = await parser.getImage({
      imageThreshold: options.imageThreshold,
      imageDataUrl: false,
      imageBuffer: false,
    })
    const imageSummary = summarizeImagePages(imageResult.pages)

    let tableSummary = { table_count: 0, table_pages: 0 }
    try {
      const tableResult = await parser.getTable()
      tableSummary = summarizeTables(tableResult)
    } catch {
      // Table extraction is best-effort; images are the main visual signal.
    }

    const row = {
      ...base,
      status: 'ok',
      page_count: base.page_count,
      embedded_image_count: imageSummary.embedded_image_count,
      large_image_count: imageSummary.large_image_count,
      visual_pages: imageSummary.visual_pages,
      max_images_on_page: imageSummary.max_images_on_page,
      table_count: tableSummary.table_count,
      table_pages: tableSummary.table_pages,
      extraction_ms: Math.round(performance.now() - startedAt),
      page_details: imageSummary.page_details,
    }

    await fs.writeFile(cachePath, `${JSON.stringify(row)}\n`, 'utf8')
    return row
  } catch (error) {
    const row = {
      ...base,
      status: byteEstimate.image_object_count > 0 ? 'fallback_bytes' : 'failed',
      embedded_image_count: byteEstimate.image_object_count,
      large_image_count: null,
      visual_pages: estimatedVisualPages,
      max_images_on_page: null,
      table_count: null,
      table_pages: null,
      extraction_ms: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
    }
    await fs.writeFile(cachePath, `${JSON.stringify(row)}\n`, 'utf8')
    return row
  } finally {
    await parser.destroy().catch(() => {})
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
  const rowsDir = path.join(outputDir, 'rows')
  await fs.mkdir(rowsDir, { recursive: true })

  let pdfFiles = await findPdfFiles(inputDir)
  if (args.limit !== null) {
    pdfFiles = pdfFiles.slice(0, args.limit)
  }

  console.log(`Found ${pdfFiles.length} PDF file(s).`)
  console.log(`Writing visual metrics to ${path.relative(cwd, outputDir)}`)

  const results = await runWithConcurrency(
    pdfFiles,
    args.concurrency,
    async (pdfPath, index) => {
      const row = await parsePdfVisuals(pdfPath, {
        cwd,
        rowsDir,
        imageThreshold: args.imageThreshold,
        force: args.force,
      })
      console.log(`[${index + 1}/${pdfFiles.length}] ${row.status}: ${row.source_path}`)
      return row
    }
  )

  const csvHeaders = [
    'source_path',
    'status',
    'page_count',
    'embedded_image_count',
    'large_image_count',
    'visual_pages',
    'max_images_on_page',
    'table_count',
    'table_pages',
    'image_object_count',
    'form_xobject_count',
    'extraction_ms',
    'error',
  ]

  await fs.writeFile(
    path.join(outputDir, 'manifest.jsonl'),
    `${results.map((row) => JSON.stringify(row)).join('\n')}\n`,
    'utf8'
  )

  await fs.writeFile(
    path.join(outputDir, 'manifest.csv'),
    `${[
      csvHeaders.join(','),
      ...results.map((row) => csvHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const summary = results.reduce(
    (acc, row) => {
      acc.total += 1
      acc.status_counts[row.status] = (acc.status_counts[row.status] || 0) + 1
      acc.total_embedded_images += Number(row.embedded_image_count || 0)
      acc.total_tables += Number(row.table_count || 0)
      return acc
    },
    { total: 0, total_embedded_images: 0, total_tables: 0, status_counts: {} }
  )

  await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log('\nVisual extraction complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
