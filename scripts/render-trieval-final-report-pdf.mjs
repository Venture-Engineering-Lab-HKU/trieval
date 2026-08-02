#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const INPUT_PATH = path.resolve(
  process.argv[2] || 'reports/trieval-experiment/final-report/trieval-findings.md',
)
const OUTPUT_PATH = path.resolve(
  process.argv[3] || 'output/pdf/trieval-findings.pdf',
)
const TEMP_DIR = path.resolve('tmp/pdfs')
const TEMP_HTML = path.join(TEMP_DIR, 'trieval-findings.html')
const TEMP_PDF = path.join(TEMP_DIR, 'trieval-findings-unstamped.pdf')
const CHROMIUM_PROFILE = path.join(TEMP_DIR, 'chromium-profile')
const CHROMIUM_PATH =
  '/Users/harsimran/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell'

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function normalizeForPdf(value) {
  return value
    .replaceAll('\u2011', '-')
    .replaceAll('\u2012', '-')
    .replaceAll('\u2013', '-')
    .replaceAll('\u2014', ' - ')
    .replaceAll('\u2212', '-')
    .replaceAll('\u00d7', 'x')
}

function inlineMarkdown(value) {
  let html = escapeHtml(normalizeForPdf(value))
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  html = html.replace(/(^|[\s(])\*([^*]+)\*(?=$|[\s).,])/g, '$1<em>$2</em>')
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>')
  return html
}

function tableHtml(lines) {
  const rows = lines.map((line) =>
    line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())
  )
  const [header, , ...body] = rows
  return `<div class="table-wrap"><table data-columns="${header.length}">
    <thead><tr>${header.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join('')}</tr></thead>
    <tbody>${body.map((row) =>
      `<tr>${row.map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join('')}</tr>`
    ).join('')}</tbody>
  </table></div>`
}

function markdownToHtml(markdown) {
  const lines = markdown.split('\n')
  const html = []
  let paragraph = []
  let listType = null
  let sectionOpen = false

  const flushParagraph = () => {
    if (!paragraph.length) return
    const text = paragraph.join(' ')
    const className = /^\*\*(Decision|Operational interpretation|What this establishes)\./.test(text)
      ? ' class="callout"'
      : ''
    html.push(`<p${className}>${inlineMarkdown(text)}</p>`)
    paragraph = []
  }

  const closeList = () => {
    if (!listType) return
    html.push(`</${listType}>`)
    listType = null
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.startsWith('|')) {
      flushParagraph()
      closeList()
      const tableLines = []
      while (index < lines.length && lines[index].startsWith('|')) {
        tableLines.push(lines[index])
        index += 1
      }
      index -= 1
      html.push(tableHtml(tableLines))
      continue
    }
    if (line.startsWith('# ')) {
      flushParagraph()
      closeList()
      html.push(`<h1>${inlineMarkdown(line.slice(2))}</h1>`)
      continue
    }
    if (line.startsWith('## ')) {
      flushParagraph()
      closeList()
      if (sectionOpen) html.push('</section>')
      const title = line.slice(3)
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
      const className = title === 'Executive Summary' ? ' executive-summary' : ''
      html.push(`<section class="report-section${className} section-${slug}"><h2>${inlineMarkdown(title)}</h2>`)
      sectionOpen = true
      continue
    }
    const image = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (image) {
      flushParagraph()
      closeList()
      const imagePath = path.resolve(path.dirname(INPUT_PATH), image[2])
      const figureClass = path.basename(image[2], path.extname(image[2]))
      html.push(`<figure class="${escapeHtml(figureClass)}"><img src="${pathToFileURL(imagePath).href}" alt="${escapeHtml(image[1])}"></figure>`)
      continue
    }
    const blockquote = line.match(/^>\s+(.+)$/)
    if (blockquote) {
      flushParagraph()
      closeList()
      html.push(`<div class="bottom-line">${inlineMarkdown(blockquote[1])}</div>`)
      continue
    }
    const unordered = line.match(/^- (.+)$/)
    const ordered = line.match(/^\d+\. (.+)$/)
    if (unordered || ordered) {
      flushParagraph()
      const nextType = unordered ? 'ul' : 'ol'
      if (listType !== nextType) {
        closeList()
        html.push(`<${nextType}>`)
        listType = nextType
      }
      html.push(`<li>${inlineMarkdown((unordered || ordered)[1])}</li>`)
      continue
    }
    if (!line.trim()) {
      flushParagraph()
      closeList()
      continue
    }
    paragraph.push(line.trim())
  }
  flushParagraph()
  closeList()
  if (sectionOpen) html.push('</section>')
  return html.join('\n')
}

function documentHtml(body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>What Drives TriEval Pitch-Deck Scores</title>
  <style>
    :root {
      --ink: #0d0d0d;
      --muted: #5d5d5d;
      --line: #eeeeee;
      --blue: #084a83;
      --positive: #00752b;
      --negative: #c22525;
    }
    * { box-sizing: border-box; }
    @page {
      size: Letter portrait;
      margin: 28pt 26pt 30pt;
    }
    html { font-size: 10.4pt; }
    body {
      margin: 0;
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      line-height: 1.46;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    h1 {
      margin: 2pt 0 18pt;
      color: var(--ink);
      font-size: 21pt;
      font-weight: 500;
      line-height: 1.2;
      letter-spacing: -0.3pt;
      border-bottom: 1pt solid var(--line);
      padding-bottom: 13pt;
    }
    h2 {
      margin: 17pt 0 8pt;
      color: var(--ink);
      font-size: 16pt;
      font-weight: 500;
      line-height: 1.25;
      break-after: avoid;
    }
    p { margin: 0 0 9pt; break-inside: avoid; }
    strong { color: var(--ink); font-weight: 700; }
    em { color: var(--muted); }
    code {
      font-family: "SFMono-Regular", Consolas, monospace;
      font-size: 0.9em;
      background: var(--panel);
      padding: 1pt 3pt;
      border-radius: 2pt;
    }
    ul, ol {
      margin: 4pt 0 11pt 20pt;
      padding: 0;
    }
    li {
      margin: 0 0 4pt;
      padding-left: 1pt;
      break-inside: avoid;
    }
    .executive-summary {
      background: transparent;
      border: 0;
      border-radius: 0;
      padding: 0;
      margin: 0;
      break-inside: auto;
    }
    .executive-summary h2 {
      margin-top: 0;
    }
    .executive-summary li { margin-bottom: 4pt; }
    .callout {
      background: var(--panel);
      border-left: 4pt solid var(--accent);
      padding: 7pt 9pt;
      margin: 8pt 0 10pt;
      break-inside: avoid;
    }
    .bottom-line {
      margin: 10pt 0 14pt;
      padding: 0;
      color: var(--ink);
      background: transparent;
      border-radius: 0;
      font-size: 10.4pt;
      font-weight: 600;
      line-height: 1.46;
      break-inside: avoid;
    }
    .bottom-line strong { color: var(--ink); }
    figure {
      margin: 10pt 0 14pt;
      padding: 0;
      background: transparent;
      border: 0;
      border-radius: 0;
      break-inside: avoid;
      page-break-inside: avoid;
      text-align: center;
    }
    figure img {
      display: block;
      width: 100%;
      max-height: 300pt;
      object-fit: contain;
    }
    figure.interpretation-pipeline img { max-height: 255pt; }
    figure.factor-rubric-heatmap img { max-height: 310pt; }
    figure.evidence-traces img { max-height: 320pt; }
    .table-wrap {
      margin: 7pt 0 9pt;
      break-inside: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: auto;
      font-size: 7.7pt;
      line-height: 1.25;
    }
    table[data-columns="8"] { font-size: 6.8pt; }
    table[data-columns="5"] { font-size: 7.5pt; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th {
      background: var(--ink);
      color: white;
      font-weight: 700;
      text-align: left;
      vertical-align: bottom;
      border: 0.6pt solid #253b5a;
      padding: 4.5pt 5pt;
    }
    td {
      vertical-align: top;
      border: 0.6pt solid var(--line);
      padding: 4.2pt 5pt;
      overflow-wrap: anywhere;
    }
    tbody tr:nth-child(even) td { background: #f7f9fb; }
    td:not(:first-child) { font-variant-numeric: tabular-nums; }
    .report-section { break-inside: auto; }
    @media print {
      h1, h2, h3 { break-after: avoid; }
      p { orphans: 3; widows: 3; }
      figure { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>${body}</body>
</html>`
}

async function main() {
  const markdown = await fs.readFile(INPUT_PATH, 'utf8')
  const html = documentHtml(markdownToHtml(markdown))
  await fs.mkdir(TEMP_DIR, { recursive: true })
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true })
  await fs.writeFile(TEMP_HTML, html, 'utf8')

  await fs.rm(CHROMIUM_PROFILE, { recursive: true, force: true })
  await fs.rm(TEMP_PDF, { force: true })
  await execFileAsync(CHROMIUM_PATH, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-default-apps',
    '--no-first-run',
    '--run-all-compositor-stages-before-draw',
    '--no-pdf-header-footer',
    `--user-data-dir=${CHROMIUM_PROFILE}`,
    `--print-to-pdf=${TEMP_PDF}`,
    pathToFileURL(TEMP_HTML).href,
  ], { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 })
  await execFileAsync('.trieval-venv/bin/python', [
    'scripts/stamp-trieval-final-report-pdf.py',
    TEMP_PDF,
    OUTPUT_PATH,
  ], { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 })
  process.stdout.write(`${OUTPUT_PATH}\n`)
}

await main()
