import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_PAIR_PLAN = 'comparison_output/pitch_deck_comparison_output/final_pair_plan.csv'
const DEFAULT_INPUT_DIR = 'working_analysis/vcdeck_analysis/final-pitch-deck-report-gemini-2.5-flash'
const DEFAULT_OUTPUT = 'working_analysis/vcdeck_analysis/final-pitch-deck-report-gemini-2.5-flash/pitch_deck_35_variable_coding_dataset.csv'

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

const CODEBOOK_VARIABLES = [
  'problem_section_added',
  'solution_section_added',
  'customer_section_added',
  'market_section_added',
  'competition_section_added',
  'business_model_section_added',
  'traction_section_added',
  'financials_section_added',
  'problem_section_substantially_revised',
  'solution_section_substantially_revised',
  'customer_section_substantially_revised',
  'market_section_substantially_revised',
  'competition_section_substantially_revised',
  'business_model_section_substantially_revised',
  'traction_section_substantially_revised',
  'team_section_substantially_revised',
  'customer_evidence_added',
  'quantitative_data_added',
  'competitor_comparison_added',
  'value_proposition_substantially_revised',
  'target_customer_narrowed_or_specified',
  'gtm_strategy_added_or_detailed',
  'visual_design_overhauled',
  'stock_photos_or_logos_added',
  'slide_order_reorganized',
  'cover_slide_redesigned',
  'bullet_format_changed_without_content_change',
  'a5_slide_count',
  'a8_slide_count',
  'slides_added_net',
  'slides_with_substantive_new_content',
  'overall_change_magnitude',
  'substantive_change_magnitude',
  'surface_change_magnitude',
  'change_summary',
]

const SECTION_VAR_TO_KEY = {
  problem_section_added: 'problem',
  solution_section_added: 'solution',
  customer_section_added: 'customer',
  market_section_added: 'market',
  competition_section_added: 'competition',
  business_model_section_added: 'business_model',
  traction_section_added: 'traction',
  financials_section_added: 'financials_ask',
  problem_section_substantially_revised: 'problem',
  solution_section_substantially_revised: 'solution',
  customer_section_substantially_revised: 'customer',
  market_section_substantially_revised: 'market',
  competition_section_substantially_revised: 'competition',
  business_model_section_substantially_revised: 'business_model',
  traction_section_substantially_revised: 'traction',
  team_section_substantially_revised: 'team',
}

function parseArgs(argv) {
  const args = {
    pairPlan: DEFAULT_PAIR_PLAN,
    inputDir: DEFAULT_INPUT_DIR,
    output: DEFAULT_OUTPUT,
    limit: null,
    offset: 0,
    includeJustifications: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--pair-plan') {
      args.pairPlan = next
      index += 1
    } else if (arg === '--input-dir') {
      args.inputDir = next
      index += 1
    } else if (arg === '--out') {
      args.output = next
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--offset') {
      args.offset = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--include-justifications') {
      args.includeJustifications = true
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Usage:
  node scripts/build-codebook-coding-dataset.mjs [options]

Options:
      --pair-plan <csv>   Final pair plan CSV. Default: ${DEFAULT_PAIR_PLAN}
      --input-dir <dir>   Analysis output directory containing deck-cache and pair-cache. Default: ${DEFAULT_INPUT_DIR}
      --out <csv>         Output 35-variable coding dataset CSV. Default: ${DEFAULT_OUTPUT}
      --limit <n>         Include only n high-confidence pairs.
      --offset <n>        Skip first n high-confidence pairs.
      --include-justifications Include per-variable justification columns.
`)
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  if (args.limit !== null && (!Number.isInteger(args.limit) || args.limit < 1)) throw new Error('--limit must be a positive integer')
  if (!Number.isInteger(args.offset) || args.offset < 0) throw new Error('--offset must be a non-negative integer')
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

function stableId(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex').slice(0, 16)
}

function deckKey(localPath) {
  return stableId(localPath)
}

function pairKey(row) {
  return stableId(`${row.cohort}|${row.team_id}|${row.team_name}|${row.a5_local_path}|${row.a8_local_path}`)
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function resolveLocalPdfPath(cwd, localPath) {
  const directPath = path.resolve(cwd, localPath)
  if (await pathExists(directPath)) return directPath
  if (String(localPath || '').startsWith('downloads/')) {
    const movedPath = path.resolve(cwd, 'downloads/vcdeck_downloads', String(localPath).slice('downloads/'.length))
    if (await pathExists(movedPath)) return movedPath
  }
  return directPath
}

async function loadJsonIfExists(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'))
  } catch {
    return null
  }
}

function sectionText(deckResult, section) {
  return String(deckResult?.analysis?.section_summaries?.[section] || '').trim()
}

function hasSection(deckResult, section) {
  return sectionText(deckResult, section).length > 0
}

function numberValue(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function textIncludesAny(text, patterns) {
  const haystack = String(text || '').toLowerCase()
  return patterns.some((pattern) => pattern.test(haystack))
}

function containsNumber(text) {
  return /(?:\d[\d,.]*\s*(?:%|baht|thb|usd|m|million|b|billion|k|users?|customers?|revenue|market|tam|sam|som|arpu|gmv|cac|ltv|months?|years?)?)/i.test(String(text || ''))
}

function changedVisualTotal(a5, a8, key) {
  return numberValue(a8?.analysis?.totals?.[key]) - numberValue(a5?.analysis?.totals?.[key])
}

function pagesBySection(deckResult, section) {
  const pages = deckResult?.analysis?.pages || []
  return pages
    .filter((page) => String(page?.likely_section || '') === section)
    .map((page) => page.page_number)
    .filter((value) => value !== undefined && value !== null)
    .slice(0, 5)
    .join('; ')
}

function pagesWithNewContent(a5Result, a8Result) {
  const a5Sections = new Set(SECTION_KEYS.filter((section) => hasSection(a5Result, section)))
  const pages = a8Result?.analysis?.pages || []
  let count = 0
  for (const page of pages) {
    const section = String(page?.likely_section || '')
    const summary = String(page?.page_text_summary || page?.visible_text_excerpt || '').trim()
    if (!summary) continue
    if (!a5Sections.has(section) && SECTION_KEYS.includes(section)) count += 1
  }
  return count
}

function ratingFromChangeLevel(level, fallback) {
  const normalized = String(level || '').toLowerCase()
  if (normalized === 'none') return 1
  if (normalized === 'minor') return 2
  if (normalized === 'moderate') return 3
  if (normalized === 'major') return 4
  return fallback
}

function setAnswer(row, variable, answer, justification) {
  row[`LLM_${variable}`] = answer
  row[`LLM_${variable}_justification`] = justification || ''
}

function directVariable(comparison, variable) {
  const entry = comparison?.analysis?.codebook_variables?.[variable]
  if (!entry || typeof entry !== 'object') return null
  if (entry.answer === undefined || entry.answer === null || entry.answer === '') return null
  return {
    answer: entry.answer ?? '',
    justification: entry.justification || '',
  }
}

function directOnlyVariable(comparison, variable) {
  const entry = comparison?.analysis?.codebook_variables?.[variable]
  if (entry === undefined || entry === null || entry === '') return { answer: '', justification: '' }
  if (typeof entry !== 'object') return { answer: entry, justification: '' }
  return {
    answer: entry.answer ?? '',
    justification: entry.justification || '',
  }
}

function inferVariable(variable, context) {
  const { a5, a8, pair, comparison } = context
  const comp = comparison?.analysis || {}
  const changeSummaries = comp.section_change_summaries || {}

  if (variable.endsWith('_section_added')) {
    const section = SECTION_VAR_TO_KEY[variable]
    const a5Present = hasSection(a5, section)
    const a8Present = hasSection(a8, section)
    const answer = !a5Present && a8Present ? 1 : 0
    return {
      answer,
      justification: answer
        ? `A8 has a ${section} section while A5 does not. A8 evidence pages: ${pagesBySection(a8, section) || 'not specified'}.`
        : `Not coded as added because ${a5Present ? 'A5 already has this section' : 'A8 does not clearly add this section'}.`,
    }
  }

  if (variable.endsWith('_section_substantially_revised')) {
    const section = SECTION_VAR_TO_KEY[variable]
    const a5Present = hasSection(a5, section)
    const a8Present = hasSection(a8, section)
    const change = String(changeSummaries?.[section] || '').trim()
    const answer = a5Present && a8Present && change.length > 0 ? 1 : 0
    return {
      answer,
      justification: answer
        ? change
        : `Not coded as substantially revised because ${!a5Present || !a8Present ? 'the section is not present in both decks' : 'the cached comparison did not identify a substantive change'}.`,
    }
  }

  const combinedChange = [
    comp.overall_change_summary,
    comp.visual_change_summary,
    ...Object.values(changeSummaries),
  ].join(' ')
  const a8Text = [
    a8?.analysis?.deck_text_summary,
    ...Object.values(a8?.analysis?.section_summaries || {}),
  ].join(' ')
  const a5Text = [
    a5?.analysis?.deck_text_summary,
    ...Object.values(a5?.analysis?.section_summaries || {}),
  ].join(' ')

  if (variable === 'customer_evidence_added') {
    const customerChange = changeSummaries.customer || ''
    const evidencePattern = [/interview/, /survey/, /quote/, /validation/, /pilot/, /feedback/, /customer voice/, /tested/, /user testing/]
    const answer = textIncludesAny(`${customerChange} ${a8Text}`, evidencePattern) && !textIncludesAny(a5Text, evidencePattern) ? 1 : 0
    return { answer, justification: answer ? customerChange || 'A8 contains new customer validation evidence not identified in A5.' : 'No clear new customer interviews, survey data, quotes, or validation evidence were identified as added in A8.' }
  }

  if (variable === 'quantitative_data_added') {
    const relevantChange = [changeSummaries.market, changeSummaries.traction, changeSummaries.financials_ask, changeSummaries.business_model, comp.overall_change_summary].join(' ')
    const answer = containsNumber(relevantChange) ? 1 : 0
    return { answer, justification: answer ? relevantChange.slice(0, 500) : 'No clear newly added numerical claims were identified in the cached comparison.' }
  }

  if (variable === 'competitor_comparison_added') {
    const a5Matrices = numberValue(a5?.analysis?.totals?.comparison_matrix_count)
    const a8Matrices = numberValue(a8?.analysis?.totals?.comparison_matrix_count)
    const competitionAdded = !hasSection(a5, 'competition') && hasSection(a8, 'competition')
    const answer = competitionAdded || a8Matrices > a5Matrices ? 1 : 0
    return { answer, justification: answer ? `A8 has competitor comparison evidence; comparison matrices changed from ${a5Matrices} to ${a8Matrices}. ${changeSummaries.competition || ''}` : 'No newly added named-competitor comparison table/chart was identified.' }
  }

  if (variable === 'value_proposition_substantially_revised') {
    const relevantChange = [changeSummaries.problem, changeSummaries.solution, comp.overall_change_summary].join(' ')
    const answer = textIncludesAny(relevantChange, [/value proposition/, /position/, /framing/, /refram/, /expanded/, /shift/, /changed/]) ? 1 : 0
    return { answer, justification: answer ? relevantChange.slice(0, 500) : 'The cached comparison did not clearly identify a substantially revised value proposition.' }
  }

  if (variable === 'target_customer_narrowed_or_specified') {
    const customerChange = [changeSummaries.customer, changeSummaries.market, comp.overall_change_summary].join(' ')
    const answer = textIncludesAny(customerChange, [/target/, /customer/, /segment/, /specific/, /narrow/, /vertical/, /persona/, /beachhead/, /icp/]) ? 1 : 0
    return { answer, justification: answer ? customerChange.slice(0, 500) : 'No clear narrowing or specification of target customer was identified.' }
  }

  if (variable === 'gtm_strategy_added_or_detailed') {
    const gtmChange = [changeSummaries.business_model, changeSummaries.traction, comp.overall_change_summary, a8Text].join(' ')
    const answer = textIncludesAny(gtmChange, [/go-to-market/, /go to market/, /gtm/, /channel/, /sales/, /marketing/, /affiliate/, /launch/, /roadmap/, /acquisition/, /hiring/]) ? 1 : 0
    return { answer, justification: answer ? gtmChange.slice(0, 500) : 'No newly added or detailed go-to-market plan was identified.' }
  }

  if (variable === 'visual_design_overhauled') {
    const answer = textIncludesAny(comp.visual_change_summary || '', [/template/, /color scheme/, /font/, /redesign/, /overhaul/, /different design/]) ? 1 : 0
    return { answer, justification: answer ? comp.visual_change_summary : 'The cached visual comparison reports visual/count changes but does not identify a template, color, font, or overall design overhaul.' }
  }

  if (variable === 'stock_photos_or_logos_added') {
    const photoDelta = changedVisualTotal(a5, a8, 'decorative_photo_count') + changedVisualTotal(a5, a8, 'photo_count')
    const answer = photoDelta > 0 ? 1 : 0
    return { answer, justification: answer ? `Photo/decorative-photo count increased by ${photoDelta}. Manual verification should distinguish stock/decorative photos from substantive product/team evidence.` : 'Photo/decorative-photo counts did not increase.' }
  }

  if (variable === 'slide_order_reorganized') {
    const answer = textIncludesAny(comp.overall_change_summary || '', [/reorder/, /reorgan/i, /moved/, /sequence/, /restructured/]) ? 1 : 0
    return { answer, justification: answer ? comp.overall_change_summary : 'The cached comparison did not identify slide-order reorganization independent of added/removed content.' }
  }

  if (variable === 'cover_slide_redesigned') {
    const a5Cover = (a5?.analysis?.pages || []).find((page) => page.likely_section === 'cover')
    const a8Cover = (a8?.analysis?.pages || []).find((page) => page.likely_section === 'cover')
    const answer = 0
    return { answer, justification: `Cover pages were detected (${a5Cover ? 'A5 yes' : 'A5 no'}, ${a8Cover ? 'A8 yes' : 'A8 no'}), but the cached analysis does not make a reliable visual-redesign judgment for cover slides. Manual verification required if this matters.` }
  }

  if (variable === 'bullet_format_changed_without_content_change') {
    return { answer: 0, justification: 'The cached analysis does not reliably detect format-only paragraph/bullet changes; no format-only change is coded without manual confirmation.' }
  }

  if (variable === 'a5_slide_count') return { answer: pair.a5_page_count, justification: `Direct page count from pair plan: ${pair.a5_page_count}.` }
  if (variable === 'a8_slide_count') return { answer: pair.a8_page_count, justification: `Direct page count from pair plan: ${pair.a8_page_count}.` }
  if (variable === 'slides_added_net') {
    const delta = numberValue(pair.a8_page_count) - numberValue(pair.a5_page_count)
    return { answer: delta, justification: `A8 page count (${pair.a8_page_count}) minus A5 page count (${pair.a5_page_count}).` }
  }
  if (variable === 'slides_with_substantive_new_content') {
    const count = pagesBySection(a8, 'financials_ask') || pagesWithNewContent(a5, a8)
    const derived = pagesWithNewContent(a5, a8)
    return { answer: derived, justification: `Derived from A8 pages assigned to sections not present in A5. This is a first-pass estimate requiring RA verification.` }
  }

  if (variable === 'overall_change_magnitude') {
    const fallback = comp.material_change_level === 'major' ? 4 : 3
    return { answer: ratingFromChangeLevel(comp.material_change_level, fallback), justification: comp.overall_change_summary || `Material change level: ${comp.material_change_level || 'not specified'}.` }
  }

  if (variable === 'substantive_change_magnitude') {
    const added = SECTION_KEYS.filter((section) => !hasSection(a5, section) && hasSection(a8, section)).length
    const revised = SECTION_KEYS.filter((section) => hasSection(a5, section) && hasSection(a8, section) && String(changeSummaries[section] || '').trim()).length
    const score = Math.max(1, Math.min(5, Math.round((added + revised) / 2) + 1))
    return { answer: score, justification: `Derived from ${added} added sections and ${revised} revised section summaries in cached Gemini output.` }
  }

  if (variable === 'surface_change_magnitude') {
    const visualDelta = ['chart_graph_count', 'screenshot_count', 'photo_count', 'decorative_photo_count', 'diagram_flow_count', 'infographic_count', 'text_box_card_count']
      .reduce((sum, key) => sum + Math.abs(changedVisualTotal(a5, a8, key)), 0)
    const score = visualDelta === 0 ? 1 : visualDelta < 5 ? 2 : visualDelta < 15 ? 3 : visualDelta < 30 ? 4 : 5
    return { answer: score, justification: `${comp.visual_change_summary || 'Derived from visual element count changes.'} Total absolute visual-count delta: ${visualDelta}.` }
  }

  if (variable === 'change_summary') {
    return { answer: comp.overall_change_summary || '', justification: 'Taken from cached Gemini pair comparison overall_change_summary.' }
  }

  return { answer: '', justification: '' }
}

async function writeCsv(filePath, headers, rows) {
  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')),
  ].join('\n')
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, `${csv}\n`, 'utf8')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const pairPlanPath = path.resolve(cwd, args.pairPlan)
  const inputDir = path.resolve(cwd, args.inputDir)
  const outputPath = path.resolve(cwd, args.output)
  const pairRows = rowsToObjects(parseCsv(await fs.readFile(pairPlanPath, 'utf8')))
  const readyRows = pairRows
    .filter((row) => row.run_final_analysis === '1')
    .slice(args.offset, args.limit === null ? undefined : args.offset + args.limit)

  const metadataHeaders = [
    'cohort', 'team_id', 'team_name', 'analysis_status', 'model',
    'confidence_overall', 'LLM_handled_well', 'time_spent_minutes',
    'a5_file_title', 'a8_file_title', 'a5_local_path', 'a8_local_path',
    'a5_page_count', 'a8_page_count', 'a5_file_size_bytes', 'a8_file_size_bytes',
    'notes',
  ]
  const answerHeaders = CODEBOOK_VARIABLES
  const justificationHeaders = CODEBOOK_VARIABLES.map((variable) => `${variable}_justification`)
  const headers = args.includeJustifications
    ? [...metadataHeaders, ...answerHeaders, ...justificationHeaders]
    : [...metadataHeaders, ...answerHeaders]

  const rows = []
  for (const pair of readyRows) {
    const a5CachePath = path.join(inputDir, 'deck-cache', `${deckKey(pair.a5_local_path)}.json`)
    const a8CachePath = path.join(inputDir, 'deck-cache', `${deckKey(pair.a8_local_path)}.json`)
    const pairCachePath = path.join(inputDir, 'pair-cache', `${pairKey(pair)}.json`)
    const a5 = await loadJsonIfExists(a5CachePath)
    const a8 = await loadJsonIfExists(a8CachePath)
    const comparison = await loadJsonIfExists(pairCachePath)

    const row = Object.fromEntries(headers.map((header) => [header, '']))
    for (const key of Object.keys(pair)) {
      if (key in row) row[key] = pair[key]
    }

    const a5Resolved = await resolveLocalPdfPath(cwd, pair.a5_local_path)
    const a8Resolved = await resolveLocalPdfPath(cwd, pair.a8_local_path)
    row.a5_resolved_local_path = path.relative(cwd, a5Resolved)
    row.a8_resolved_local_path = path.relative(cwd, a8Resolved)
    row.a5_pdf_exists = await pathExists(a5Resolved) ? 1 : 0
    row.a8_pdf_exists = await pathExists(a8Resolved) ? 1 : 0
    row.a5_file_size_bytes = row.a5_pdf_exists ? (await fs.stat(a5Resolved)).size : ''
    row.a8_file_size_bytes = row.a8_pdf_exists ? (await fs.stat(a8Resolved)).size : ''
    const hasDirectPairCoding = comparison?.status === 'ok' && comparison?.analysis?.codebook_variables
    row.analysis_status = hasDirectPairCoding || (a5?.status === 'ok' && a8?.status === 'ok' && comparison?.status === 'ok') ? 'ok' : 'failed'
    row.model = comparison?.model || a5?.model || a8?.model || ''
    row.confidence_overall = comparison?.analysis?.confidence_overall || ''
    row.LLM_handled_well = comparison?.analysis?.LLM_handled_well || ''
    const totalMs = numberValue(a5?.duration_ms) + numberValue(a8?.duration_ms) + numberValue(comparison?.duration_ms)
    row.time_spent_minutes = totalMs ? Number((totalMs / 60000).toFixed(2)) : ''
    row.notes = [
      hasDirectPairCoding && (a5?.status !== 'ok' || a8?.status !== 'ok') ? 'Direct pair-level repair used because deck-level cache failed.' : '',
      !hasDirectPairCoding && a5?.status !== 'ok' ? `A5 cache status=${a5?.status || 'missing'} ${a5?.error || ''}` : '',
      !hasDirectPairCoding && a8?.status !== 'ok' ? `A8 cache status=${a8?.status || 'missing'} ${a8?.error || ''}` : '',
      comparison?.status !== 'ok' ? `Pair cache status=${comparison?.status || 'missing'} ${comparison?.error || ''}` : '',
    ].filter(Boolean).join(' | ')

    const context = { a5, a8, pair, comparison }
    for (const variable of CODEBOOK_VARIABLES) {
      const coded = row.analysis_status === 'ok'
        ? directOnlyVariable(comparison, variable)
        : { answer: '', justification: 'Not coded because deck or pair analysis failed.' }
      const fallbackForRequiredCounts = ['a5_slide_count', 'a8_slide_count', 'slides_added_net'].includes(variable) && coded.answer === ''
      const finalCoded = fallbackForRequiredCounts ? inferVariable(variable, context) : coded
      row[variable] = finalCoded.answer
      if (args.includeJustifications) row[`${variable}_justification`] = finalCoded.justification
    }

    rows.push(row)
  }

  await writeCsv(outputPath, headers, rows)
  console.log(`Wrote ${rows.length} rows and ${headers.length} columns to ${outputPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
