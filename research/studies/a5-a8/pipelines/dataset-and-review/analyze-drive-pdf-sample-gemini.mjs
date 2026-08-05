import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

const DEFAULT_MANIFEST = 'analysis/drive-pdf-downloads/manifest.csv'
const DEFAULT_OUTPUT_DIR = 'analysis/gemini-pdf-sample-v2'
const DEFAULT_LIMIT = 5
const DEFAULT_MODEL = process.env.GEMINI_VISION_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash'

function parseArgs(argv) {
  const args = {
    manifest: DEFAULT_MANIFEST,
    outputDir: DEFAULT_OUTPUT_DIR,
    limit: DEFAULT_LIMIT,
    model: DEFAULT_MODEL,
    maxPages: 40,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--manifest') {
      args.manifest = next
      index += 1
    } else if (arg === '--out') {
      args.outputDir = next
      index += 1
    } else if (arg === '--limit') {
      args.limit = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--model') {
      args.model = next
      index += 1
    } else if (arg === '--max-pages') {
      args.maxPages = Number.parseInt(next, 10)
      index += 1
    } else if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (!Number.isInteger(args.limit) || args.limit < 1) throw new Error('--limit must be a positive integer')
  if (!Number.isInteger(args.maxPages) || args.maxPages < 1) throw new Error('--max-pages must be a positive integer')
  return args
}

function printHelp() {
  console.log(`
Usage:
  node scripts/analyze-drive-pdf-sample-gemini.mjs [options]

Options:
      --manifest <csv>    Validated PDF manifest. Default: ${DEFAULT_MANIFEST}
      --out <dir>         Output directory. Default: ${DEFAULT_OUTPUT_DIR}
      --limit <n>         Number of PDFs to test. Default: ${DEFAULT_LIMIT}
      --model <model>     Gemini model. Default: GEMINI_VISION_MODEL, GEMINI_MODEL, or gemini-3.5-flash
      --max-pages <n>     Prefer sample PDFs at or below this page count. Default: 40
  -h, --help              Show this help.
`)
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath)
    return true
  } catch {
    return false
  }
}

async function loadLocalEnv(cwd) {
  for (const fileName of ['.env.local', '.env']) {
    const envPath = path.join(cwd, fileName)
    if (!await pathExists(envPath)) continue
    const text = await fs.readFile(envPath, 'utf8')
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const equalsIndex = line.indexOf('=')
      if (equalsIndex <= 0) continue
      const key = line.slice(0, equalsIndex).trim()
      let value = line.slice(equalsIndex + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      if (key && process.env[key] === undefined) process.env[key] = value
    }
  }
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

function csvEscape(value) {
  if (value === null || value === undefined) return ''
  const text = Array.isArray(value) ? value.join('; ') : String(value)
  if (!/[",\n\r]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

function selectSampleRows(rows, limit, maxPages) {
  const validRows = rows
    .filter((row) => row.validation_status === 'valid_pdf' && row.local_path)
    .map((row) => ({ ...row, page_count_number: Number(row.page_count || 0) }))
    .filter((row) => row.page_count_number > 1 && row.page_count_number <= maxPages)

  const selected = []
  const usedFolders = new Set()
  for (const row of validRows) {
    if (selected.length >= limit) break
    if (usedFolders.has(row.folder_title)) continue
    selected.push(row)
    usedFolders.add(row.folder_title)
  }

  for (const row of validRows) {
    if (selected.length >= limit) break
    if (!selected.some((existing) => existing.local_path === row.local_path)) selected.push(row)
  }

  return selected
}

async function uploadPdfFile(pdfBytes, displayName, apiKey) {
  const boundary = `----GeminiBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const enc = new TextEncoder()
  const preamble = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
  )
  const postamble = enc.encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(preamble.length + pdfBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(pdfBytes, preamble.length)
  body.set(postamble, preamble.length + pdfBytes.length)

  const response = await fetch(`https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
      'X-Goog-Upload-Protocol': 'multipart',
    },
    body,
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`Gemini upload failed: ${payload?.error?.message || response.status}`)
  }
  const file = payload?.file
  if (!file?.uri || !file?.name) throw new Error('Gemini upload returned no file reference')
  return { uri: file.uri, name: file.name, state: file.state || 'PROCESSING' }
}

async function waitForFileActive(fileName, apiKey) {
  const delays = [1000, 2000, 3000, 3000, 5000, 5000, 5000, 5000]
  for (const delay of delays) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`)
    if (!response.ok) continue
    const payload = await response.json().catch(() => null)
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName, apiKey) {
  await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`, {
    method: 'DELETE',
  }).catch(() => undefined)
}

function extractTextFromGeminiPayload(payload) {
  return payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim() || ''
}

function parseJsonFromText(text) {
  try {
    return JSON.parse(text)
  } catch {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('Gemini returned non-JSON content')
    return JSON.parse(match[0])
  }
}

function analysisPrompt(row) {
  const expectedPageCount = Number(row.page_count || 0)
  return `You are coding a startup pitch deck for a research dataset.

Use only visible content from the PDF. Do not infer from outside knowledge.
The PDF validation manifest says this deck has ${expectedPageCount} pages. In the "pages" array, include exactly one object for every page from 1 through ${expectedPageCount}. Do not skip pages.

Primary rule: use conservative, non-overlapping counts. If an object is ambiguous, count 0 for that object and explain the uncertainty in ambiguity_note. Do not create or return figure_count.

Return strictly valid JSON in this exact shape:
{
  "file_title": ${JSON.stringify(row.file_title)},
  "folder_title": ${JSON.stringify(row.folder_title)},
  "detected_startup_name": "string or Unknown",
  "page_count_observed": 0,
  "pitch_sections_present": ["problem", "solution", "customer", "market", "business_model", "traction", "competition", "team", "financials_ask"],
  "text_extraction": {
    "overall_readability": "low/medium/high",
    "estimated_total_words": 0,
    "ocr_risk": "short note about unreadable or image-heavy text"
  },
  "deck_text_summary": "4-6 sentence factual summary of the deck's pitch content",
  "section_summaries": {
    "problem": "summary or empty string",
    "solution": "summary or empty string",
    "customer": "summary or empty string",
    "market": "summary or empty string",
    "business_model": "summary or empty string",
    "traction": "summary or empty string",
    "competition": "summary or empty string",
    "team": "summary or empty string",
    "financials_ask": "summary or empty string"
  },
  "totals": {
    "data_table_count": 0,
    "comparison_matrix_count": 0,
    "chart_graph_count": 0,
    "screenshot_count": 0,
    "photo_count": 0,
    "decorative_photo_count": 0,
    "diagram_flow_count": 0,
    "infographic_count": 0,
    "text_box_card_count": 0,
    "visual_heavy_page_count": 0,
    "text_heavy_page_count": 0
  },
  "pages": [
    {
      "page_number": 1,
      "likely_section": "cover/problem/solution/customer/market/business_model/traction/competition/team/financials_ask/appendix/contact/unknown",
      "primary_layout": "text_only/text_heavy/mixed_visual/data_display/product_demo/photo_led/process_diagram/cards_grid/cover/contact/unknown",
      "data_table_count": 0,
      "comparison_matrix_count": 0,
      "chart_graph_count": 0,
      "screenshot_count": 0,
      "photo_count": 0,
      "decorative_photo_count": 0,
      "diagram_flow_count": 0,
      "infographic_count": 0,
      "text_box_card_count": 0,
      "logo_usage": "none/startup_logo_only/competitor_or_partner_logos/many_logos/unclear",
      "icon_density": "none/low/medium/high/unclear",
      "readable_text_quality": "none/low/medium/high",
      "word_count_estimate": 0,
      "text_density": "low/medium/high",
      "visual_density": "low/medium/high",
      "confidence": "low/medium/high",
      "visible_text_excerpt": "important visible text snippets, max 400 characters",
      "page_text_summary": "1-2 sentence factual summary of the page",
      "key_claims": ["short claim strings"],
      "evidence": "short factual note naming what was counted",
      "ambiguity_note": "short note or empty string"
    }
  ],
  "confidence": "low/medium/high",
  "manual_review_flags": ["string"],
  "counting_notes": "short note about ambiguous counts"
}

Counting definitions:
- data_table_count: count only true structured tables with at least 2 rows and 2 columns, repeated cells or clear row/column headings. Exclude persona cards, pricing cards, bullet columns, icon grids, and unlabeled text boxes.
- comparison_matrix_count: count 2x2 positioning maps, competitive landscape grids, competitor feature matrices, and quadrant maps. Keep this separate from data_table_count.
- chart_graph_count: count quantitative bar, line, pie, area, scatter, funnel, financial, traction, market-size, or forecast charts. Exclude standalone large numbers and non-quantitative diagrams.
- screenshot_count: count product, app, website, dashboard, prototype, or UI screenshots. Exclude photos of people using devices.
- photo_count: count substantive photographic images such as team headshots, product photos, customer photos, or location photos. Exclude decorative backgrounds.
- decorative_photo_count: count stock/ambience/background photos that do not provide evidence about product, team, customer, or market.
- diagram_flow_count: count process flows, customer journeys, architecture maps, relationship diagrams, and system maps. Exclude quantitative charts.
- infographic_count: count composed visual explanations where layout, icons, numbers, and text work together as one explanatory visual. Exclude single charts, simple tables, screenshots, or normal slide layouts.
- text_box_card_count: count deliberate bounded content cards such as persona cards, quote boxes, pricing tier cards, feature cards, or problem/benefit cards. Exclude normal paragraph areas and table cells.
- logo_usage: categorical only; do not exact count logos.
- icon_density: categorical only; do not exact count icons.
- readable_text_quality: high if most text is readable; medium if some text is small/blurred; low if only titles or fragments are readable; none if no readable text.
- word_count_estimate: approximate visible word count on the page. Count headings, labels, bullets, and readable table text. Use 0 only when no text is visible/readable.
- visible_text_excerpt: do not transcribe the full page when dense. Include the most important visible headings, labels, or claims up to 400 characters.
- page_text_summary: summarize what the page says, not what it looks like.
- key_claims: capture the main claims, numbers, or assertions on the page as short strings. Use an empty array if there are no substantive claims.

Use strict inclusion rules. False positives are worse than under-counting in this pilot.`
}

async function analyzePdf(row, options) {
  const startedAt = performance.now()
  const pdfPath = path.resolve(options.cwd, row.local_path)
  const pdfBytes = new Uint8Array(await fs.readFile(pdfPath))
  const uploaded = await uploadPdfFile(pdfBytes, row.file_title, options.apiKey)
  try {
    if (uploaded.state !== 'ACTIVE') await waitForFileActive(uploaded.name, options.apiKey)

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent?key=${options.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  file_data: {
                    mime_type: 'application/pdf',
                    file_uri: uploaded.uri,
                  },
                },
                { text: analysisPrompt(row) },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        }),
      }
    )

    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      throw new Error(`Gemini analysis failed: ${payload?.error?.message || response.status}`)
    }
    const responseText = extractTextFromGeminiPayload(payload)
    const parsed = parseJsonFromText(responseText)
    return {
      status: 'ok',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      source: row,
      analysis: parsed,
      error: '',
    }
  } catch (error) {
    return {
      status: 'failed',
      model: options.model,
      duration_ms: Math.round(performance.now() - startedAt),
      source: row,
      analysis: null,
      error: error instanceof Error ? error.message : String(error),
    }
  } finally {
    void deleteGeminiFile(uploaded.name, options.apiKey)
  }
}

async function analyzePdfWithRetries(row, options) {
  const maxAttempts = options.maxAttempts || 2
  let lastResult = null
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = await analyzePdf(row, options)
    if (result.status === 'ok') return result
    lastResult = result
    if (attempt < maxAttempts) {
      console.log(`  retrying after failure: ${result.error}`)
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  }
  return lastResult
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  await loadLocalEnv(cwd)
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY in .env.local or shell environment')

  const manifestPath = path.resolve(cwd, args.manifest)
  const outputDir = path.resolve(cwd, args.outputDir)
  await fs.mkdir(outputDir, { recursive: true })

  const rows = rowsToObjects(parseCsv(await fs.readFile(manifestPath, 'utf8')))
  const sampleRows = selectSampleRows(rows, args.limit, args.maxPages)
  if (sampleRows.length < args.limit) {
    throw new Error(`Only selected ${sampleRows.length} sample PDF(s); expected ${args.limit}`)
  }

  console.log(`Gemini model: ${args.model}`)
  console.log(`Sample PDFs: ${sampleRows.length}`)
  for (const row of sampleRows) {
    console.log(`- ${row.folder_title}: ${row.file_title} (${row.page_count} pages)`)
  }

  const results = []
  for (let index = 0; index < sampleRows.length; index += 1) {
    const row = sampleRows[index]
    console.log(`[${index + 1}/${sampleRows.length}] analyzing ${row.file_title}`)
    results.push(await analyzePdfWithRetries(row, { cwd, apiKey, model: args.model, maxAttempts: 2 }))
  }

  await fs.writeFile(
    path.join(outputDir, 'sample_results.jsonl'),
    `${results.map((result) => JSON.stringify(result)).join('\n')}\n`,
    'utf8'
  )
  await fs.writeFile(path.join(outputDir, 'sample_results.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8')

  const testedHeaders = [
    'status',
    'folder_title',
    'file_title',
    'local_path',
    'page_count',
    'model',
    'duration_ms',
    'detected_startup_name',
    'confidence',
    'overall_readability',
    'estimated_total_words',
    'ocr_risk',
    'data_table_count',
    'comparison_matrix_count',
    'chart_graph_count',
    'screenshot_count',
    'photo_count',
    'decorative_photo_count',
    'diagram_flow_count',
    'infographic_count',
    'text_box_card_count',
    'visual_heavy_page_count',
    'text_heavy_page_count',
    'deck_text_summary',
    'problem_summary',
    'solution_summary',
    'customer_summary',
    'market_summary',
    'business_model_summary',
    'traction_summary',
    'competition_summary',
    'team_summary',
    'financials_ask_summary',
    'manual_review_flags',
    'counting_notes',
    'error',
  ]
  const testedRows = results.map((result) => {
    const totals = result.analysis?.totals || {}
    const textExtraction = result.analysis?.text_extraction || {}
    const sectionSummaries = result.analysis?.section_summaries || {}
    return {
      status: result.status,
      folder_title: result.source.folder_title,
      file_title: result.source.file_title,
      local_path: result.source.local_path,
      page_count: result.source.page_count,
      model: result.model,
      duration_ms: result.duration_ms,
      detected_startup_name: result.analysis?.detected_startup_name || '',
      confidence: result.analysis?.confidence || '',
      overall_readability: textExtraction.overall_readability ?? '',
      estimated_total_words: textExtraction.estimated_total_words ?? '',
      ocr_risk: textExtraction.ocr_risk ?? '',
      data_table_count: totals.data_table_count ?? '',
      comparison_matrix_count: totals.comparison_matrix_count ?? '',
      chart_graph_count: totals.chart_graph_count ?? '',
      screenshot_count: totals.screenshot_count ?? '',
      photo_count: totals.photo_count ?? '',
      decorative_photo_count: totals.decorative_photo_count ?? '',
      diagram_flow_count: totals.diagram_flow_count ?? '',
      infographic_count: totals.infographic_count ?? '',
      text_box_card_count: totals.text_box_card_count ?? '',
      visual_heavy_page_count: totals.visual_heavy_page_count ?? '',
      text_heavy_page_count: totals.text_heavy_page_count ?? '',
      deck_text_summary: result.analysis?.deck_text_summary || '',
      problem_summary: sectionSummaries.problem ?? '',
      solution_summary: sectionSummaries.solution ?? '',
      customer_summary: sectionSummaries.customer ?? '',
      market_summary: sectionSummaries.market ?? '',
      business_model_summary: sectionSummaries.business_model ?? '',
      traction_summary: sectionSummaries.traction ?? '',
      competition_summary: sectionSummaries.competition ?? '',
      team_summary: sectionSummaries.team ?? '',
      financials_ask_summary: sectionSummaries.financials_ask ?? '',
      manual_review_flags: result.analysis?.manual_review_flags || '',
      counting_notes: result.analysis?.counting_notes || '',
      error: result.error,
    }
  })
  await fs.writeFile(
    path.join(outputDir, 'tested_pdfs.csv'),
    `${[
      testedHeaders.join(','),
      ...testedRows.map((row) => testedHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const pageHeaders = [
    'status',
    'folder_title',
    'file_title',
    'local_path',
    'model',
    'deck_confidence',
    'page_number',
    'likely_section',
    'primary_layout',
    'data_table_count',
    'comparison_matrix_count',
    'chart_graph_count',
    'screenshot_count',
    'photo_count',
    'decorative_photo_count',
    'diagram_flow_count',
    'infographic_count',
    'text_box_card_count',
    'logo_usage',
    'icon_density',
    'readable_text_quality',
    'word_count_estimate',
    'text_density',
    'visual_density',
    'page_confidence',
    'visible_text_excerpt',
    'page_text_summary',
    'key_claims',
    'evidence',
    'ambiguity_note',
    'error',
  ]
  const pageRows = []
  for (const result of results) {
    const pages = Array.isArray(result.analysis?.pages) ? result.analysis.pages : []
    if (pages.length === 0) {
      pageRows.push({
        status: result.status,
        folder_title: result.source.folder_title,
        file_title: result.source.file_title,
        local_path: result.source.local_path,
        model: result.model,
        deck_confidence: result.analysis?.confidence || '',
        page_number: '',
        likely_section: '',
        primary_layout: '',
        data_table_count: '',
        comparison_matrix_count: '',
        chart_graph_count: '',
        screenshot_count: '',
        photo_count: '',
        decorative_photo_count: '',
        diagram_flow_count: '',
        infographic_count: '',
        text_box_card_count: '',
        logo_usage: '',
        icon_density: '',
        readable_text_quality: '',
        word_count_estimate: '',
        text_density: '',
        visual_density: '',
        page_confidence: '',
        visible_text_excerpt: '',
        page_text_summary: '',
        key_claims: '',
        evidence: '',
        ambiguity_note: '',
        error: result.error || 'no page rows returned',
      })
      continue
    }

    for (const page of pages) {
      pageRows.push({
        status: result.status,
        folder_title: result.source.folder_title,
        file_title: result.source.file_title,
        local_path: result.source.local_path,
        model: result.model,
        deck_confidence: result.analysis?.confidence || '',
        page_number: page.page_number ?? '',
        likely_section: page.likely_section ?? '',
        primary_layout: page.primary_layout ?? '',
        data_table_count: page.data_table_count ?? '',
        comparison_matrix_count: page.comparison_matrix_count ?? '',
        chart_graph_count: page.chart_graph_count ?? '',
        screenshot_count: page.screenshot_count ?? '',
        photo_count: page.photo_count ?? '',
        decorative_photo_count: page.decorative_photo_count ?? '',
        diagram_flow_count: page.diagram_flow_count ?? '',
        infographic_count: page.infographic_count ?? '',
        text_box_card_count: page.text_box_card_count ?? '',
        logo_usage: page.logo_usage ?? '',
        icon_density: page.icon_density ?? '',
        readable_text_quality: page.readable_text_quality ?? '',
        word_count_estimate: page.word_count_estimate ?? '',
        text_density: page.text_density ?? '',
        visual_density: page.visual_density ?? '',
        page_confidence: page.confidence ?? '',
        visible_text_excerpt: page.visible_text_excerpt ?? '',
        page_text_summary: page.page_text_summary ?? '',
        key_claims: page.key_claims ?? '',
        evidence: page.evidence ?? '',
        ambiguity_note: page.ambiguity_note ?? '',
        error: result.error,
      })
    }
  }
  await fs.writeFile(
    path.join(outputDir, 'page_results.csv'),
    `${[
      pageHeaders.join(','),
      ...pageRows.map((row) => pageHeaders.map((header) => csvEscape(row[header])).join(',')),
    ].join('\n')}\n`,
    'utf8'
  )

  const summary = {
    model: args.model,
    tested_pdf_count: results.length,
    success_count: results.filter((result) => result.status === 'ok').length,
    failed_count: results.filter((result) => result.status !== 'ok').length,
    output_dir: path.relative(cwd, outputDir),
  }
  await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log('\nGemini sample analysis complete.')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
