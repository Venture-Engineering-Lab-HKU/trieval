import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_AUDIT = 'analysis/drive-pair-audit/pair_audit.csv'
const DEFAULT_OUTPUT = '../pitch_deck_comparison_output/final_pair_plan.csv'

function parseArgs(argv) {
  const args = { audit: DEFAULT_AUDIT, output: DEFAULT_OUTPUT }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--audit') {
      args.audit = next
      index += 1
    } else if (arg === '--out') {
      args.output = next
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage:
  node scripts/build-final-pair-plan.mjs [options]

Options:
      --audit <csv>  Pair audit CSV. Default: ${DEFAULT_AUDIT}
      --out <csv>    Output pair plan CSV. Default: ${DEFAULT_OUTPUT}
`)
      process.exit(0)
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
  const text = Array.isArray(value) ? value.join('; ') : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function noteFor(row) {
  if (row.readiness === 'ready_high_confidence') return 'Ready for final Gemini A5-vs-A8 comparison.'
  if (row.readiness === 'invalid_pdf') return 'Matched deck exists but the downloaded PDF is invalid/unopenable; exclude from final Gemini run unless a replacement PDF is provided.'
  if (row.readiness === 'needs_manual_match_review') return 'A5/A8 candidates exist, but at least one match is not high-confidence; confirm before final Gemini run.'
  return 'A5 or A8 pair is unavailable/unmatched in the Drive source; leave as unavailable rather than duplicating a deck.'
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const auditPath = path.resolve(cwd, args.audit)
  const outputPath = path.resolve(cwd, args.output)
  const auditRows = rowsToObjects(parseCsv(await fs.readFile(auditPath, 'utf8')))
  const outputRows = auditRows.map((row) => ({
    cohort: row.cohort,
    team_id: row.team_id,
    team_name: row.team_name,
    pair_status: row.readiness,
    run_final_analysis: row.readiness === 'ready_high_confidence' ? 1 : 0,
    a5_file_title: row.a5_file_title,
    a8_file_title: row.a8_file_title,
    a5_local_path: row.a5_local_path,
    a8_local_path: row.a8_local_path,
    a5_page_count: row.a5_page_count,
    a8_page_count: row.a8_page_count,
    a5_match_confidence: row.a5_match_confidence,
    a8_match_confidence: row.a8_match_confidence,
    a5_validation_status: row.a5_validation_status,
    a8_validation_status: row.a8_validation_status,
    pair_note: noteFor(row),
    a5_candidates: row.a5_candidates,
    a8_candidates: row.a8_candidates,
  }))

  const headers = Object.keys(outputRows[0] || {})
  const csv = [
    headers.join(','),
    ...outputRows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n')
  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.writeFile(outputPath, `${csv}\n`, 'utf8')
  console.log(`Wrote ${outputRows.length} rows to ${outputPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
