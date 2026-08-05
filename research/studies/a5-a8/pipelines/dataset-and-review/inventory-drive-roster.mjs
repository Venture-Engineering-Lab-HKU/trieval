import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_ROSTER = "_Pitch Decks' URL - Sheet1.csv"
const DEFAULT_OUT_DIR = 'analysis/drive-roster-inventory'
const DEFAULT_CONCURRENCY = 3

function parseArgs(argv) {
  const args = {
    roster: DEFAULT_ROSTER,
    sheetUrl: '',
    outDir: DEFAULT_OUT_DIR,
    concurrency: DEFAULT_CONCURRENCY,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--roster') {
      args.roster = next
      index += 1
    } else if (arg === '--sheet-url') {
      args.sheetUrl = next
      index += 1
    } else if (arg === '--out') {
      args.outDir = next
      index += 1
    } else if (arg === '--concurrency' || arg === '-c') {
      args.concurrency = Number.parseInt(next, 10)
      index += 1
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

  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/inventory-drive-roster.mjs [options]

Options:
      --roster <csv>       Local roster CSV. Default: ${DEFAULT_ROSTER}
      --sheet-url <url>    Optional Google Sheet URL to export as CSV and use instead of the local roster.
      --out <dir>          Output directory. Default: ${DEFAULT_OUT_DIR}
  -c, --concurrency <n>    Number of Drive folders to inspect in parallel. Default: ${DEFAULT_CONCURRENCY}
  -h, --help               Show this help.
`)
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]

    if (quoted) {
      if (char === '"' && next === '"') {
        cell += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
      continue
    }

    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''))
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }

  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ''))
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
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function htmlDecode(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function stripTags(value) {
  return htmlDecode(String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())
}

function extractSpreadsheetId(url) {
  return String(url || '').match(/\/spreadsheets\/d\/([^/?#]+)/)?.[1] || ''
}

function extractGid(url) {
  return String(url || '').match(/[?#&]gid=(\d+)/)?.[1] || '0'
}

function sheetCsvExportUrl(sheetUrl) {
  const spreadsheetId = extractSpreadsheetId(sheetUrl)
  if (!spreadsheetId) throw new Error('Could not extract spreadsheet ID from --sheet-url')
  const gid = extractGid(sheetUrl)
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`
}

function extractDriveFolderId(url) {
  return String(url || '').match(/\/folders\/([^/?#]+)/)?.[1] || ''
}

function extractDriveFileId(url) {
  return String(url || '').match(/\/file\/d\/([^/?#]+)/)?.[1]
    || String(url || '').match(/[?&]id=([^&#]+)/)?.[1]
    || String(url || '').match(/\/folders\/([^/?#]+)/)?.[1]
    || ''
}

function normalizeDriveFolderUrl(folderId) {
  return folderId ? `https://drive.google.com/drive/folders/${folderId}` : ''
}

function embeddedFolderUrl(folderId) {
  return `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`
}

function classifyEntry({ title, href, iconAlt, iconSrc }) {
  const lowerTitle = String(title || '').toLowerCase()
  const lowerHref = String(href || '').toLowerCase()
  const lowerIcon = `${iconAlt || ''} ${iconSrc || ''}`.toLowerCase()

  if (lowerHref.includes('/drive/folders/') || lowerIcon.includes('folder')) return 'folder'
  if (lowerTitle.endsWith('.pdf') || lowerIcon.includes('application/pdf') || lowerIcon.includes('pdf')) return 'pdf'
  if (lowerIcon.includes('presentation')) return 'presentation'
  if (lowerIcon.includes('document')) return 'document'
  if (lowerIcon.includes('spreadsheet')) return 'spreadsheet'
  if (/\.(pptx?|key)(?:$|\?)/i.test(lowerTitle)) return 'presentation_file'
  if (/\.(docx?|rtf)(?:$|\?)/i.test(lowerTitle)) return 'document_file'
  return 'file'
}

function parseFolderEntries(html) {
  const entries = []
  const entryRegex = /<div class="flip-entry" id="entry-([^"]+)"[\s\S]*?(?=<div class="flip-entry" id="entry-|<\/div><\/div><\/div><\/body>)/g
  for (const match of html.matchAll(entryRegex)) {
    const block = match[0]
    const entryIdFromDiv = match[1] || ''
    const href = htmlDecode(block.match(/<a href="([^"]+)"/)?.[1] || '')
    const title = stripTags(block.match(/<div class="flip-entry-title">([\s\S]*?)<\/div>/)?.[1] || '')
    const lastModified = stripTags(block.match(/<div class="flip-entry-last-modified"><div>([\s\S]*?)<\/div>/)?.[1] || '')
    const thumbAlt = htmlDecode(block.match(/class="flip-entry-thumb">[\s\S]*?<img [^>]*alt="([^"]*)"/)?.[1] || '')
    const iconSrc = htmlDecode(block.match(/class="flip-entry-list-icon">[\s\S]*?<img src="([^"]*)"/)?.[1] || '')
    const iconAlt = htmlDecode(block.match(/class="flip-entry-list-icon">[\s\S]*?<img [^>]*alt="([^"]*)"/)?.[1] || '')
    const fileId = extractDriveFileId(href) || entryIdFromDiv

    if (!title && !href) continue

    entries.push({
      entry_kind: classifyEntry({ title, href, iconAlt: iconAlt || thumbAlt, iconSrc }),
      drive_file_id: fileId,
      title,
      href,
      last_modified_label: lastModified,
      icon_alt: iconAlt || thumbAlt,
      icon_src: iconSrc,
    })
  }
  return entries
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 drive-roster-inventory/1.0' } })
  const text = await response.text()
  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    contentType: response.headers.get('content-type') || '',
    finalUrl: response.url,
    text,
  }
}

async function loadRosterCsv(args, cwd, outDir) {
  if (args.sheetUrl) {
    const exportUrl = sheetCsvExportUrl(args.sheetUrl)
    const response = await fetchText(exportUrl)
    if (!response.ok) {
      throw new Error(`Failed to fetch Google Sheet CSV: ${response.status} ${response.statusText}`)
    }
    await fs.writeFile(path.join(outDir, 'source_roster.csv'), response.text, 'utf8')
    return { csvText: response.text, rosterSource: args.sheetUrl, rosterFetchStatus: response.status }
  }

  const rosterPath = path.resolve(cwd, args.roster)
  return {
    csvText: await fs.readFile(rosterPath, 'utf8'),
    rosterSource: path.relative(cwd, rosterPath),
    rosterFetchStatus: 'local',
  }
}

function folderUsageFromRoster(rows) {
  const usage = new Map()
  for (const row of rows) {
    for (const version of ['A5', 'A8']) {
      const folderUrl = row[version] || ''
      const folderId = extractDriveFolderId(folderUrl)
      if (!folderId) continue

      if (!usage.has(folderId)) {
        usage.set(folderId, {
          folder_id: folderId,
          folder_url: normalizeDriveFolderUrl(folderId),
          versions: new Set(),
          cohorts: new Set(),
          team_ids: new Set(),
          team_names: new Set(),
          roster_count: 0,
        })
      }

      const item = usage.get(folderId)
      item.versions.add(version)
      item.cohorts.add(row.Cohort || '')
      item.team_ids.add(row.ID || '')
      item.team_names.add(row.Team || '')
      item.roster_count += 1
    }
  }
  return usage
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

async function inspectFolder(folder, index, total) {
  try {
    const response = await fetchText(embeddedFolderUrl(folder.folder_id))
    const title = stripTags(response.text.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '')
    const entries = response.ok ? parseFolderEntries(response.text) : []
    console.log(`[${index + 1}/${total}] ${response.ok ? 'listed' : 'failed'}: ${folder.folder_id} (${entries.length} entries)`)
    return {
      folder,
      list_status: response.ok ? 'listed' : 'list_failed',
      http_status: response.status,
      content_type: response.contentType,
      folder_title: title,
      entry_count: entries.length,
      error: response.ok ? '' : response.statusText,
      entries,
    }
  } catch (error) {
    console.log(`[${index + 1}/${total}] failed: ${folder.folder_id}`)
    return {
      folder,
      list_status: 'list_error',
      http_status: '',
      content_type: '',
      folder_title: '',
      entry_count: 0,
      error: error instanceof Error ? error.message : String(error),
      entries: [],
    }
  }
}

function setToCell(set) {
  return [...set].filter(Boolean).join('; ')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const outDir = path.resolve(cwd, args.outDir)
  await fs.mkdir(outDir, { recursive: true })

  const { csvText, rosterSource, rosterFetchStatus } = await loadRosterCsv(args, cwd, outDir)
  const rosterRows = rowsToObjects(parseCsv(csvText)).filter((row) => row.Cohort && row.ID && row.Team)
  const folderUsage = folderUsageFromRoster(rosterRows)
  const folders = [...folderUsage.values()]

  console.log(`Roster source: ${rosterSource}`)
  console.log(`Roster rows: ${rosterRows.length}`)
  console.log(`Unique Drive folders: ${folders.length}`)

  const inspected = await runWithConcurrency(
    folders,
    args.concurrency,
    (folder, index) => inspectFolder(folder, index, folders.length)
  )

  const inventoryRows = []
  for (const result of inspected) {
    const folder = result.folder
    const common = {
      folder_id: folder.folder_id,
      folder_url: folder.folder_url,
      folder_title: result.folder_title,
      folder_versions_in_roster: setToCell(folder.versions),
      cohort_values: setToCell(folder.cohorts),
      team_id_values: setToCell(folder.team_ids),
      team_name_values: setToCell(folder.team_names),
      roster_reference_count: folder.roster_count,
      folder_list_status: result.list_status,
      folder_http_status: result.http_status,
      folder_entry_count: result.entry_count,
      folder_error: result.error,
    }

    inventoryRows.push({
      row_type: 'source_folder',
      ...common,
      entry_kind: 'folder',
      drive_file_id: folder.folder_id,
      entry_title: result.folder_title,
      entry_url: folder.folder_url,
      last_modified_label: '',
      is_pdf: '',
      is_subfolder: '1',
      downloadable_pdf_url: '',
      icon_alt: '',
      icon_src: '',
    })

    for (const entry of result.entries) {
      inventoryRows.push({
        row_type: 'folder_entry',
        ...common,
        entry_kind: entry.entry_kind,
        drive_file_id: entry.drive_file_id,
        entry_title: entry.title,
        entry_url: entry.href,
        last_modified_label: entry.last_modified_label,
        is_pdf: entry.entry_kind === 'pdf' ? '1' : '0',
        is_subfolder: entry.entry_kind === 'folder' ? '1' : '0',
        downloadable_pdf_url: entry.entry_kind === 'pdf' && entry.drive_file_id
          ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(entry.drive_file_id)}`
          : '',
        icon_alt: entry.icon_alt,
        icon_src: entry.icon_src,
      })
    }
  }

  const headers = [
    'row_type',
    'folder_id',
    'folder_url',
    'folder_title',
    'folder_versions_in_roster',
    'cohort_values',
    'team_id_values',
    'team_name_values',
    'roster_reference_count',
    'folder_list_status',
    'folder_http_status',
    'folder_entry_count',
    'folder_error',
    'entry_kind',
    'drive_file_id',
    'entry_title',
    'entry_url',
    'last_modified_label',
    'is_pdf',
    'is_subfolder',
    'downloadable_pdf_url',
    'icon_alt',
    'icon_src',
  ]

  await fs.writeFile(
    path.join(outDir, 'drive_folder_inventory.csv'),
    `${[
      headers.join(','),
      ...inventoryRows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const folderSummaryHeaders = [
    'folder_id',
    'folder_url',
    'folder_title',
    'folder_versions_in_roster',
    'cohort_values',
    'team_id_values',
    'team_name_values',
    'roster_reference_count',
    'folder_list_status',
    'folder_http_status',
    'folder_entry_count',
    'pdf_entry_count',
    'non_pdf_entry_count',
    'folder_error',
  ]
  const folderSummaryRows = inspected.map((result) => {
    const folder = result.folder
    const pdfEntryCount = result.entries.filter((entry) => entry.entry_kind === 'pdf').length
    return {
      folder_id: folder.folder_id,
      folder_url: folder.folder_url,
      folder_title: result.folder_title,
      folder_versions_in_roster: setToCell(folder.versions),
      cohort_values: setToCell(folder.cohorts),
      team_id_values: setToCell(folder.team_ids),
      team_name_values: setToCell(folder.team_names),
      roster_reference_count: folder.roster_count,
      folder_list_status: result.list_status,
      folder_http_status: result.http_status,
      folder_entry_count: result.entry_count,
      pdf_entry_count: pdfEntryCount,
      non_pdf_entry_count: result.entries.length - pdfEntryCount,
      folder_error: result.error,
    }
  })
  await fs.writeFile(
    path.join(outDir, 'drive_folder_summary.csv'),
    `${[
      folderSummaryHeaders.join(','),
      ...folderSummaryRows.map((row) => folderSummaryHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const fileInventoryHeaders = [
    'folder_id',
    'folder_url',
    'folder_title',
    'folder_versions_in_roster',
    'cohort_values',
    'team_id_values',
    'team_name_values',
    'roster_reference_count',
    'entry_kind',
    'drive_file_id',
    'file_title',
    'file_view_url',
    'last_modified_label',
    'is_pdf',
    'downloadable_pdf_url',
    'icon_alt',
    'icon_src',
  ]
  const fileInventoryRows = inventoryRows
    .filter((row) => row.row_type === 'folder_entry')
    .map((row) => ({
      folder_id: row.folder_id,
      folder_url: row.folder_url,
      folder_title: row.folder_title,
      folder_versions_in_roster: row.folder_versions_in_roster,
      cohort_values: row.cohort_values,
      team_id_values: row.team_id_values,
      team_name_values: row.team_name_values,
      roster_reference_count: row.roster_reference_count,
      entry_kind: row.entry_kind,
      drive_file_id: row.drive_file_id,
      file_title: row.entry_title,
      file_view_url: row.entry_url,
      last_modified_label: row.last_modified_label,
      is_pdf: row.is_pdf,
      downloadable_pdf_url: row.downloadable_pdf_url,
      icon_alt: row.icon_alt,
      icon_src: row.icon_src,
    }))
  await fs.writeFile(
    path.join(outDir, 'drive_file_inventory.csv'),
    `${[
      fileInventoryHeaders.join(','),
      ...fileInventoryRows.map((row) => fileInventoryHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const pdfInventoryRows = fileInventoryRows.filter((row) => row.is_pdf === '1')
  await fs.writeFile(
    path.join(outDir, 'drive_pdf_inventory.csv'),
    `${[
      fileInventoryHeaders.join(','),
      ...pdfInventoryRows.map((row) => fileInventoryHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const rosterMapHeaders = ['cohort', 'team_id', 'team_name', 'version', 'folder_id', 'folder_url']
  const rosterMapRows = []
  for (const row of rosterRows) {
    for (const version of ['A5', 'A8']) {
      const folderUrl = row[version] || ''
      rosterMapRows.push({
        cohort: row.Cohort,
        team_id: row.ID,
        team_name: row.Team,
        version,
        folder_id: extractDriveFolderId(folderUrl),
        folder_url: folderUrl,
      })
    }
  }

  await fs.writeFile(
    path.join(outDir, 'roster_folder_map.csv'),
    `${[
      rosterMapHeaders.join(','),
      ...rosterMapRows.map((row) => rosterMapHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const summary = {
    roster_source: rosterSource,
    roster_fetch_status: rosterFetchStatus,
    roster_rows: rosterRows.length,
    unique_drive_folders: folders.length,
    listed_folders: inspected.filter((row) => row.list_status === 'listed').length,
    failed_folders: inspected.filter((row) => row.list_status !== 'listed').length,
    total_inventory_rows: inventoryRows.length,
    folder_entry_rows: inventoryRows.filter((row) => row.row_type === 'folder_entry').length,
    pdf_entry_rows: inventoryRows.filter((row) => row.is_pdf === '1').length,
    subfolder_entry_rows: inventoryRows.filter((row) => row.row_type === 'folder_entry' && row.is_subfolder === '1').length,
  }
  await fs.writeFile(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

  console.log('\nDrive roster inventory complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
