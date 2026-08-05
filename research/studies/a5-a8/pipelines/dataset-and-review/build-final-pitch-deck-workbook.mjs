import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'

const DEFAULT_INPUT_DIR = 'analysis/final-pitch-deck-report'
const DEFAULT_OUTPUT = 'analysis/final-pitch-deck-report/final_pitch_deck_report.xlsx'

function parseArgs(argv) {
  const args = { inputDir: DEFAULT_INPUT_DIR, output: DEFAULT_OUTPUT }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--input-dir') {
      args.inputDir = next
      index += 1
    } else if (arg === '--out') {
      args.output = next
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage:
  node scripts/build-final-pitch-deck-workbook.mjs [options]

Options:
      --input-dir <dir>  Directory containing final report CSVs. Default: ${DEFAULT_INPUT_DIR}
      --out <xlsx>      Output workbook. Default: ${DEFAULT_OUTPUT}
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

function columnWidths(rows, sheetName) {
  const maxCols = Math.max(...rows.map((row) => row.length), 1)
  return Array.from({ length: maxCols }, (_, index) => {
    const header = rows[0]?.[index] || ''
    if (sheetName === 'Summary') return index === 0 ? 34 : 80
    if (/summary|change|risk|flags|notes|excerpt|claims|evidence|path|candidates/i.test(header)) return 55
    if (/team_name|file|section|layout/i.test(header)) return 24
    if (/count|word|page|status|cohort|version|id/i.test(header)) return 13
    return 17
  })
}

function sheetXml(rows, sheetName) {
  const safeRows = rows.length ? rows : [['No rows']]
  const maxCols = Math.max(...safeRows.map((row) => row.length), 1)
  const maxRows = safeRows.length
  const dimension = `A1:${colName(maxCols - 1)}${maxRows}`
  const widths = columnWidths(safeRows, sheetName)
  const colsXml = `<cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>`
  const rowXml = safeRows.map((row, rowIndex) => {
    const r = rowIndex + 1
    const height = rowIndex === 0 ? ' ht="24" customHeight="1"' : ''
    const cells = row.map((value, colIndex) => {
      const ref = `${colName(colIndex)}${r}`
      const text = cellText(value)
      const style = rowIndex === 0 ? ' s="1"' : /summary|change|risk|flags|notes|excerpt|claims|evidence/i.test(safeRows[0]?.[colIndex] || '') ? ' s="2"' : ''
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

async function readCsvRows(inputDir, fileName) {
  const filePath = path.join(inputDir, fileName)
  try {
    return parseCsv(await fs.readFile(filePath, 'utf8'))
  } catch {
    return [['missing_file'], [fileName]]
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const inputDir = path.resolve(cwd, args.inputDir)
  const outputPath = path.resolve(cwd, args.output)
  const summaryPath = path.join(inputDir, 'summary.json')
  const summary = JSON.parse(await fs.readFile(summaryPath, 'utf8'))
  const summaryRows = [
    ['Metric', 'Value'],
    ['Generated at', summary.generated_at || ''],
    ['Model', summary.model || ''],
    ['High-confidence pairs analyzed', summary.selected_high_confidence_pairs ?? ''],
    ['High-confidence pairs available', summary.total_high_confidence_pairs_available ?? ''],
    ['Manual or missing pairs', summary.manual_or_missing_pairs ?? ''],
    ['Unique decks analyzed', summary.unique_decks_analyzed ?? ''],
    ['Page rows', summary.page_rows ?? ''],
    ['Failed deck analyses', summary.failed_deck_analyses ?? ''],
    ['Failed pair comparisons', summary.failed_pair_comparisons ?? ''],
    ['Notes', 'Team Report is one row per A5/A8 pair. Deck Report is one row per deck. Page Report is one row per deck page. Section Report is one row per team-section. Manual Review lists rows excluded from final automated analysis.'],
  ]

  const sheets = [
    { name: 'Summary', rows: summaryRows },
    { name: 'Team Report', rows: await readCsvRows(inputDir, 'team_report.csv') },
    { name: 'Deck Report', rows: await readCsvRows(inputDir, 'deck_report.csv') },
    { name: 'Page Report', rows: await readCsvRows(inputDir, 'page_report.csv') },
    { name: 'Section Report', rows: await readCsvRows(inputDir, 'section_report.csv') },
    { name: 'Manual Review', rows: await readCsvRows(inputDir, 'manual_review_queue.csv') },
  ]

  const tmpDir = path.join(cwd, '.tmp-final-pitch-deck-xlsx')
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
  <dc:title>Final Pitch Deck Comparison Report</dc:title>
  <dc:creator>Codex</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created>
</cp:coreProperties>`)
  await writeFileEnsured(path.join(tmpDir, 'docProps/app.xml'), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Codex</Application></Properties>`)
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
  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.rm(outputPath, { force: true })
  await zipDirectory(tmpDir, outputPath)
  await fs.rm(tmpDir, { recursive: true, force: true })
  console.log(`Wrote ${outputPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
