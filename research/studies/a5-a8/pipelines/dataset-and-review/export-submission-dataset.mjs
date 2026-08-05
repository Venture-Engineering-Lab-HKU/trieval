import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const INTERNAL_DATASET = 'vcdeck/analysis/pitch-comparison/comparison_dataset.csv'
const ROSTER_CSV = "vcdeck/_Pitch Decks' URL - Sheet1.csv"
const TEXT_MANIFEST = 'vcdeck/analysis/pdf-text/manifest.jsonl'
const OUTPUT_DATASET = 'pitch_deck_comparison_output/comparison_dataset.csv'
const MAX_TEXT_CELL_LENGTH = 30000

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
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') {
      field += char
    }
  }

  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }

  return rows
}

function rowsToObjects(rows) {
  const headers = rows[0]
  return rows
    .slice(1)
    .filter((row) => row.length && row.some(Boolean))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] || ''])))
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function cleanDeckReference(filePath, teamName, version) {
  if (!filePath) return `${teamName} ${version} deck`
  let base = path.basename(filePath, '.pdf')
  base = base.replace(/_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, '')
  base = base.replace(/_before$/i, '')
  base = base.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  return base || `${teamName} ${version} deck`
}

function comparisonQuality(row) {
  const highSourceMatch = row.a5_match_confidence === 'high' && row.a8_match_confidence === 'high'
  const textLimited = [row.a5_text_status, row.a8_text_status].some((status) =>
    ['failed', 'low_text', 'low_text_cached'].includes(status)
  )

  if (highSourceMatch && !textLimited) return 'High source match; readable text'
  if (highSourceMatch && textLimited) return 'High source match; limited text extraction'
  return 'Needs source confirmation'
}

function dataNote(row) {
  const notes = []

  if (row.a5_match_confidence !== 'high' || row.a8_match_confidence !== 'high') {
    notes.push('Deck source match should be confirmed against the Drive folder.')
  }

  if ([row.a5_text_status, row.a8_text_status].some((status) => status === 'failed')) {
    notes.push('Some text could not be extracted because the PDF text layer was unreadable or image-based.')
  }

  if ([row.a5_text_status, row.a8_text_status].some((status) =>
    ['low_text', 'low_text_cached'].includes(status)
  )) {
    notes.push('Very little selectable text was available.')
  }

  notes.push('Visual counts are embedded-image proxies, not manual classifications of infographic versus pure image.')
  return notes.join(' ')
}

function loadTextCell(textPath) {
  if (!textPath) return ''

  try {
    const absolutePath = path.join(ROOT, 'vcdeck', textPath.replace(/^vcdeck\//, ''))
    let text = fs.readFileSync(absolutePath, 'utf8')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text) return ''

    if (text.length > MAX_TEXT_CELL_LENGTH) {
      text = `${text.slice(0, MAX_TEXT_CELL_LENGTH)} [text truncated for spreadsheet cell length]`
    }

    return `[all extracted pages] ${text}`
  } catch {
    return ''
  }
}

function readJsonl(filePath) {
  return fs.readFileSync(filePath, 'utf8')
    .trim()
    .split(/\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

const internalRows = rowsToObjects(parseCsv(fs.readFileSync(INTERNAL_DATASET, 'utf8')))
const rosterRows = rowsToObjects(parseCsv(fs.readFileSync(ROSTER_CSV, 'utf8')))
const textRows = readJsonl(TEXT_MANIFEST)

const rosterByKey = new Map(
  rosterRows.map((row) => [`${row.Cohort}::${row.ID}::${row.Team}`, row])
)
const textPathBySource = new Map(textRows.map((row) => [row.source_path, row.text_path]))

const outputRows = internalRows.map((row) => {
  const rosterRow = rosterByKey.get(`${row.cohort}::${row.id}::${row.team}`) || {}

  return {
    cohort: row.cohort,
    team_id: row.id,
    team_name: row.team,
    a5_source_folder: rosterRow.A5 || '',
    a8_source_folder: rosterRow.A8 || '',
    a5_deck_reference: cleanDeckReference(row.a5_pdf, row.team, 'A5'),
    a8_deck_reference: cleanDeckReference(row.a8_pdf, row.team, 'A8'),
    comparison_quality: comparisonQuality(row),
    data_note: dataNote(row),
    a5_page_count: row.a5_page_count,
    a8_page_count: row.a8_page_count,
    page_count_delta: row.page_count_delta,
    a5_word_count: row.a5_word_count,
    a8_word_count: row.a8_word_count,
    word_count_delta: row.word_count_delta,
    a5_visual_count_proxy: row.a5_visual_count_proxy,
    a8_visual_count_proxy: row.a8_visual_count_proxy,
    visual_count_delta: row.visual_count_delta,
    visual_count_change: row.visual_count_change,
    a5_visual_pages_proxy: row.a5_visual_pages_proxy,
    a8_visual_pages_proxy: row.a8_visual_pages_proxy,
    visual_pages_delta: row.visual_pages_delta,
    visual_pages_change: row.visual_pages_change,
    a5_visual_density: row.a5_visual_density,
    a8_visual_density: row.a8_visual_density,
    visual_density_delta: row.visual_density_delta,
    sections_added_in_a8: row.sections_added_in_a8,
    sections_removed_in_a8: row.sections_removed_in_a8,
    a5_extracted_text_all_pages: loadTextCell(textPathBySource.get(row.a5_pdf)),
    a8_extracted_text_all_pages: loadTextCell(textPathBySource.get(row.a8_pdf)),
  }
})

const headers = Object.keys(outputRows[0] || {})
const csv = [
  headers.join(','),
  ...outputRows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
].join('\n')

fs.writeFileSync(OUTPUT_DATASET, `${csv}\n`, 'utf8')
console.log(`Wrote ${outputRows.length} rows to ${OUTPUT_DATASET}`)
