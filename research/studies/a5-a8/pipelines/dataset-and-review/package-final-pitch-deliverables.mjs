import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'

const DEFAULT_ANALYSIS_DIR = 'analysis/final-pitch-deck-report'
const DEFAULT_MANIFEST = 'analysis/drive-pdf-downloads/manifest.csv'
const DEFAULT_PAIR_AUDIT = 'analysis/drive-pair-audit/pair_audit.csv'
const DEFAULT_PAIR_SUMMARY = 'analysis/drive-pair-audit/summary.json'
const DEFAULT_OUTPUT_DIR = '../final_pitch_deck_deliverables'

const VISUAL_KEYS = [
  'data_table_count',
  'comparison_matrix_count',
  'chart_graph_count',
  'screenshot_count',
  'photo_count',
  'decorative_photo_count',
  'diagram_flow_count',
  'infographic_count',
  'text_box_card_count',
]

const SECTION_KEYS = [
  'problem',
  'solution',
  'customer',
  'market',
  'business_model',
  'traction',
  'competition',
  'team',
  'financials_ask',
]

function parseArgs(argv) {
  const args = {
    analysisDir: DEFAULT_ANALYSIS_DIR,
    manifest: DEFAULT_MANIFEST,
    pairAudit: DEFAULT_PAIR_AUDIT,
    pairSummary: DEFAULT_PAIR_SUMMARY,
    outputDir: DEFAULT_OUTPUT_DIR,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--analysis-dir') {
      args.analysisDir = next
      index += 1
    } else if (arg === '--manifest') {
      args.manifest = next
      index += 1
    } else if (arg === '--pair-audit') {
      args.pairAudit = next
      index += 1
    } else if (arg === '--pair-summary') {
      args.pairSummary = next
      index += 1
    } else if (arg === '--out') {
      args.outputDir = next
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage:
  node scripts/package-final-pitch-deliverables.mjs [options]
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
  const text = Array.isArray(value) ? value.join('; ') : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

async function readCsvObjects(filePath) {
  return rowsToObjects(parseCsv(await fs.readFile(filePath, 'utf8')))
}

async function writeCsv(filePath, headers, rows) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(
    filePath,
    `${[
      headers.join(','),
      ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )
}

function xml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

function cellText(value) {
  const text = Array.isArray(value) ? value.join('; ') : String(value ?? '')
  return text.length > 32000 ? `${text.slice(0, 31980)} [truncated]` : text
}

function colName(index) {
  let name = ''
  let n = index + 1
  while (n > 0) {
    const rem = (n - 1) % 26
    name = String.fromCharCode(65 + rem) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

function isNumeric(value) {
  return value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value)) && !/^0\d+/.test(String(value))
}

function prettyHeader(value) {
  return String(value)
    .replace(/^a5_/, 'A5 ')
    .replace(/^a8_/, 'A8 ')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .replace(/\bA5\b/g, 'A5')
    .replace(/\bA8\b/g, 'A8')
}

function sheetXml(rows, sheetName) {
  const safeRows = rows.length ? rows : [['No rows']]
  const maxCols = Math.max(...safeRows.map((row) => row.length), 1)
  const maxRows = safeRows.length
  const dimension = `A1:${colName(maxCols - 1)}${maxRows}`
  const widths = Array.from({ length: maxCols }, (_, index) => {
    const header = safeRows[0]?.[index] || ''
    if (sheetName === 'Overview') return index === 0 ? 34 : 90
    if (/summary|change|note|reason|flags|excerpt|claims|evidence|url/i.test(header)) return 55
    if (/team|file|section|layout|name/i.test(header)) return 24
    if (/count|word|page|cohort|id|level|version/i.test(header)) return 13
    return 17
  })
  const colsXml = `<cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
  const rowXml = safeRows.map((row, rowIndex) => {
    const r = rowIndex + 1
    const height = rowIndex === 0 ? ' ht="24" customHeight="1"' : ''
    const cells = row.map((value, colIndex) => {
      const ref = `${colName(colIndex)}${r}`
      const text = cellText(value)
      const style = rowIndex === 0 ? ' s="1"' : /summary|change|note|reason|flags|excerpt|claims|evidence/i.test(safeRows[0]?.[colIndex] || '') ? ' s="2"' : ''
      if (isNumeric(text)) return `<c r="${ref}"${style}><v>${Number(text)}</v></c>`
      return `<c r="${ref}" t="inlineStr"${style}><is><t>${xml(text)}</t></is></c>`
    }).join('')
    return `<row r="${r}"${height}>${cells}</row>`
  }).join('')
  const pane = maxRows > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
  const filter = maxRows > 1 && maxCols > 1 ? `<autoFilter ref="${dimension}"/>` : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="${dimension}"/>
  ${pane}
  ${colsXml}
  <sheetData>${rowXml}</sheetData>
  ${filter}
</worksheet>`
}

async function writeFileEnsured(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, content, 'utf8')
}

function zipDirectory(sourceDir, outputPath) {
  return new Promise((resolve, reject) => {
    const child = spawn('zip', ['-q', '-r', outputPath, '.'], { cwd: sourceDir })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`zip exited with code ${code}`))
    })
  })
}

async function writeWorkbook(outputPath, sheets, tmpDir) {
  await fs.rm(tmpDir, { recursive: true, force: true })
  await fs.mkdir(tmpDir, { recursive: true })
  await writeFileEnsured(path.join(tmpDir, '[Content_Types].xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`)
  await writeFileEnsured(path.join(tmpDir, '_rels/.rels'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`)
  await writeFileEnsured(path.join(tmpDir, 'docProps/core.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>Pitch Deck A5 A8 Content Analysis</dc:title>
  <dc:creator>Research analysis team</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created>
</cp:coreProperties>`)
  await writeFileEnsured(path.join(tmpDir, 'docProps/app.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Research Analysis</Application></Properties>`)
  await writeFileEnsured(path.join(tmpDir, 'xl/styles.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`)
  await writeFileEnsured(path.join(tmpDir, 'xl/workbook.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheets.map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets>
</workbook>`)
  await writeFileEnsured(path.join(tmpDir, 'xl/_rels/workbook.xml.rels'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`)
  for (let index = 0; index < sheets.length; index += 1) {
    await writeFileEnsured(path.join(tmpDir, `xl/worksheets/sheet${index + 1}.xml`), sheetXml(sheets[index].rows, sheets[index].name))
  }
  await fs.rm(outputPath, { force: true })
  await zipDirectory(tmpDir, outputPath)
  await fs.rm(tmpDir, { recursive: true, force: true })
}

function objectRowsToSheet(headers, rows) {
  return [
    headers.map(prettyHeader),
    ...rows.map((row) => headers.map((header) => row[header] ?? '')),
  ]
}

function sourceUrlFor(localPath, manifestByLocalPath) {
  return manifestByLocalPath.get(localPath)?.file_view_url || ''
}

function cleanReason(row) {
  if (row.team_name === 'SATI' || row.team_name === 'Tambaan.co') return 'Deck files were valid/openable, but the analysis endpoint rejected both PDFs. These rows need a manual or alternate extraction pass.'
  if (row.team_name === 'Geerang') return 'Deck-level extraction completed, but final pair narrative was not completed before the API spending cap was reached.'
  return ''
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const analysisDir = path.resolve(cwd, args.analysisDir)
  const outputDir = path.resolve(cwd, args.outputDir)
  await fs.rm(outputDir, { recursive: true, force: true })
  await fs.mkdir(outputDir, { recursive: true })

  const manifestRows = await readCsvObjects(path.resolve(cwd, args.manifest))
  const manifestByLocalPath = new Map(manifestRows.map((row) => [row.local_path, row]))
  const teamRowsRaw = await readCsvObjects(path.join(analysisDir, 'team_report.csv'))
  const deckRowsRaw = await readCsvObjects(path.join(analysisDir, 'deck_report.csv'))
  const pageRowsRaw = await readCsvObjects(path.join(analysisDir, 'page_report.csv'))
  const sectionRowsRaw = await readCsvObjects(path.join(analysisDir, 'section_report.csv'))
  const pairAuditRows = await readCsvObjects(path.resolve(cwd, args.pairAudit))
  const pairSummary = JSON.parse(await fs.readFile(path.resolve(cwd, args.pairSummary), 'utf8'))

  const completeTeamRows = teamRowsRaw.filter((row) => row.status === 'ok')
  const partialTeamRows = teamRowsRaw.filter((row) => row.status !== 'ok')
  const oldClaimRows = 121
  const highConfidenceRows = pairSummary.ready_high_confidence_pairs
  const manualReviewRows = pairSummary.readiness_counts.needs_manual_match_review
  const missingRows = pairSummary.readiness_counts.missing_or_unmatched
  const potentialAfterManualReview = highConfidenceRows + manualReviewRows

  const teamHeaders = [
    'cohort', 'team_id', 'team_name', 'a5_file', 'a5_drive_url', 'a8_file', 'a8_drive_url',
    'a5_page_count', 'a8_page_count', 'page_count_change',
    'a5_word_count', 'a8_word_count', 'word_count_change', 'word_count_percent_change',
    ...VISUAL_KEYS.flatMap((key) => [`a5_${key}`, `a8_${key}`, `${key}_change`]),
    'material_change_level', 'sections_added', 'sections_removed',
    'overall_change_summary', 'visual_change_summary',
    ...SECTION_KEYS.map((section) => `${section}_change`),
  ]
  const teamRows = completeTeamRows.map((row) => ({
    ...row,
    a5_drive_url: sourceUrlFor(row.a5_local_path, manifestByLocalPath),
    a8_drive_url: sourceUrlFor(row.a8_local_path, manifestByLocalPath),
  }))

  const deckHeaders = [
    'cohort', 'team_id', 'team_name', 'version', 'file_title', 'drive_url',
    'observed_page_count', 'estimated_word_count', 'readability',
    ...VISUAL_KEYS, 'visual_heavy_page_count', 'text_heavy_page_count',
    'pitch_sections_present', 'deck_text_summary',
    ...SECTION_KEYS.map((section) => `${section}_summary`),
  ]
  const deckRows = deckRowsRaw
    .filter((row) => row.status === 'ok')
    .map((row) => ({ ...row, drive_url: sourceUrlFor(row.local_path, manifestByLocalPath) }))

  const pageHeaders = [
    'cohort', 'team_id', 'team_name', 'version', 'file_title', 'drive_url', 'page_number',
    'likely_section', 'primary_layout', ...VISUAL_KEYS, 'logo_usage', 'icon_density',
    'readable_text_quality', 'word_count_estimate', 'text_density', 'visual_density',
    'page_text_summary', 'key_claims', 'evidence', 'ambiguity_note',
  ]
  const pageRows = pageRowsRaw
    .filter((row) => row.status === 'ok')
    .map((row) => ({ ...row, drive_url: sourceUrlFor(row.local_path, manifestByLocalPath) }))

  const sectionHeaders = ['cohort', 'team_id', 'team_name', 'section', 'a5_present', 'a8_present', 'change_type', 'a5_summary', 'a8_summary', 'change_summary']
  const sectionRows = sectionRowsRaw.filter((row) => completeTeamRows.some((team) => team.cohort === row.cohort && team.team_id === row.team_id && team.team_name === row.team_name))

  const coverageHeaders = ['cohort', 'team_id', 'team_name', 'coverage_group', 'presentation_reason', 'a5_file', 'a5_drive_url', 'a8_file', 'a8_drive_url']
  const failedCoverageRows = partialTeamRows.map((row) => ({
    cohort: row.cohort,
    team_id: row.team_id,
    team_name: row.team_name,
    coverage_group: 'partially_analyzed',
    presentation_reason: cleanReason(row),
    a5_file: row.a5_file,
    a5_drive_url: sourceUrlFor(row.a5_local_path, manifestByLocalPath),
    a8_file: row.a8_file,
    a8_drive_url: sourceUrlFor(row.a8_local_path, manifestByLocalPath),
  }))
  const nonReadyRows = pairAuditRows
    .filter((row) => row.readiness !== 'ready_high_confidence')
    .map((row) => ({
      cohort: row.cohort,
      team_id: row.team_id,
      team_name: row.team_name,
      coverage_group: row.readiness === 'needs_manual_match_review' ? 'manual_match_review' : 'missing_or_unmatched',
      presentation_reason: row.readiness === 'needs_manual_match_review'
        ? 'Candidate A5/A8 files exist, but at least one match is not high-confidence; manual confirmation is required before including it.'
        : row.cohort === '2' && !row.a8_file_title
          ? 'The source sheet does not provide an A8 folder/file for this Cohort 2 row, so no A8 deck can be fetched from the roster.'
          : 'No defensible A5/A8 pair could be matched from the Drive roster.',
      a5_file: row.a5_file_title,
      a5_drive_url: sourceUrlFor(row.a5_local_path, manifestByLocalPath),
      a8_file: row.a8_file_title,
      a8_drive_url: sourceUrlFor(row.a8_local_path, manifestByLocalPath),
    }))
  const coverageRows = [...failedCoverageRows, ...nonReadyRows]

  const workbookPath = path.join(outputDir, 'pitch_deck_content_analysis_presentation.xlsx')
  const sheets = [
    { name: 'Team Comparisons', rows: objectRowsToSheet(teamHeaders, teamRows) },
    { name: 'Deck Summaries', rows: objectRowsToSheet(deckHeaders, deckRows) },
    { name: 'Page Details', rows: objectRowsToSheet(pageHeaders, pageRows) },
    { name: 'Section Changes', rows: objectRowsToSheet(sectionHeaders, sectionRows) },
    { name: 'Coverage Notes', rows: objectRowsToSheet(coverageHeaders, coverageRows) },
  ]
  await writeWorkbook(workbookPath, sheets, path.join(cwd, '.tmp-presentation-deliverables-xlsx'))

  const summary = {
    output_dir: outputDir,
    workbook: workbookPath,
    complete_team_comparisons: completeTeamRows.length,
    high_confidence_pairs: highConfidenceRows,
    partial_high_confidence_pairs: partialTeamRows.length,
    manual_match_review_rows: manualReviewRows,
    missing_or_unmatched_rows: missingRows,
    valid_drive_pdfs: pairSummary.valid_pdf_rows,
    total_drive_pdfs: pairSummary.manifest_pdf_rows,
  }
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
