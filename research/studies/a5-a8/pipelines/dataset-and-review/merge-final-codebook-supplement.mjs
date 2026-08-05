import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_BASE = 'working_analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications/pitch_deck_35_variable_coding_dataset.csv'
const DEFAULT_SUPPLEMENT = 'working_analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications-manual-supplement/pitch_deck_35_variable_coding_dataset.csv'

function parseArgs(argv) {
  const args = {
    base: DEFAULT_BASE,
    supplement: DEFAULT_SUPPLEMENT,
    replaceExisting: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--base') {
      args.base = next
      index += 1
    } else if (arg === '--supplement') {
      args.supplement = next
      index += 1
    } else if (arg === '--replace-existing') {
      args.replaceExisting = true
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

async function writeCsv(filePath, headers, rows) {
  await fs.writeFile(
    filePath,
    `${[headers.join(','), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))].join('\n')}\n`,
    'utf8'
  )
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const basePath = path.resolve(cwd, args.base)
  const supplementPath = path.resolve(cwd, args.supplement)
  const baseRowsRaw = parseCsv(await fs.readFile(basePath, 'utf8'))
  const supplementRowsRaw = parseCsv(await fs.readFile(supplementPath, 'utf8'))
  const headers = baseRowsRaw[0]
  const supplementHeaders = supplementRowsRaw[0]
  if (headers.join('\0') !== supplementHeaders.join('\0')) {
    throw new Error('Base and supplement CSV headers do not match. Refusing merge.')
  }

  const baseRows = rowsToObjects(baseRowsRaw)
  const supplementRows = rowsToObjects(supplementRowsRaw)
  const byKey = new Map(baseRows.map((row) => [key(row), row]))
  let added = 0
  let replaced = 0
  let skipped = 0

  for (const row of supplementRows) {
    const rowKey = key(row)
    if (!rowKey || row.analysis_status !== 'ok') {
      skipped += 1
      continue
    }
    if (byKey.has(rowKey)) {
      if (!args.replaceExisting) {
        skipped += 1
        continue
      }
      replaced += 1
    } else {
      added += 1
    }
    byKey.set(rowKey, row)
  }

  const mergedRows = [...byKey.values()].sort((a, b) => Number(a.cohort) - Number(b.cohort) || Number(a.team_id) - Number(b.team_id) || a.team_name.localeCompare(b.team_name))
  const backupPath = `${basePath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
  await fs.copyFile(basePath, backupPath)
  await writeCsv(basePath, headers, mergedRows)
  console.log(JSON.stringify({
    base: path.relative(cwd, basePath),
    supplement: path.relative(cwd, supplementPath),
    backup: path.relative(cwd, backupPath),
    original_rows: baseRows.length,
    supplement_rows: supplementRows.length,
    added,
    replaced,
    skipped,
    final_rows: mergedRows.length,
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
