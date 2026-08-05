import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_ROSTER = "_Pitch Decks' URL - Sheet1.csv"
const DEFAULT_MANIFEST = 'analysis/drive-pdf-downloads/manifest.csv'
const DEFAULT_OUTPUT_DIR = 'analysis/drive-pair-audit'

const STOPWORDS = new Set([
  'and',
  'the',
  'by',
  'co',
  'ltd',
  'limited',
  'company',
  'corp',
  'corporation',
  'team',
  'application',
  'platform',
  'app',
  'technologies',
  'technology',
  'solutions',
  'solution',
  'inc',
  'llc',
])

function parseArgs(argv) {
  const args = {
    roster: DEFAULT_ROSTER,
    manifest: DEFAULT_MANIFEST,
    outputDir: DEFAULT_OUTPUT_DIR,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--roster') {
      args.roster = next
      index += 1
    } else if (arg === '--manifest') {
      args.manifest = next
      index += 1
    } else if (arg === '--out') {
      args.outputDir = next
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
  node scripts/audit-drive-pdf-pairs.mjs [options]

Options:
      --roster <csv>    Team roster CSV. Default: ${DEFAULT_ROSTER}
      --manifest <csv>  Validated download manifest. Default: ${DEFAULT_MANIFEST}
      --out <dir>       Output directory. Default: ${DEFAULT_OUTPUT_DIR}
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

function validRosterRows(rows) {
  return rows.filter((row) => /^\d+$/.test(String(row.Cohort || '')) && String(row.Team || '').trim())
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = Array.isArray(value) ? value.join('; ') : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
}

function compactName(value) {
  return normalizeName(value).replace(/_/g, '')
}

function teamTokens(teamName) {
  return normalizeName(teamName)
    .split('_')
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token))
}

function extractDriveFolderId(url) {
  const match = String(url || '').match(/folders\/([a-zA-Z0-9_-]+)/)
  return match?.[1] || ''
}

function hasA5Tag(norm) {
  return /(^|_)(a5|a05|w5|week5|assignment5|5)(_before|_|$)/.test(norm) || /202[0-9]katalyst_w5/.test(norm)
}

function hasA8Tag(norm) {
  return /(^|_)(a8|a08|w8|week8|assignment8|8)(_before|_|$)/.test(norm)
}

function deckVersionScore(norm, targetVersion) {
  const a5 = hasA5Tag(norm)
  const a8 = hasA8Tag(norm)
  if (targetVersion === 'A5') {
    if (a5) return 45
    if (a8) return -45
  } else {
    if (a8) return 45
    if (a5) return -45
  }
  return 0
}

function idScore(stem, rosterId) {
  const id = String(rosterId || '').replace(/\D/g, '')
  if (!id) return 0
  const plain = String(Number(id))
  const padded2 = plain.padStart(2, '0')
  const padded3 = plain.padStart(3, '0')
  const patterns = [plain, padded2, padded3]
    .filter((value, index, array) => array.indexOf(value) === index)
    .map((value) => new RegExp(`(^|_)${value}(_|$)`))
  return patterns.some((regex) => regex.test(stem)) ? 30 : 0
}

function scoreDeckForRoster(deck, rosterRow, targetVersion) {
  const tokens = teamTokens(rosterRow.Team)
  const stem = normalizeName(path.basename(deck.local_path || deck.file_title || '', '.pdf'))
  const compactStem = stem.replace(/_/g, '')
  const compactTeam = compactName(rosterRow.Team)

  let score = 0
  let hits = 0
  if (compactTeam.length >= 4 && compactStem.includes(compactTeam)) score += 110

  for (const token of tokens) {
    if (stem.includes(token)) {
      hits += 1
      score += Math.min(18, 5 + token.length)
    }
  }

  if (tokens.length > 0) {
    score += (hits / tokens.length) * 30
    if (hits === 0) score -= 25
  }

  score += idScore(stem, rosterRow.ID)
  score += deckVersionScore(stem, targetVersion)
  return Math.round(score)
}

function classifyMatch(score) {
  if (score >= 90) return 'high'
  if (score >= 55) return 'medium'
  if (score >= 30) return 'low'
  return 'unmatched'
}

function candidateLabel(entry) {
  return `${entry.score}:${entry.deck.validation_status}:${entry.deck.file_title}`
}

function pickDeck(candidates, rosterRow, targetVersion) {
  const scored = candidates
    .map((deck) => ({ deck, score: scoreDeckForRoster(deck, rosterRow, targetVersion) }))
    .sort((left, right) => right.score - left.score)

  const topAny = scored[0]
  const validScored = scored.filter((entry) => entry.deck.validation_status === 'valid_pdf')
  const top = validScored[0]
  const invalidTop = scored.find((entry) => entry.deck.validation_status !== 'valid_pdf')

  if (topAny && topAny.deck.validation_status !== 'valid_pdf' && topAny.score >= 30) {
    return {
      deck: topAny.deck,
      score: topAny.score,
      confidence: classifyMatch(topAny.score),
      validation_status: topAny.deck.validation_status,
      candidates: scored.slice(0, 5).map(candidateLabel).join(' | '),
      invalid_candidate: candidateLabel(topAny),
    }
  }

  if (!top || top.score < 30) {
    return {
      deck: null,
      score: top?.score ?? 0,
      confidence: 'unmatched',
      validation_status: '',
      candidates: scored.slice(0, 5).map(candidateLabel).join(' | '),
      invalid_candidate: invalidTop ? candidateLabel(invalidTop) : '',
    }
  }

  return {
    deck: top.deck,
    score: top.score,
    confidence: classifyMatch(top.score),
    validation_status: top.deck.validation_status,
    candidates: scored.slice(0, 5).map(candidateLabel).join(' | '),
    invalid_candidate: invalidTop ? candidateLabel(invalidTop) : '',
  }
}

function readiness(a5Match, a8Match) {
  if (!a5Match.deck || !a8Match.deck) return 'missing_or_unmatched'
  if (a5Match.validation_status !== 'valid_pdf' || a8Match.validation_status !== 'valid_pdf') return 'invalid_pdf'
  if (a5Match.confidence === 'high' && a8Match.confidence === 'high') return 'ready_high_confidence'
  return 'needs_manual_match_review'
}

function buildAuditRows(rosterRows, manifestRows) {
  const byFolder = new Map()
  for (const row of manifestRows) {
    if (!byFolder.has(row.folder_id)) byFolder.set(row.folder_id, [])
    byFolder.get(row.folder_id).push(row)
  }

  return rosterRows.map((rosterRow) => {
    const a5FolderId = extractDriveFolderId(rosterRow.A5)
    const a8FolderId = extractDriveFolderId(rosterRow.A8)
    const a5Match = pickDeck(byFolder.get(a5FolderId) || [], rosterRow, 'A5')
    const a8Match = pickDeck(byFolder.get(a8FolderId) || [], rosterRow, 'A8')
    const status = readiness(a5Match, a8Match)

    return {
      readiness: status,
      cohort: rosterRow.Cohort,
      team_id: rosterRow.ID,
      team_name: rosterRow.Team,
      a5_folder_id: a5FolderId,
      a8_folder_id: a8FolderId,
      a5_file_title: a5Match.deck?.file_title || '',
      a8_file_title: a8Match.deck?.file_title || '',
      a5_local_path: a5Match.deck?.local_path || '',
      a8_local_path: a8Match.deck?.local_path || '',
      a5_page_count: a5Match.deck?.page_count || '',
      a8_page_count: a8Match.deck?.page_count || '',
      a5_match_confidence: a5Match.confidence,
      a8_match_confidence: a8Match.confidence,
      a5_match_score: a5Match.score,
      a8_match_score: a8Match.score,
      a5_validation_status: a5Match.validation_status,
      a8_validation_status: a8Match.validation_status,
      a5_invalid_candidate: a5Match.invalid_candidate,
      a8_invalid_candidate: a8Match.invalid_candidate,
      a5_candidates: a5Match.candidates,
      a8_candidates: a8Match.candidates,
    }
  })
}

async function writeCsv(filePath, rows) {
  const headers = Object.keys(rows[0] || {})
  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n')
  await fs.writeFile(filePath, `${csv}\n`, 'utf8')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const outputDir = path.resolve(cwd, args.outputDir)
  await fs.mkdir(outputDir, { recursive: true })

  const rosterRows = validRosterRows(rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.roster), 'utf8'))))
  const manifestRows = rowsToObjects(parseCsv(await fs.readFile(path.resolve(cwd, args.manifest), 'utf8')))
  const auditRows = buildAuditRows(rosterRows, manifestRows)
  const readyRows = auditRows.filter((row) => row.readiness === 'ready_high_confidence')
  const reviewRows = auditRows.filter((row) => row.readiness !== 'ready_high_confidence')

  await writeCsv(path.join(outputDir, 'pair_audit.csv'), auditRows)
  await writeCsv(path.join(outputDir, 'ready_pairs.csv'), readyRows)
  await writeCsv(path.join(outputDir, 'manual_review_pairs.csv'), reviewRows)

  const summary = {
    roster_rows: rosterRows.length,
    manifest_pdf_rows: manifestRows.length,
    valid_pdf_rows: manifestRows.filter((row) => row.validation_status === 'valid_pdf').length,
    invalid_pdf_rows: manifestRows.filter((row) => row.validation_status !== 'valid_pdf').length,
    ready_high_confidence_pairs: readyRows.length,
    not_ready_pairs: reviewRows.length,
    readiness_counts: Object.fromEntries(
      [...new Set(auditRows.map((row) => row.readiness))]
        .sort()
        .map((status) => [status, auditRows.filter((row) => row.readiness === status).length])
    ),
    a5_confidence_counts: Object.fromEntries(
      [...new Set(auditRows.map((row) => row.a5_match_confidence))]
        .sort()
        .map((status) => [status, auditRows.filter((row) => row.a5_match_confidence === status).length])
    ),
    a8_confidence_counts: Object.fromEntries(
      [...new Set(auditRows.map((row) => row.a8_match_confidence))]
        .sort()
        .map((status) => [status, auditRows.filter((row) => row.a8_match_confidence === status).length])
    ),
  }
  await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

  console.log('Drive PDF pair audit complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
