import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_PAIR_PLAN = 'comparison_output/pitch_deck_comparison_output/final_pair_plan.csv'
const DEFAULT_MANUAL_REVIEW = 'notes/manual_pair_match_llm_review.csv'
const DEFAULT_MANIFEST = 'working_analysis/vcdeck_analysis/drive-pdf-downloads/manifest.csv'
const DEFAULT_OUTPUT = 'notes/final_available_manual_supplement_pair_plan.csv'

const ACCEPTED_MANUAL_TEAMS = new Set([
  'Advisable',
  'Homie More',
  'Joy Ride Thailand',
  'LEET CARBON',
  'Oho Chat',
  'Pacific 5',
  'ROLLBOX TEAM',
  'Talk to PEACH',
  'The KPI Plus',
  'Yakya™ (แยะหยะ) by Smart Environment',
  'GATI Team',
  'PreceptorAI',
  'S C M Technologies Co., Ltd.',
])

const ADVISABLE_A5 = {
  a5_file_title: 'Advizable_2022katalyst-w5.pdf',
  a5_local_path: 'downloads/pitch-decks-drive-v1/cohort_3_-_week_5/advizable_2022katalyst-w5_1n5xykbpqj_ho2m3fhfvsovchlhyqimir.pdf',
  a5_page_count: '16',
  a5_match_confidence: 'manual_corrected',
  a5_validation_status: 'valid_pdf',
}

function parseArgs(argv) {
  const args = {
    pairPlan: DEFAULT_PAIR_PLAN,
    manualReview: DEFAULT_MANUAL_REVIEW,
    manifest: DEFAULT_MANIFEST,
    output: DEFAULT_OUTPUT,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--pair-plan') {
      args.pairPlan = next
      index += 1
    } else if (arg === '--manual-review') {
      args.manualReview = next
      index += 1
    } else if (arg === '--manifest') {
      args.manifest = next
      index += 1
    } else if (arg === '--out') {
      args.output = next
      index += 1
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return args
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

async function resolveLocalPdfPath(cwd, localPath) {
  const directPath = path.resolve(cwd, localPath)
  if (await pathExists(directPath)) return directPath
  if (String(localPath || '').startsWith('downloads/')) {
    const movedPath = path.resolve(cwd, 'downloads/vcdeck_downloads', String(localPath).slice('downloads/'.length))
    if (await pathExists(movedPath)) return movedPath
  }
  return directPath
}

async function writeCsv(filePath, headers, rows) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(
    filePath,
    `${[headers.join(','), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))].join('\n')}\n`,
    'utf8'
  )
}

function reviewKey(row) {
  return `${row.cohort}|${row.team_id}|${row.team_name}`
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const pairPlanPath = path.resolve(cwd, args.pairPlan)
  const manualReviewPath = path.resolve(cwd, args.manualReview)
  const manifestPath = path.resolve(cwd, args.manifest)
  const outputPath = path.resolve(cwd, args.output)

  const pairRowsRaw = parseCsv(await fs.readFile(pairPlanPath, 'utf8'))
  const headers = pairRowsRaw[0]
  const pairRows = rowsToObjects(pairRowsRaw)
  const manualRows = rowsToObjects(parseCsv(await fs.readFile(manualReviewPath, 'utf8')))
  const manifestRows = rowsToObjects(parseCsv(await fs.readFile(manifestPath, 'utf8')))
  const manualByKey = new Map(manualRows.map((row) => [reviewKey(row), row]))

  const selectedRows = []
  for (const row of pairRows) {
    if (!ACCEPTED_MANUAL_TEAMS.has(row.team_name)) continue
    const manual = manualByKey.get(reviewKey(row))
    const corrected = { ...row }

    corrected.run_final_analysis = '1'
    corrected.pair_status = 'manual_available_accepted'
    corrected.pair_note = [
      'Included in final supplement after manual/LLM match review.',
      row.team_name === 'Advisable' ? 'Corrected A5 from PetPaw to Advizable.' : '',
      row.team_name === 'The KPI Plus' ? 'Included because filenames and valid PDFs match despite malformed LLM review output.' : '',
      manual?.recommended_action ? `Manual review action: ${manual.recommended_action}.` : '',
    ].filter(Boolean).join(' ')

    if (row.team_name === 'Advisable') Object.assign(corrected, ADVISABLE_A5)

    const a5Resolved = await resolveLocalPdfPath(cwd, corrected.a5_local_path)
    const a8Resolved = await resolveLocalPdfPath(cwd, corrected.a8_local_path)
    if (!await pathExists(a5Resolved)) throw new Error(`Missing A5 PDF for ${corrected.team_name}: ${corrected.a5_local_path}`)
    if (!await pathExists(a8Resolved)) throw new Error(`Missing A8 PDF for ${corrected.team_name}: ${corrected.a8_local_path}`)

    if (!corrected.a5_page_count || !corrected.a8_page_count) {
      const a5Manifest = manifestRows.find((item) => item.local_path === corrected.a5_local_path)
      const a8Manifest = manifestRows.find((item) => item.local_path === corrected.a8_local_path)
      corrected.a5_page_count = corrected.a5_page_count || a5Manifest?.page_count || ''
      corrected.a8_page_count = corrected.a8_page_count || a8Manifest?.page_count || ''
    }

    selectedRows.push(corrected)
  }

  selectedRows.sort((a, b) => Number(a.cohort) - Number(b.cohort) || Number(a.team_id) - Number(b.team_id) || a.team_name.localeCompare(b.team_name))
  if (selectedRows.length !== ACCEPTED_MANUAL_TEAMS.size) {
    const found = new Set(selectedRows.map((row) => row.team_name))
    const missing = [...ACCEPTED_MANUAL_TEAMS].filter((team) => !found.has(team))
    throw new Error(`Expected ${ACCEPTED_MANUAL_TEAMS.size} rows, found ${selectedRows.length}. Missing: ${missing.join(', ')}`)
  }

  await writeCsv(outputPath, headers, selectedRows)
  console.log(`Wrote ${selectedRows.length} corrected supplement rows to ${path.relative(cwd, outputPath)}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
