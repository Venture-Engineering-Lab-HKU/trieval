import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_PAIR_PLAN = 'comparison_output/pitch_deck_comparison_output/final_pair_plan.csv'
const DEFAULT_FINAL = 'working_analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications/pitch_deck_35_variable_coding_dataset.csv'
const DEFAULT_MANUAL_REVIEW = 'notes/manual_pair_match_llm_review.csv'
const DEFAULT_OUTPUT = 'notes/final_report_missing_after_manual_supplement.csv'

function parseArgs(argv) {
  const args = {
    pairPlan: DEFAULT_PAIR_PLAN,
    finalCsv: DEFAULT_FINAL,
    manualReview: DEFAULT_MANUAL_REVIEW,
    output: DEFAULT_OUTPUT,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--pair-plan') {
      args.pairPlan = next
      index += 1
    } else if (arg === '--final') {
      args.finalCsv = next
      index += 1
    } else if (arg === '--manual-review') {
      args.manualReview = next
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

function key(row) {
  return `${row.cohort}|${row.team_id}|${row.team_name}`
}

function reasonForMissing(row, manual) {
  if (row.team_name === 'DC Globe') {
    return 'Excluded after review: current A5 candidate is Q-Chang while A8 is DC Globe; no correct DC Globe A5 was identified.'
  }
  if (row.team_name === 'EVO (M.A.A.S TEC)') {
    return 'Excluded after review: current A8 candidate is Ecolotech; an EVO-looking week-8 file exists but is titled A1, not A8, so it was not used as the final A8 report.'
  }
  if (row.pair_status === 'missing_or_unmatched') {
    if (!row.a5_local_path && !row.a8_local_path) return 'Excluded: both A5 and A8 are missing/unmatched in the Drive source.'
    if (!row.a5_local_path) return 'Excluded: A5 is missing/unmatched in the Drive source.'
    if (!row.a8_local_path) return 'Excluded: A8 is missing/unmatched in the Drive source.'
    return 'Excluded: pair is marked missing/unmatched in the final pair plan.'
  }
  if (manual?.recommended_action === 'reject_pair') {
    return `Excluded after LLM review: ${manual.a5_observed_company || 'A5'} does not match ${manual.a8_observed_company || 'A8'}.`
  }
  return 'Excluded: not present in final report after supplement merge.'
}

async function writeCsv(filePath, headers, rows) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(
    filePath,
    `${[headers.join(','), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))].join('\n')}\n`,
    'utf8'
  )
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const pairRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.pairPlan), 'utf8')))
  const finalRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.finalCsv), 'utf8')))
  const manualRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.manualReview), 'utf8')))
  const finalKeys = new Set(finalRows.map(key))
  const manualByKey = new Map(manualRows.map((row) => [key(row), row]))
  const missing = pairRows
    .filter((row) => !finalKeys.has(key(row)))
    .map((row) => {
      const manual = manualByKey.get(key(row)) || {}
      return {
        cohort: row.cohort,
        team_id: row.team_id,
        team_name: row.team_name,
        pair_status: row.pair_status,
        a5_file_title: row.a5_file_title,
        a8_file_title: row.a8_file_title,
        a5_local_path: row.a5_local_path,
        a8_local_path: row.a8_local_path,
        a5_validation_status: row.a5_validation_status,
        a8_validation_status: row.a8_validation_status,
        manual_review_status: manual.status || '',
        manual_review_action: manual.recommended_action || '',
        reason_not_used: reasonForMissing(row, manual),
      }
    })
    .sort((a, b) => Number(a.cohort) - Number(b.cohort) || Number(a.team_id) - Number(b.team_id) || a.team_name.localeCompare(b.team_name))

  const byStatus = {}
  const byReason = {}
  for (const row of missing) {
    byStatus[row.pair_status] = (byStatus[row.pair_status] || 0) + 1
    byReason[row.reason_not_used] = (byReason[row.reason_not_used] || 0) + 1
  }

  const headers = [
    'cohort',
    'team_id',
    'team_name',
    'pair_status',
    'a5_file_title',
    'a8_file_title',
    'a5_local_path',
    'a8_local_path',
    'a5_validation_status',
    'a8_validation_status',
    'manual_review_status',
    'manual_review_action',
    'reason_not_used',
  ]
  await writeCsv(path.resolve(cwd, args.output), headers, missing)
  console.log(JSON.stringify({
    final_rows: finalRows.length,
    total_pair_plan_rows: pairRows.length,
    missing_rows: missing.length,
    missing_by_pair_status: byStatus,
    missing_by_reason: byReason,
    output: args.output,
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
