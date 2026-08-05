#!/usr/bin/env node
import fs from 'fs/promises'
import path from 'path'
import process from 'process'

const MONOREPO_ROOT = path.resolve(import.meta.dirname, '../../../../..')
const ROOT = process.env.TRIEVAL_LEGACY_REPORTS
  ? path.resolve(process.env.TRIEVAL_LEGACY_REPORTS)
  : path.join(MONOREPO_ROOT, 'data', 'raw', 'a5-a8', 'reports')
const INPUTS = [
  {
    provider: 'OpenAI',
    model: 'gpt-4o-mini',
    path: path.join(ROOT, 'calibrated_pipeline_openai_benchmark_2026-06-29/calibrated_pipeline_benchmark_results.json'),
  },
  {
    provider: 'DeepSeek',
    model: 'deepseek-chat',
    path: path.join(ROOT, 'calibrated_pipeline_deepseek_benchmark_2026-06-29/calibrated_pipeline_benchmark_results.json'),
  },
]
const GROQ_REFERENCE = path.join(ROOT, 'calibrated_pipeline_benchmark_2026-06-29/calibrated_pipeline_benchmark_results.json')
const OUT_DIR = path.join(ROOT, 'provider_pipeline_comparison_2026-06-29')
const ASSET_DIR = path.join(OUT_DIR, 'assets')

const BINS = ['0-10', '10-20', '20-30', '30-40', '40-50', '50-60', '60-70', '70-80', '80-90', '90-100']
const COLORS = {
  'OpenAI current': '#5477C4',
  'OpenAI calibrated': '#CC6F47',
  'DeepSeek current': '#71B436',
  'DeepSeek calibrated': '#BD569B',
  'Groq historical current': '#7A828F',
}
const TOKENS = {
  surface: '#FCFCFD',
  panel: '#FFFFFF',
  ink: '#1F2430',
  muted: '#6F768A',
  grid: '#E6E8F0',
  axis: '#D7DBE7',
}

function html(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function fmt(value, suffix = '') {
  if (value === null || value === undefined || Number.isNaN(value)) return 'N/A'
  return `${value}${suffix}`
}

function summaryRow(provider, model, pipeline, summary) {
  return {
    label: `${provider} ${pipeline}`,
    provider,
    model,
    pipeline,
    valid_count: summary.valid_count ?? summary.count ?? 0,
    error_count: summary.error_count ?? 0,
    mean: summary.mean ?? null,
    median: summary.median ?? null,
    max: summary.max ?? null,
    pct_ge_70: summary.pct_ge_70 ?? 0,
    pct_ge_80: summary.pct_ge_80 ?? 0,
    pct_ge_90: summary.pct_ge_90 ?? 0,
    mean_panel_range: summary.mean_panel_range ?? 0,
    differentiated_panel_pct: summary.differentiated_panel_pct ?? 0,
    histogram: summary.histogram ?? Object.fromEntries(BINS.map((bin) => [bin, 0])),
  }
}

async function loadRows() {
  const rows = []
  for (const input of INPUTS) {
    const payload = JSON.parse(await fs.readFile(input.path, 'utf8'))
    rows.push(summaryRow(input.provider, input.model, 'current', payload.comparison.current.summary))
    rows.push(summaryRow(input.provider, input.model, 'calibrated', payload.comparison.calibrated.summary))
  }
  let groq = null
  try {
    const payload = JSON.parse(await fs.readFile(GROQ_REFERENCE, 'utf8'))
    groq = summaryRow('Groq', payload.model || 'openai/gpt-oss-120b', 'historical current', payload.comparison.current.summary)
  } catch {
    groq = null
  }
  return { rows, groq }
}

function legend(labels, x, y) {
  return labels.map((label, index) => {
    const lx = x + index * 210
    return `<g><rect x="${lx}" y="${y}" width="16" height="12" rx="2" fill="${COLORS[label]}"/><text x="${lx + 22}" y="${y + 11}" font-size="13" fill="${TOKENS.muted}" font-weight="700">${html(label)}</text></g>`
  }).join('')
}

function header(title, subtitle, width) {
  return `<text x="44" y="42" font-size="24" font-weight="800" fill="${TOKENS.ink}">${html(title)}</text><text x="44" y="68" font-size="14" fill="${TOKENS.muted}">${html(subtitle)}</text><line x1="44" y1="88" x2="${width - 44}" y2="88" stroke="${TOKENS.axis}"/>`
}

function distributionSvg(rows) {
  const width = 1220
  const height = 620
  const margin = { top: 124, right: 40, bottom: 70, left: 70 }
  const plotW = width - margin.left - margin.right
  const plotH = height - margin.top - margin.bottom
  const labels = rows.map((row) => row.label)
  const maxCount = Math.max(1, ...rows.flatMap((row) => BINS.map((bin) => row.histogram[bin] || 0)))
  const groupW = plotW / BINS.length
  const barW = Math.min(20, groupW / labels.length - 3)
  const y = (value) => margin.top + plotH - (value / maxCount) * plotH
  const x = (binIndex, rowIndex) => margin.left + binIndex * groupW + (groupW - barW * labels.length) / 2 + rowIndex * barW
  const grid = [0, 0.25, 0.5, 0.75, 1].map((tick) => {
    const value = Math.round(maxCount * tick)
    const gy = y(value)
    return `<line x1="${margin.left}" y1="${gy}" x2="${width - margin.right}" y2="${gy}" stroke="${TOKENS.grid}"/><text x="${margin.left - 12}" y="${gy + 4}" text-anchor="end" font-size="12" fill="${TOKENS.muted}">${value}</text>`
  }).join('')
  const bars = BINS.map((bin, binIndex) => rows.map((row, rowIndex) => {
    const value = row.histogram[bin] || 0
    const bh = Math.max(0, margin.top + plotH - y(value))
    const bx = x(binIndex, rowIndex)
    const by = y(value)
    return `<rect x="${bx}" y="${by}" width="${barW - 2}" height="${bh}" rx="2" fill="${COLORS[row.label]}"><title>${html(row.label)} ${bin}: ${value}</title></rect>`
  }).join('')).join('')
  const xLabels = BINS.map((bin, index) => `<text x="${margin.left + index * groupW + groupW / 2}" y="${height - 34}" text-anchor="middle" font-size="12" fill="${TOKENS.muted}" font-weight="700">${bin}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Score distribution by 10 point bins"><rect width="100%" height="100%" fill="${TOKENS.surface}"/><rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="16" fill="${TOKENS.panel}" stroke="${TOKENS.axis}"/>${header('Score distribution by 10-point bins', 'Five pitch samples x four rubrics x four judges. Bars show count of valid judge scores in each score band.', width)}${legend(labels, 44, 96)}${grid}${bars}<line x1="${margin.left}" y1="${margin.top + plotH}" x2="${width - margin.right}" y2="${margin.top + plotH}" stroke="${TOKENS.axis}"/><line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="${TOKENS.axis}"/>${xLabels}<text x="${width / 2}" y="${height - 10}" text-anchor="middle" font-size="12" fill="${TOKENS.muted}">Score bin</text><text x="20" y="${margin.top + plotH / 2}" transform="rotate(-90 20 ${margin.top + plotH / 2})" text-anchor="middle" font-size="12" fill="${TOKENS.muted}">Count</text></svg>`
}

function metricSvg(rows, metrics, title, subtitle, fileLabel) {
  const width = 1220
  const height = 560
  const margin = { top: 134, right: 44, bottom: 84, left: 76 }
  const plotW = width - margin.left - margin.right
  const plotH = height - margin.top - margin.bottom
  const labels = rows.map((row) => row.label)
  const maxValue = Math.max(1, ...rows.flatMap((row) => metrics.map((metric) => row[metric.key] || 0)))
  const groupW = plotW / metrics.length
  const barW = Math.min(54, groupW / labels.length - 10)
  const y = (value) => margin.top + plotH - (value / maxValue) * plotH
  const x = (metricIndex, rowIndex) => margin.left + metricIndex * groupW + (groupW - barW * labels.length) / 2 + rowIndex * barW
  const grid = [0, 0.25, 0.5, 0.75, 1].map((tick) => {
    const value = Math.round(maxValue * tick)
    const gy = y(value)
    return `<line x1="${margin.left}" y1="${gy}" x2="${width - margin.right}" y2="${gy}" stroke="${TOKENS.grid}"/><text x="${margin.left - 12}" y="${gy + 4}" text-anchor="end" font-size="12" fill="${TOKENS.muted}">${value}</text>`
  }).join('')
  const bars = metrics.map((metric, metricIndex) => rows.map((row, rowIndex) => {
    const value = row[metric.key] || 0
    const bh = Math.max(0, margin.top + plotH - y(value))
    const bx = x(metricIndex, rowIndex)
    const by = y(value)
    const label = metric.suffix ? `${value}%` : String(value)
    return `<g><rect x="${bx}" y="${by}" width="${barW}" height="${bh}" rx="3" fill="${COLORS[row.label]}"><title>${html(row.label)} ${metric.label}: ${label}</title></rect><text x="${bx + barW / 2}" y="${Math.max(by - 6, margin.top - 2)}" text-anchor="middle" font-size="11" fill="${TOKENS.ink}" font-weight="700">${label}</text></g>`
  }).join('')).join('')
  const xLabels = metrics.map((metric, index) => `<text x="${margin.left + index * groupW + groupW / 2}" y="${height - 42}" text-anchor="middle" font-size="13" fill="${TOKENS.muted}" font-weight="800">${html(metric.label)}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${html(fileLabel)}"><rect width="100%" height="100%" fill="${TOKENS.surface}"/><rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="16" fill="${TOKENS.panel}" stroke="${TOKENS.axis}"/>${header(title, subtitle, width)}${legend(labels, 44, 96)}${grid}${bars}<line x1="${margin.left}" y1="${margin.top + plotH}" x2="${width - margin.right}" y2="${margin.top + plotH}" stroke="${TOKENS.axis}"/><line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="${TOKENS.axis}"/>${xLabels}</svg>`
}

function tableRows(rows) {
  return rows.map((row) => `<tr><td>${html(row.provider)}</td><td>${html(row.model)}</td><td>${html(row.pipeline)}</td><td class="num">${fmt(row.valid_count)}</td><td class="num">${fmt(row.error_count)}</td><td class="num">${fmt(row.mean)}</td><td class="num">${fmt(row.median)}</td><td class="num">${fmt(row.max)}</td><td class="num">${fmt(row.pct_ge_70, '%')}</td><td class="num">${fmt(row.pct_ge_80, '%')}</td><td class="num">${fmt(row.mean_panel_range)}</td><td class="num">${fmt(row.differentiated_panel_pct, '%')}</td></tr>`).join('')
}

function histogramRows(rows) {
  return BINS.map((bin) => `<tr><td>${bin}</td>${rows.map((row) => `<td class="num">${row.histogram[bin] || 0}</td>`).join('')}</tr>`).join('')
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function writeCsv(filePath, rows) {
  const fields = ['provider', 'model', 'pipeline', 'valid_count', 'error_count', 'mean', 'median', 'max', 'pct_ge_70', 'pct_ge_80', 'pct_ge_90', 'mean_panel_range', 'differentiated_panel_pct']
  const lines = [fields.join(',')]
  for (const row of rows) lines.push(fields.map((field) => csvEscape(row[field])).join(','))
  await fs.writeFile(filePath, `${lines.join('\n')}\n`)
}

async function screenshotCharts(chartHtml, charts) {
  const { chromium } = await import('playwright')
  const sourcePath = path.join(ASSET_DIR, 'chart_source.html')
  await fs.writeFile(sourcePath, chartHtml)
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1300, height: 720 }, deviceScaleFactor: 2 })
    await page.goto(`file://${sourcePath}`)
    for (const chart of charts) {
      await page.locator(`#${chart.id}`).screenshot({ path: chart.path })
    }
  } finally {
    await browser.close()
  }
}

function buildChartHtml(charts) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:${TOKENS.surface};font-family:Inter,Arial,sans-serif}.chart{width:1220px;margin:0 0 24px}</style></head><body>${charts.map((chart) => `<section id="${chart.id}" class="chart">${chart.svg}</section>`).join('')}</body></html>`
}

function buildReport(rows, groq, chartImages) {
  const openAiCurrent = rows.find((row) => row.label === 'OpenAI current')
  const openAiCalibrated = rows.find((row) => row.label === 'OpenAI calibrated')
  const deepSeekCurrent = rows.find((row) => row.label === 'DeepSeek current')
  const deepSeekCalibrated = rows.find((row) => row.label === 'DeepSeek calibrated')
  const generated = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
  const groqNote = groq
    ? `<p class="muted">Historical Groq reference from the earlier blocked folder: mean ${fmt(groq.mean)}, max ${fmt(groq.max)}, &gt;=80 ${fmt(groq.pct_ge_80, '%')}. Groq could not be rerun in this pass because the provider returned 403 access denied after a wait/retry.</p>`
    : ''
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Provider Comparison for Judge Evaluation</title>
  <style>
    :root{--ink:#1f2430;--muted:#667085;--border:#d7dbe7;--panel:#fff;--surface:#fcfcfd;--blue:#5477c4;--orange:#cc6f47;--olive:#71b436;--pink:#bd569b}
    body{margin:0;background:var(--surface);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.55}
    main{max-width:1180px;margin:0 auto;padding:34px 24px 56px}
    h1{font-size:42px;line-height:1.05;margin:0 0 18px;letter-spacing:0}
    h2{font-size:24px;margin:34px 0 12px;letter-spacing:0}
    h3{font-size:17px;margin:22px 0 8px;letter-spacing:0}
    p{font-size:16px;color:var(--muted);max-width:930px}
    .eyebrow{font-size:12px;text-transform:uppercase;font-weight:900;letter-spacing:.06em;color:#0f766e;margin-bottom:8px}
    .summary{background:#fff;border:1px solid var(--border);border-radius:8px;padding:18px 20px;margin:18px 0}
    .summary ul{margin:0;padding-left:20px}
    .summary li{margin:9px 0;color:#344054}
    .cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:20px 0}
    .card{background:#fff;border:1px solid var(--border);border-radius:8px;padding:15px;min-height:104px}
    .label{font-size:12px;text-transform:uppercase;color:var(--muted);font-weight:900}
    .metric{font-size:32px;font-weight:900;margin-top:6px}
    .good{color:#027a48}.bad{color:#b42318}.warn{color:#b54708}
    figure{margin:22px 0;background:#fff;border:1px solid var(--border);border-radius:8px;padding:12px}
    figure img{display:block;width:100%;height:auto;border-radius:6px}
    figcaption{font-size:13px;color:var(--muted);margin:10px 4px 0}
    table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--border);border-radius:8px;overflow:hidden;font-size:14px}
    th{text-align:left;color:#475467;font-size:12px;text-transform:uppercase;border-bottom:1px solid var(--border);padding:10px 9px;background:#f8fafc}
    td{border-bottom:1px solid #edf1f6;padding:10px 9px;vertical-align:top}
    .num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800}
    .muted{color:var(--muted)}
    .note{border-left:4px solid #b42318;background:#fff1f0;padding:12px 14px;border-radius:4px;color:#344054}
    .ok{border-left-color:#027a48;background:#ecfdf3}
    @media(max-width:860px){.cards{grid-template-columns:1fr 1fr}h1{font-size:34px}}
    @media(max-width:560px){.cards{grid-template-columns:1fr}main{padding:24px 16px}h1{font-size:30px}}
  </style>
</head>
<body>
<main>
  <div class="eyebrow">Stage 1 provider bakeoff</div>
  <h1>Provider Comparison for Judge Evaluation</h1>

  <section>
    <h2>Executive Summary</h2>
    <div class="summary">
      <ul>
        <li><strong>OpenAI current/direct is the only run that fixes the upper-tail problem.</strong> It reached mean ${fmt(openAiCurrent.mean)}, max ${fmt(openAiCurrent.max)}, ${fmt(openAiCurrent.pct_ge_70, '%')} scores at 70+, and ${fmt(openAiCurrent.pct_ge_80, '%')} scores at 80+ across 80 valid judge calls.</li>
        <li><strong>The calibrated anchor pipeline failed on both providers.</strong> OpenAI calibrated topped out at ${fmt(openAiCalibrated.max)} with 0% at 70+; DeepSeek calibrated topped out at ${fmt(deepSeekCalibrated.max)} with 0% at 70+ and ${fmt(deepSeekCalibrated.error_count)} malformed-output errors.</li>
        <li><strong>DeepSeek differentiates judges but remains too strict.</strong> Its current/direct run had ${fmt(deepSeekCurrent.differentiated_panel_pct, '%')} differentiated panels, but mean ${fmt(deepSeekCurrent.mean)}, max ${fmt(deepSeekCurrent.max)}, and 0% at 80+.</li>
        <li><strong>Recommendation: do not move the calibrated algorithm to Stage 2.</strong> The next Stage 1 test should use OpenAI current/direct as the candidate and retest version sensitivity on before/after decks before any UI page is built.</li>
      </ul>
    </div>
  </section>

  <section class="cards" aria-label="headline metrics">
    <div class="card"><div class="label">Best candidate</div><div class="metric good">OpenAI current</div></div>
    <div class="card"><div class="label">OpenAI current 80+</div><div class="metric good">${fmt(openAiCurrent.pct_ge_80, '%')}</div></div>
    <div class="card"><div class="label">OpenAI calibrated 80+</div><div class="metric bad">${fmt(openAiCalibrated.pct_ge_80, '%')}</div></div>
    <div class="card"><div class="label">DeepSeek calibrated errors</div><div class="metric bad">${fmt(deepSeekCalibrated.error_count)}</div></div>
  </section>

  <section>
    <h2>OpenAI current is the only healthy score distribution</h2>
    <p><strong>The distribution evidence is clear:</strong> OpenAI current/direct uses the 70-90 range while the calibrated variants collapse into low bins. This is not threshold tuning; it is the model and prompt path changing the score behavior.</p>
    <figure>
      <img src="${html(chartImages.distribution)}" alt="Score distribution by 10-point bins for OpenAI and DeepSeek current and calibrated pipelines">
      <figcaption>Same five pitch samples, four rubrics, and four judges. The OpenAI current/direct run is the only one with a visible upper tail above 80.</figcaption>
    </figure>
  </section>

  <section>
    <h2>The calibrated anchor algorithm is not ready</h2>
    <p><strong>Calibration made the scoring stricter, not better.</strong> On OpenAI, the same model could produce 80+ scores in current/direct mode, but the calibrated anchor path had max ${fmt(openAiCalibrated.max)} and mean ${fmt(openAiCalibrated.mean)}. On DeepSeek, calibrated scoring was lower and less reliable.</p>
    <figure>
      <img src="${html(chartImages.health)}" alt="Percent of scores above 70 and 80 plus judge differentiation percentage by provider and pipeline">
      <figcaption>Upper-tail and judge-differentiation metrics. OpenAI current is materially better on score range; DeepSeek current differentiates judges but still lacks an 80+ tail.</figcaption>
    </figure>
  </section>

  <section>
    <h2>Provider behavior is a real product decision</h2>
    <p><strong>The earlier Groq result was not universal.</strong> OpenAI current/direct produced a much healthier range than both DeepSeek current and the historical Groq run. This means judge quality cannot be validated only by prompt text; provider/model selection must be part of the evaluation product.</p>
    <figure>
      <img src="${html(chartImages.level)}" alt="Mean and max score by provider and pipeline">
      <figcaption>Mean and max score by provider/pipeline. OpenAI current/direct is the only tested configuration that reaches the 80-90 band.</figcaption>
    </figure>
    ${groqNote}
  </section>

  <section>
    <h2>Audit Table</h2>
    <table>
      <thead><tr><th>Provider</th><th>Model</th><th>Pipeline</th><th>Valid</th><th>Errors</th><th>Mean</th><th>Median</th><th>Max</th><th>&gt;=70</th><th>&gt;=80</th><th>Panel range</th><th>Diff panels</th></tr></thead>
      <tbody>${tableRows(rows)}</tbody>
    </table>
  </section>

  <section>
    <h2>10-Point Bin Counts</h2>
    <table>
      <thead><tr><th>Score bin</th>${rows.map((row) => `<th>${html(row.label)}</th>`).join('')}</tr></thead>
      <tbody>${histogramRows(rows)}</tbody>
    </table>
  </section>

  <section>
    <h2>Recommended Next Steps</h2>
    <div class="summary">
      <ol>
        <li><strong>Do not build the temporary upload UI for the calibrated anchor algorithm.</strong> It failed Stage 1 on both providers.</li>
        <li><strong>Run the before/after version-sensitivity benchmark on OpenAI current/direct.</strong> This specifically tests whether improved deck versions receive higher scores without judge memory.</li>
        <li><strong>Only after version sensitivity passes, build the temporary manual test page.</strong> The page should expose provider, model, rubric, judge profile, score distribution, and raw judge rationales.</li>
        <li><strong>Keep DeepSeek as a secondary reference only.</strong> It is useful for strictness comparison, but current results are too low and calibrated output had JSON reliability failures.</li>
      </ol>
    </div>
  </section>

  <section>
    <h2>Caveats and Assumptions</h2>
    <p class="note">This benchmark used five selected pitch-deck text samples, four rubrics, and four judges. It proves provider/pipeline differences, but it does not yet prove before/after version sensitivity. Groq could not be rerun because the provider returned 403 access denied after retry.</p>
    <p class="muted">Generated ${html(generated)}. Source result JSON files are preserved beside the provider benchmark reports.</p>
  </section>
</main>
</body>
</html>`
}

async function main() {
  const skipPng = process.argv.includes('--skip-png')
  const { rows, groq } = await loadRows()
  await fs.mkdir(ASSET_DIR, { recursive: true })
  const charts = [
    {
      key: 'distribution',
      id: 'score-distribution',
      path: path.join(ASSET_DIR, 'score_distribution.png'),
      svg: distributionSvg(rows),
    },
    {
      key: 'health',
      id: 'score-health',
      path: path.join(ASSET_DIR, 'score_health_metrics.png'),
      svg: metricSvg(rows, [
        { key: 'pct_ge_70', label: '>=70', suffix: true },
        { key: 'pct_ge_80', label: '>=80', suffix: true },
        { key: 'differentiated_panel_pct', label: 'Diff panels', suffix: true },
      ], 'Upper-tail and judge differentiation', 'Percent metrics use the same 0-100 scale. Higher is better for this diagnostic.', 'upper tail and differentiation metrics'),
    },
    {
      key: 'level',
      id: 'score-level',
      path: path.join(ASSET_DIR, 'score_level_metrics.png'),
      svg: metricSvg(rows, [
        { key: 'mean', label: 'Mean score', suffix: false },
        { key: 'median', label: 'Median score', suffix: false },
        { key: 'max', label: 'Max score', suffix: false },
      ], 'Score level by provider and pipeline', 'Mean, median, and max scores on the same five-sample benchmark.', 'score level metrics'),
    },
  ]

  await Promise.all(charts.map((chart) => fs.writeFile(chart.path.replace(/\.png$/, '.svg'), chart.svg)))
  let chartImages = Object.fromEntries(charts.map((chart) => [chart.key, path.relative(OUT_DIR, chart.path)]))
  try {
    if (skipPng) throw new Error('PNG rendering skipped by --skip-png')
    await screenshotCharts(buildChartHtml(charts), charts)
  } catch (error) {
    chartImages = Object.fromEntries(charts.map((chart) => [chart.key, path.relative(OUT_DIR, chart.path.replace(/\.png$/, '.svg'))]))
    console.error(`PNG screenshot failed; report will reference SVG charts instead. ${error.message}`)
  }

  const htmlOut = buildReport(rows, groq, chartImages)
  await fs.writeFile(path.join(OUT_DIR, 'provider_pipeline_comparison_report.html'), htmlOut)
  await fs.writeFile(path.join(OUT_DIR, 'provider_pipeline_comparison_summary.json'), JSON.stringify({ generated_at: new Date().toISOString(), rows, groq_reference: groq }, null, 2))
  await writeCsv(path.join(OUT_DIR, 'provider_pipeline_comparison_metrics.csv'), rows)
  console.log(JSON.stringify({ out_dir: OUT_DIR, report: path.join(OUT_DIR, 'provider_pipeline_comparison_report.html') }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
