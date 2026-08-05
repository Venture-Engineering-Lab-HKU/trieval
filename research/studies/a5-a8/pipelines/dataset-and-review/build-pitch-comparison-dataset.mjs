import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_ROSTER = "_Pitch Decks' URL - Sheet1.csv"
const DEFAULT_TEXT_MANIFEST = 'analysis/pdf-text/manifest.jsonl'
const DEFAULT_VISUAL_MANIFEST = 'analysis/pdf-visuals/manifest.jsonl'
const DEFAULT_OUTPUT_DIR = 'analysis/pitch-comparison'

const STOPWORDS = new Set([
  'and',
  'the',
  'by',
  'co',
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

const SECTION_PATTERNS = {
  problem: /\b(problem|pain point|challenge|unmet need|current solution|friction)\b/i,
  solution: /\b(solution|product|platform|technology|we provide|we offer|our app|our service)\b/i,
  customer: /\b(customer|user|client|target|segment|persona|beneficiar|buyer)\b/i,
  market: /\b(market|tam|sam|som|industry|opportunity|size|growth|cagr)\b/i,
  business_model: /\b(business model|revenue|pricing|subscription|commission|fee|margin|monetization)\b/i,
  traction: /\b(traction|pilot|mou|revenue|sales|customer|user growth|download|partnership|validated)\b/i,
  competition: /\b(competitor|competition|competitive|alternative|differentiation|positioning)\b/i,
  team: /\b(team|founder|co-founder|advisor|experience|background)\b/i,
  financials_ask: /\b(financial|forecast|projection|funding|investment|ask|raise|use of funds)\b/i,
}

function parseArgs(argv) {
  const args = {
    roster: DEFAULT_ROSTER,
    textManifest: DEFAULT_TEXT_MANIFEST,
    visualManifest: DEFAULT_VISUAL_MANIFEST,
    outputDir: DEFAULT_OUTPUT_DIR,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--roster') {
      args.roster = next
      index += 1
    } else if (arg === '--text-manifest') {
      args.textManifest = next
      index += 1
    } else if (arg === '--visual-manifest') {
      args.visualManifest = next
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
  node scripts/build-pitch-comparison-dataset.mjs [options]

Options:
      --roster <csv>            Team roster CSV. Default: ${DEFAULT_ROSTER}
      --text-manifest <jsonl>   Output from extract-pdf-text.mjs. Default: ${DEFAULT_TEXT_MANIFEST}
      --visual-manifest <jsonl> Output from extract-pdf-visuals.mjs. Default: ${DEFAULT_VISUAL_MANIFEST}
      --out <dir>               Output directory. Default: ${DEFAULT_OUTPUT_DIR}
  -h, --help                    Show this help.
`)
}

function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]

    if (inQuotes) {
      if (char === '"' && next === '"') {
        cell += '"'
        index += 1
      } else if (char === '"') {
        inQuotes = false
      } else {
        cell += char
      }
    } else if (char === '"') {
      inQuotes = true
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

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.replace(/\r$/, ''))
    rows.push(row)
  }

  return rows
}

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

async function readJsonl(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf8')
    return content
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

function normalizeName(value) {
  return value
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

function hasA5Tag(norm) {
  return /(^|_)(a5|w5|week5|5)(_before|_|$)/.test(norm) || /202[0-9]ais_w5/.test(norm)
}

function hasA8Tag(norm) {
  return /(^|_)(a8|w8|week8|8)(_before|_|$)/.test(norm)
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

function textStatusScore(status) {
  if (status === 'ok' || status === 'ok_cached') return 12
  if (status === 'low_text' || status === 'low_text_cached') return 2
  if (status === 'failed') return -8
  return 0
}

function scoreDeckForTeam(deck, teamName, targetVersion) {
  const tokens = teamTokens(teamName)
  const stem = normalizeName(path.basename(deck.source_path || '', '.pdf'))
  const compactStem = stem.replace(/_/g, '')
  const compactTeam = compactName(teamName)

  let score = 0
  let hits = 0

  if (compactTeam.length >= 4 && compactStem.includes(compactTeam)) {
    score += 100
  }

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

  score += deckVersionScore(stem, targetVersion)
  score += textStatusScore(deck.text_status)

  return Math.round(score)
}

function classifyMatch(score) {
  if (score >= 90) return 'high'
  if (score >= 55) return 'medium'
  if (score >= 30) return 'low'
  return 'unmatched'
}

function hasVersionTagForTarget(sourcePath, targetVersion) {
  const stem = normalizeName(path.basename(sourcePath || '', '.pdf'))
  return targetVersion === 'A5' ? hasA5Tag(stem) : hasA8Tag(stem)
}

function pickDeck(decks, teamName, targetVersion) {
  const scored = decks
    .map((deck) => ({
      deck,
      score: scoreDeckForTeam(deck, teamName, targetVersion),
    }))
    .sort((left, right) => right.score - left.score)

  const top = scored[0]
  const versionOk = top ? hasVersionTagForTarget(top.deck.source_path, targetVersion) : false

  if (!top || top.score < 30) {
    return {
      deck: null,
      score: top?.score ?? 0,
      confidence: 'unmatched',
      candidates: scored.slice(0, 3).map((entry) => `${entry.score}:${path.basename(entry.deck.source_path)}`).join(' | '),
    }
  }

  return {
    deck: top.deck,
    score: top.score,
    confidence: versionOk ? classifyMatch(top.score) : 'version_missing',
    candidates: scored.slice(0, 3).map((entry) => `${entry.score}:${path.basename(entry.deck.source_path)}`).join(' | '),
  }
}

function sectionPresence(text) {
  const result = {}
  for (const [section, regex] of Object.entries(SECTION_PATTERNS)) {
    result[section] = regex.test(text || '') ? 1 : 0
  }
  return result
}

function sectionAddedRemoved(a5Sections, a8Sections) {
  const added = []
  const removed = []
  for (const section of Object.keys(SECTION_PATTERNS)) {
    if (!a5Sections[section] && a8Sections[section]) added.push(section)
    if (a5Sections[section] && !a8Sections[section]) removed.push(section)
  }
  return { added, removed }
}

async function readText(deck) {
  if (!deck?.text_path) return ''
  try {
    return await fs.readFile(deck.text_path, 'utf8')
  } catch {
    return ''
  }
}

function numberOrBlank(value) {
  if (value === null || value === undefined || value === '') return ''
  const number = Number(value)
  return Number.isFinite(number) ? number : ''
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function delta(left, right) {
  const a = toNumberOrNull(left)
  const b = toNumberOrNull(right)
  if (a === null || b === null) return ''
  return b - a
}

function visualCount(deck) {
  const large = toNumberOrNull(deck?.large_image_count)
  if (large !== null) return large
  const embedded = toNumberOrNull(deck?.embedded_image_count)
  if (embedded !== null) return embedded
  return ''
}

function visualPages(deck) {
  const direct = toNumberOrNull(deck?.visual_pages)
  if (direct !== null) return direct
  const images = toNumberOrNull(deck?.embedded_image_count)
  const pages = toNumberOrNull(deck?.page_count)
  if (images !== null && pages !== null && pages > 0) {
    return Math.min(pages, Math.ceil(images / 2))
  }
  return ''
}

function visualDensity(deck) {
  const images = toNumberOrNull(visualCount(deck))
  const pages = toNumberOrNull(deck?.page_count)
  if (images === null || pages === null || pages <= 0) return ''
  return Number((images / pages).toFixed(2))
}

function visualDirection(value) {
  if (value === '') return ''
  if (value >= 4) return 'major_increase'
  if (value >= 1) return 'increase'
  if (value <= -4) return 'major_decrease'
  if (value <= -1) return 'decrease'
  return 'same'
}

function makeDeckRecords(textRows, visualRows) {
  const visualByPath = new Map(visualRows.map((row) => [row.source_path, row]))
  return textRows.map((textRow) => {
    const visualRow = visualByPath.get(textRow.source_path) || {}
    return {
      source_path: textRow.source_path,
      text_path: textRow.text_path,
      text_status: textRow.status,
      page_count: numberOrBlank(textRow.page_count) || numberOrBlank(visualRow.page_count),
      char_count: numberOrBlank(textRow.char_count),
      word_count: numberOrBlank(textRow.word_count),
      visual_status: visualRow.status || '',
      embedded_image_count: numberOrBlank(visualRow.embedded_image_count),
      large_image_count: numberOrBlank(visualRow.large_image_count),
      visual_pages: numberOrBlank(visualRow.visual_pages),
      table_count: numberOrBlank(visualRow.table_count),
      table_pages: numberOrBlank(visualRow.table_pages),
      image_object_count: numberOrBlank(visualRow.image_object_count),
    }
  })
}

async function main() {
  const cwd = process.cwd()
  const args = parseArgs(process.argv.slice(2))
  const outputDir = path.resolve(cwd, args.outputDir)
  await fs.mkdir(outputDir, { recursive: true })

  const rosterCsv = await fs.readFile(path.resolve(cwd, args.roster), 'utf8')
  const csvRows = parseCsv(rosterCsv)
  const header = csvRows[0]
  const rosterRows = csvRows
    .slice(1)
    .filter((row) => row.length >= 5 && row[0] && row[0] !== 'Cohort')
    .map((row) => Object.fromEntries(header.map((column, index) => [column, row[index] || ''])))

  const textRows = await readJsonl(path.resolve(cwd, args.textManifest))
  const visualRows = await readJsonl(path.resolve(cwd, args.visualManifest))
  const decks = makeDeckRecords(textRows, visualRows)

  const outputRows = []
  const reviewRows = []

  for (const rosterRow of rosterRows) {
    const a5Match = pickDeck(decks, rosterRow.Team, 'A5')
    const a8Match = pickDeck(decks, rosterRow.Team, 'A8')
    const a5 = a5Match.deck
    const a8 = a8Match.deck
    const a5Text = await readText(a5)
    const a8Text = await readText(a8)
    const a5Sections = sectionPresence(a5Text)
    const a8Sections = sectionPresence(a8Text)
    const sectionChanges = sectionAddedRemoved(a5Sections, a8Sections)

    const imageDelta = delta(visualCount(a5), visualCount(a8))
    const visualPageDelta = delta(visualPages(a5), visualPages(a8))
    const tableDelta = delta(a5?.table_count, a8?.table_count)
    const wordDelta = delta(a5?.word_count, a8?.word_count)
    const pageDelta = delta(a5?.page_count, a8?.page_count)

    const needsReview = [
      a5Match.confidence !== 'high',
      a8Match.confidence !== 'high',
      !a5,
      !a8,
      a5?.text_status === 'failed',
      a8?.text_status === 'failed',
      a5?.visual_status === 'failed',
      a8?.visual_status === 'failed',
    ].some(Boolean)

    const row = {
      cohort: rosterRow.Cohort,
      id: rosterRow.ID,
      team: rosterRow.Team,
      a5_pdf: a5?.source_path || '',
      a8_pdf: a8?.source_path || '',
      a5_match_confidence: a5Match.confidence,
      a8_match_confidence: a8Match.confidence,
      a5_match_score: a5Match.score,
      a8_match_score: a8Match.score,
      a5_text_status: a5?.text_status || '',
      a8_text_status: a8?.text_status || '',
      a5_visual_status: a5?.visual_status || '',
      a8_visual_status: a8?.visual_status || '',
      a5_page_count: a5?.page_count || '',
      a8_page_count: a8?.page_count || '',
      page_count_delta: pageDelta,
      a5_word_count: a5?.word_count || '',
      a8_word_count: a8?.word_count || '',
      word_count_delta: wordDelta,
      a5_visual_count_proxy: visualCount(a5),
      a8_visual_count_proxy: visualCount(a8),
      visual_count_delta: imageDelta,
      visual_count_change: visualDirection(imageDelta),
      a5_visual_pages_proxy: visualPages(a5),
      a8_visual_pages_proxy: visualPages(a8),
      visual_pages_delta: visualPageDelta,
      visual_pages_change: visualDirection(visualPageDelta),
      a5_visual_density: visualDensity(a5),
      a8_visual_density: visualDensity(a8),
      visual_density_delta: delta(visualDensity(a5), visualDensity(a8)),
      a5_table_count: a5?.table_count || '',
      a8_table_count: a8?.table_count || '',
      table_count_delta: tableDelta,
      table_count_change: visualDirection(tableDelta),
      sections_added_in_a8: sectionChanges.added.join('; '),
      sections_removed_in_a8: sectionChanges.removed.join('; '),
      needs_manual_review: needsReview ? 1 : 0,
      a5_candidates: a5Match.candidates,
      a8_candidates: a8Match.candidates,
    }

    outputRows.push(row)
    if (needsReview) reviewRows.push(row)
  }

  const headers = Object.keys(outputRows[0] || {})
  const csv = [
    headers.join(','),
    ...outputRows.map((row) => headers.map((headerName) => csvEscape(row[headerName])).join(',')),
  ].join('\n')
  await fs.writeFile(path.join(outputDir, 'comparison_dataset.csv'), `${csv}\n`, 'utf8')

  const reviewCsv = [
    headers.join(','),
    ...reviewRows.map((row) => headers.map((headerName) => csvEscape(row[headerName])).join(',')),
  ].join('\n')
  await fs.writeFile(path.join(outputDir, 'manual_review_queue.csv'), `${reviewCsv}\n`, 'utf8')

  const summary = {
    roster_rows: rosterRows.length,
    deck_files: decks.length,
    rows_needing_manual_review: reviewRows.length,
    high_confidence_a5: outputRows.filter((row) => row.a5_match_confidence === 'high').length,
    high_confidence_a8: outputRows.filter((row) => row.a8_match_confidence === 'high').length,
    visual_increase_rows: outputRows.filter((row) => String(row.visual_count_change).includes('increase')).length,
    visual_decrease_rows: outputRows.filter((row) => String(row.visual_count_change).includes('decrease')).length,
    word_count_increase_rows: outputRows.filter((row) => Number(row.word_count_delta) > 0).length,
    word_count_decrease_rows: outputRows.filter((row) => Number(row.word_count_delta) < 0).length,
  }
  await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')

  console.log('Comparison dataset built.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
