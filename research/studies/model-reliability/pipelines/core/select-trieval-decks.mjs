#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const MONOREPO_ROOT = path.resolve(import.meta.dirname, '../../../../..')
const DEFAULT_WORKSPACE = process.env.TRIEVAL_A5_A8_WORKSPACE
  ? path.resolve(process.env.TRIEVAL_A5_A8_WORKSPACE)
  : path.join(MONOREPO_ROOT, 'data', 'raw', 'a5-a8')
const DEFAULT_DATASET = path.join(
  DEFAULT_WORKSPACE,
  'working_analysis',
  'vcdeck_analysis',
  'final-pitch-deck-report-gemini-2.5-flash',
  'deck_report.csv'
)
const DEFAULT_OUTPUT = path.join(MONOREPO_ROOT, 'data', 'interim', 'model-reliability', 'deck-manifest.json')

function parseArgs(argv) {
  const options = { sampleSize: 7, workspace: DEFAULT_WORKSPACE, dataset: DEFAULT_DATASET, out: DEFAULT_OUTPUT }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--sample-size' && next) {
      options.sampleSize = Math.max(1, Number(next) || 7)
      index += 1
    } else if (arg === '--workspace' && next) {
      options.workspace = path.resolve(next)
      index += 1
    } else if (arg === '--dataset' && next) {
      options.dataset = path.resolve(next)
      index += 1
    } else if (arg === '--out' && next) {
      options.out = path.resolve(next)
      index += 1
    }
  }
  return options
}

function parseCsv(text) {
  const rows = []
  let row = []
  let value = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        value += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        value += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(value)
      value = ''
    } else if (char === '\n') {
      row.push(value.replace(/\r$/, ''))
      rows.push(row)
      row = []
      value = ''
    } else {
      value += char
    }
  }
  if (value || row.length) {
    row.push(value.replace(/\r$/, ''))
    rows.push(row)
  }
  const headers = rows.shift() || []
  return rows
    .filter((values) => values.some(Boolean))
    .map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] || ''])))
}

function number(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function slug(value) {
  return String(value || 'deck')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

function profile(row) {
  const pages = Math.max(1, number(row.observed_page_count) || number(row.manifest_page_count))
  const visualObjects = [
    row.data_table_count,
    row.comparison_matrix_count,
    row.chart_graph_count,
    row.screenshot_count,
    row.photo_count,
    row.diagram_flow_count,
    row.infographic_count,
  ].reduce((sum, value) => sum + number(value), 0)
  const visualShare = number(row.visual_heavy_page_count) / pages
  const textShare = number(row.text_heavy_page_count) / pages
  return {
    page_count: pages,
    file_size_bytes: number(row.file_size_bytes),
    visual_objects: visualObjects,
    visual_objects_per_page: Number((visualObjects / pages).toFixed(3)),
    visual_heavy_page_share: Number(visualShare.toFixed(3)),
    text_heavy_page_share: Number(textShare.toFixed(3)),
    chart_count: number(row.chart_graph_count),
    screenshot_count: number(row.screenshot_count),
    table_count: number(row.data_table_count),
  }
}

function distance(candidate, target) {
  return Math.abs(candidate - target)
}

function chooseVaried(rows, sampleSize) {
  const sorted = [...rows].sort((left, right) => left.profile.visual_objects_per_page - right.profile.visual_objects_per_page)
  const availableCohortCount = new Set(sorted.map((row) => row.cohort)).size
  const targets = sampleSize === 1
    ? [0.5]
    : Array.from({ length: sampleSize }, (_, index) => index / (sampleSize - 1))
  const selected = []

  for (const target of targets) {
    const targetIndex = target * Math.max(0, sorted.length - 1)
    const selectedCohorts = new Set(selected.map((item) => item.cohort))
    const candidate = sorted
      .map((row, index) => ({ row, score: distance(index, targetIndex) }))
      .filter(({ row }) => !selected.some((item) => item.team_name === row.team_name))
      .filter(({ row }) => selectedCohorts.size >= availableCohortCount || !selectedCohorts.has(row.cohort))
      .sort((left, right) => left.score - right.score)[0]?.row
    if (candidate) selected.push(candidate)
  }

  return selected
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const csvRows = parseCsv(await fs.readFile(options.dataset, 'utf8'))
  const candidates = []

  for (const row of csvRows) {
    if (row.status !== 'ok' || row.version !== 'A8' || row.readability === 'low') continue
    const sourcePath = row.local_path?.trim()
    if (!sourcePath) continue
    const possiblePaths = [
      path.resolve(options.workspace, sourcePath),
      path.resolve(options.workspace, 'downloads', 'vcdeck_downloads', sourcePath.replace(/^downloads\//, '')),
    ]
    let absolutePath = possiblePaths[0]
    let fileStat
    for (const possiblePath of possiblePaths) {
      try {
        const possibleStat = await fs.stat(possiblePath)
        if (possibleStat.isFile()) {
          absolutePath = possiblePath
          fileStat = possibleStat
          break
        }
      } catch {
        // Try the next known workspace layout.
      }
    }
    if (!fileStat) continue
    if (!fileStat.isFile() || fileStat.size < 100_000 || fileStat.size > 80 * 1024 * 1024) continue
    const header = await fs.open(absolutePath, 'r')
    const bytes = Buffer.alloc(4)
    await header.read(bytes, 0, 4, 0)
    await header.close()
    if (bytes.toString() !== '%PDF') continue
    const rowProfile = { ...profile(row), file_size_bytes: fileStat.size }
    if (rowProfile.page_count < 8 || rowProfile.page_count > 60) continue
    candidates.push({
      team_name: row.team_name,
      cohort: row.cohort,
      version: row.version,
      file_title: row.file_title,
      source_path: path.relative(options.workspace, absolutePath),
      profile: rowProfile,
    })
  }

  if (candidates.length < options.sampleSize) {
    throw new Error(`Only ${candidates.length} valid analyzed A8 decks were available for a sample of ${options.sampleSize}`)
  }

  const selected = chooseVaried(candidates, options.sampleSize).map((deck, index, decks) => ({
    id: `${String(index + 1).padStart(2, '0')}-${slug(deck.team_name)}`,
    selection_profile: index === 0 ? 'lower visual density' : index === decks.length - 1 ? 'higher visual density' : 'mid visual density',
    ...deck,
  }))

  const manifest = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    workspace_root: options.workspace,
    source_dataset: options.dataset,
    selection_method: 'A8 decks with successful prior analysis, acceptable readability, valid PDF headers, different cohorts, and evenly spaced visual-object density.',
    candidate_count: candidates.length,
    decks: selected,
  }

  await fs.mkdir(path.dirname(options.out), { recursive: true })
  await fs.writeFile(options.out, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`Selected ${selected.length} decks from ${candidates.length} candidates`)
  for (const deck of selected) {
    console.log(`${deck.id}: cohort ${deck.cohort}, ${deck.selection_profile}, ${deck.profile.page_count} pages, ${deck.profile.visual_objects_per_page} visual objects/page`)
  }
  console.log(`Saved ${options.out}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
