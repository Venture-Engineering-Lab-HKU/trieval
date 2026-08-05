import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'

const DEFAULT_SAMPLE_DIR = 'analysis/gemini-pdf-sample-v2'
const DEFAULT_OUTPUT = 'analysis/gemini-pdf-sample-v2/gemini_page_review_workbook_v2.xlsx'

function parseArgs(argv) {
  const args = { sampleDir: DEFAULT_SAMPLE_DIR, output: DEFAULT_OUTPUT }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--sample-dir') {
      args.sampleDir = next
      index += 1
    } else if (arg === '--out') {
      args.output = next
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/build-gemini-review-workbook.mjs [options]

Options:
      --sample-dir <dir>   Gemini sample output directory. Default: ${DEFAULT_SAMPLE_DIR}
      --out <file>         Output XLSX path. Default: ${DEFAULT_OUTPUT}
  -h, --help               Show this help.
`)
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

function xml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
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

function safeSheetName(raw, used) {
  let name = String(raw || 'Sheet')
    .replace(/[\[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet'
  const base = name.slice(0, 28)
  let suffix = 1
  while (used.has(name)) {
    suffix += 1
    name = `${base} ${suffix}`.slice(0, 31)
  }
  used.add(name)
  return name
}

function isNumeric(value) {
  return value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value))
}

function sheetXml(matrix, options = {}) {
  const maxCols = Math.max(...matrix.map((row) => row.length), 1)
  const maxRows = Math.max(matrix.length, 1)
  const dimension = `A1:${colName(maxCols - 1)}${maxRows}`
  const headerRowIndex = options.headerRowIndex ?? 0
  const freezeRows = options.freezeRows ?? 1
  const widths = options.widths || []
  const colsXml = widths.length
    ? `<cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
    : ''
  const rowXml = matrix.map((row, rowIndex) => {
    const r = rowIndex + 1
    const cells = row.map((value, colIndex) => {
      const ref = `${colName(colIndex)}${r}`
      const style = rowIndex === headerRowIndex ? ' s="1"' : ''
      if (isNumeric(value)) return `<c r="${ref}"${style}><v>${Number(value)}</v></c>`
      return `<c r="${ref}" t="inlineStr"${style}><is><t>${xml(value)}</t></is></c>`
    }).join('')
    return `<row r="${r}">${cells}</row>`
  }).join('')
  const filterDimension = `${colName(0)}${headerRowIndex + 1}:${colName(maxCols - 1)}${maxRows}`
  const autoFilter = options.autoFilter && maxRows > headerRowIndex + 1 ? `<autoFilter ref="${filterDimension}"/>` : ''
  const pane = freezeRows > 0
    ? `<pane ySplit="${freezeRows}" topLeftCell="A${freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
    : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="${dimension}"/>
  <sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>
  ${colsXml}
  <sheetData>${rowXml}</sheetData>
  ${autoFilter}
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

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const sampleDir = path.resolve(cwd, args.sampleDir)
  const outputPath = path.resolve(cwd, args.output)
  const pageRows = rowsToObjects(parseCsv(await fs.readFile(path.join(sampleDir, 'page_results.csv'), 'utf8')))
  const deckRows = rowsToObjects(parseCsv(await fs.readFile(path.join(sampleDir, 'tested_pdfs.csv'), 'utf8')))

  const usedNames = new Set()
  const sheets = []
  const summaryHeaders = [
    'PDF',
    'Folder',
    'Pages',
    'Model',
    'Startup',
    'Text readability',
    'Word estimate',
    'Data tables',
    'Comparison matrices',
    'Charts/graphs',
    'Screenshots',
    'Photos',
    'Decorative photos',
    'Diagrams/flows',
    'Infographics',
    'Text boxes/cards',
    'Visual-heavy pages',
    'Text-heavy pages',
    'Deck text summary',
    'OCR risk',
    'Local path',
  ]
  const summaryMatrix = [
    summaryHeaders,
    ...deckRows.map((row) => [
      row.file_title,
      row.folder_title,
      row.page_count,
      row.model,
      row.detected_startup_name,
      row.overall_readability,
      row.estimated_total_words,
      row.data_table_count,
      row.comparison_matrix_count,
      row.chart_graph_count,
      row.screenshot_count,
      row.photo_count,
      row.decorative_photo_count,
      row.diagram_flow_count,
      row.infographic_count,
      row.text_box_card_count,
      row.visual_heavy_page_count,
      row.text_heavy_page_count,
      row.deck_text_summary,
      row.ocr_risk,
      row.local_path,
    ]),
  ]
  sheets.push({
    name: safeSheetName('Summary', usedNames),
    matrix: summaryMatrix,
    widths: [34, 18, 8, 18, 20, 16, 14, 12, 18, 14, 13, 10, 18, 14, 14, 16, 16, 60, 40, 80],
    headerRowIndex: 0,
    freezeRows: 1,
  })

  const pageHeaders = [
    'Page',
    'Likely section',
    'Primary layout',
    'Data tables',
    'Comparison matrices',
    'Charts/graphs',
    'Screenshots',
    'Photos',
    'Decorative photos',
    'Diagrams/flows',
    'Infographics',
    'Text boxes/cards',
    'Logo usage',
    'Icon density',
    'Text quality',
    'Word est.',
    'Text density',
    'Visual density',
    'Confidence',
    'Visible text excerpt',
    'Page text summary',
    'Key claims',
    'Evidence',
    'Ambiguity note',
  ]
  for (const deck of deckRows) {
    const rows = pageRows
      .filter((row) => row.file_title === deck.file_title && row.local_path === deck.local_path)
      .sort((a, b) => Number(a.page_number || 0) - Number(b.page_number || 0))
    const matrix = [
      [`File: ${deck.file_title}`],
      [`Path: ${deck.local_path}`],
      [`Model: ${deck.model}`],
      [],
      pageHeaders,
      ...rows.map((row) => [
        row.page_number,
        row.likely_section,
        row.primary_layout,
        row.data_table_count,
        row.comparison_matrix_count,
        row.chart_graph_count,
        row.screenshot_count,
        row.photo_count,
        row.decorative_photo_count,
        row.diagram_flow_count,
        row.infographic_count,
        row.text_box_card_count,
        row.logo_usage,
        row.icon_density,
        row.readable_text_quality,
        row.word_count_estimate,
        row.text_density,
        row.visual_density,
        row.page_confidence,
        row.visible_text_excerpt,
        row.page_text_summary,
        row.key_claims,
        row.evidence,
        row.ambiguity_note,
      ]),
    ]
    sheets.push({
      name: safeSheetName(deck.detected_startup_name || deck.file_title, usedNames),
      matrix,
      widths: [7, 18, 16, 12, 18, 14, 13, 10, 18, 14, 14, 16, 28, 14, 14, 9, 14, 14, 14, 12, 45, 55, 45, 70, 40],
      headerRowIndex: 4,
      freezeRows: 5,
    })
  }

  const tmpDir = path.join(cwd, '.tmp-gemini-review-xlsx')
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
  <dc:title>Gemini PDF Page Review</dc:title>
  <dc:creator>Codex</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created>
</cp:coreProperties>`)
  await writeFileEnsured(path.join(tmpDir, 'docProps/app.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Codex</Application></Properties>`)
  await writeFileEnsured(path.join(tmpDir, 'xl/styles.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/></cellXfs>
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
    await writeFileEnsured(
      path.join(tmpDir, `xl/worksheets/sheet${index + 1}.xml`),
      sheetXml(sheets[index].matrix, {
        widths: sheets[index].widths,
        autoFilter: true,
        headerRowIndex: sheets[index].headerRowIndex ?? 0,
        freezeRows: sheets[index].freezeRows ?? 1,
      })
    )
  }
  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.rm(outputPath, { force: true })
  await zipDirectory(tmpDir, outputPath)
  await fs.rm(tmpDir, { recursive: true, force: true })

  console.log(`Wrote ${outputPath}`)
  console.log(`Sheets: ${sheets.map((sheet) => sheet.name).join(', ')}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
