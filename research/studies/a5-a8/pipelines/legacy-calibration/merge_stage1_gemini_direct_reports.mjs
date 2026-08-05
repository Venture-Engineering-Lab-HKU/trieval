#!/usr/bin/env node
import fs from 'fs/promises'
import path from 'path'
import process from 'process'

const BINS = ['0-10', '10-20', '20-30', '30-40', '40-50', '50-60', '60-70', '70-80', '80-90', '90-100']

function parseArgs(argv) {
  const options = { inputs: [], outDir: '' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--input' && next) {
      options.inputs.push(next)
      index += 1
    } else if (arg === '--out-dir' && next) {
      options.outDir = next
      index += 1
    }
  }
  return options
}

function median(values) {
  if (!values.length) return null
  const sorted = [...values].sort((left, right) => left - right)
  const midpoint = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[midpoint] : (sorted[midpoint - 1] + sorted[midpoint]) / 2
}

function stddev(values) {
  if (!values.length) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

function histogram(values) {
  const bins = Object.fromEntries(BINS.map((bin) => [bin, 0]))
  for (const value of values) {
    const index = Math.min(9, Math.floor(Math.max(0, Math.min(100, Number(value))) / 10))
    bins[BINS[index]] += 1
  }
  return bins
}

function panelStats(rows) {
  const groups = new Map()
  for (const row of rows) {
    if (row.error || typeof row.overall_score !== 'number') continue
    const key = `${row.file}::${row.rubric_id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const stats = []
  for (const groupRows of groups.values()) {
    const values = groupRows.map((row) => row.overall_score)
    const rounded = new Set(values.map((value) => Math.round(value / 5) * 5))
    stats.push({
      file: groupRows[0].file,
      team_name: groupRows[0].team_name,
      rubric_name: groupRows[0].rubric_name,
      range: Number((Math.max(...values) - Math.min(...values)).toFixed(1)),
      stddev: Number(stddev(values).toFixed(1)),
      unique_rounded_scores: rounded.size,
    })
  }
  return stats
}

function summarize(rows) {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const values = valid.map((row) => row.overall_score)
  const hist = histogram(values)
  const panels = panelStats(rows)
  return {
    valid_count: valid.length,
    error_count: rows.length - valid.length,
    mean: values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)) : 0,
    median: values.length ? Number(median(values).toFixed(1)) : null,
    min: values.length ? Number(Math.min(...values).toFixed(1)) : null,
    max: values.length ? Number(Math.max(...values).toFixed(1)) : null,
    stddev: Number(stddev(values).toFixed(1)),
    pct_ge_70: values.length ? Number((values.filter((value) => value >= 70).length / values.length * 100).toFixed(1)) : 0,
    pct_ge_80: values.length ? Number((values.filter((value) => value >= 80).length / values.length * 100).toFixed(1)) : 0,
    pct_ge_90: values.length ? Number((values.filter((value) => value >= 90).length / values.length * 100).toFixed(1)) : 0,
    nonzero_bins: Object.values(hist).filter(Boolean).length,
    max_bin_share: values.length ? Number((Math.max(...Object.values(hist)) / values.length * 100).toFixed(1)) : 0,
    mean_panel_range: panels.length ? Number((panels.reduce((sum, panel) => sum + panel.range, 0) / panels.length).toFixed(1)) : 0,
    differentiated_panel_pct: panels.length ? Number((panels.filter((panel) => panel.unique_rounded_scores >= 3).length / panels.length * 100).toFixed(1)) : 0,
    histogram: hist,
    panel_stats: panels,
  }
}

function summarizeBy(rows, field) {
  const groups = new Map()
  for (const row of rows) {
    const key = row[field] || 'Unknown'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.entries()]
    .map(([name, groupRows]) => ({ name, ...summarize(groupRows) }))
    .sort((left, right) => right.mean - left.mean)
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function writeCsv(filePath, rows, fields) {
  const lines = [fields.join(',')]
  for (const row of rows) lines.push(fields.map((field) => csvEscape(row[field])).join(','))
  await fs.writeFile(filePath, `${lines.join('\n')}\n`)
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderDistributionSvg(summary) {
  const width = 1160
  const height = 500
  const margin = { top: 88, right: 40, bottom: 64, left: 60 }
  const plotW = width - margin.left - margin.right
  const plotH = height - margin.top - margin.bottom
  const maxCount = Math.max(1, ...BINS.map((bin) => summary.histogram[bin] || 0))
  const groupW = plotW / BINS.length
  const barW = Math.min(62, groupW - 20)
  const y = (value) => margin.top + plotH - (value / maxCount) * plotH
  const grid = [0, 0.25, 0.5, 0.75, 1].map((tick) => {
    const value = Math.round(maxCount * tick)
    const gy = y(value)
    return `<line x1="${margin.left}" y1="${gy}" x2="${width - margin.right}" y2="${gy}" stroke="#E6E8F0"/><text x="${margin.left - 10}" y="${gy + 4}" text-anchor="end" font-size="12" fill="#667085">${value}</text>`
  }).join('')
  const bars = BINS.map((bin, index) => {
    const value = summary.histogram[bin] || 0
    const bx = margin.left + index * groupW + (groupW - barW) / 2
    const by = y(value)
    const bh = margin.top + plotH - by
    return `<rect x="${bx}" y="${by}" width="${barW}" height="${bh}" rx="3" fill="#2563EB"><title>${bin}: ${value}</title></rect><text x="${bx + barW / 2}" y="${Math.max(by - 8, margin.top - 8)}" text-anchor="middle" font-size="12" fill="#1F2937" font-weight="800">${value}</text>`
  }).join('')
  const labels = BINS.map((bin, index) => `<text x="${margin.left + index * groupW + groupW / 2}" y="${height - 28}" text-anchor="middle" font-size="12" fill="#667085" font-weight="800">${bin}</text>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#FCFCFD"/><rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="14" fill="#FFFFFF" stroke="#D7DBE7"/><text x="60" y="48" font-size="24" fill="#1F2430" font-weight="900">Stage 1 Gemini Direct PDF Score Distribution</text><text x="60" y="70" font-size="13" fill="#667085">10-point score bins across 20 PDF decks, 4 rubrics, and 4 judges.</text>${grid}${bars}<line x1="${margin.left}" y1="${margin.top + plotH}" x2="${width - margin.right}" y2="${margin.top + plotH}" stroke="#D7DBE7"/><line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="#D7DBE7"/>${labels}</svg>`
}

function renderHtml(payload) {
  const summary = payload.summary
  const histRows = BINS.map((bin) => `<tr><td>${bin}</td><td class="num">${summary.histogram[bin]}</td></tr>`).join('')
  const rubricRows = payload.by_rubric.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td class="num">${row.valid_count}</td><td class="num">${row.mean}</td><td class="num">${row.median ?? 'N/A'}</td><td class="num">${row.max ?? 'N/A'}</td><td class="num">${row.pct_ge_70}%</td><td class="num">${row.pct_ge_80}%</td><td class="num">${row.stddev}</td></tr>`).join('')
  const judgeRows = payload.by_judge.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td class="num">${row.valid_count}</td><td class="num">${row.mean}</td><td class="num">${row.median ?? 'N/A'}</td><td class="num">${row.max ?? 'N/A'}</td><td class="num">${row.pct_ge_70}%</td><td class="num">${row.pct_ge_80}%</td><td class="num">${row.stddev}</td></tr>`).join('')
  const topRows = payload.top_scores.map((row) => `<tr><td class="num">${row.overall_score}</td><td>${escapeHtml(row.team_name)}</td><td>${escapeHtml(row.rubric_name)}</td><td>${escapeHtml(row.judge_name)}</td></tr>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Stage 1 Gemini Direct PDF Benchmark</title><style>body{margin:0;background:#fcfcfd;color:#1f2430;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.55}main{max-width:1160px;margin:0 auto;padding:34px 24px 56px}h1{font-size:42px;line-height:1.05;margin:0 0 16px}h2{font-size:24px;margin:32px 0 12px}.eyebrow{font-size:12px;text-transform:uppercase;font-weight:900;color:#0f766e;letter-spacing:.06em;margin-bottom:8px}.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin:18px 0}.card,.panel,.chart{background:#fff;border:1px solid #d7dbe7;border-radius:8px;padding:16px}.metric{font-size:28px;font-weight:900}.label{font-size:11px;text-transform:uppercase;color:#667085;font-weight:900}p{font-size:16px;color:#667085;max-width:920px}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #d7dbe7;border-radius:8px;overflow:hidden;font-size:13px}th{text-align:left;color:#475467;font-size:11px;text-transform:uppercase;border-bottom:1px solid #d7dbe7;padding:10px 8px;background:#f8fafc}td{border-bottom:1px solid #edf1f6;padding:10px 8px}.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800}.chart svg{display:block;width:100%;height:auto}.note{border-left:4px solid #0f766e;background:#ecfdf3;padding:12px 14px;border-radius:4px;color:#344054}@media(max-width:900px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}h1{font-size:34px}}</style></head><body><main><div class="eyebrow">Stage 1 Benchmark</div><h1>Gemini Direct PDF Benchmark</h1><section class="panel"><p><strong>Question:</strong> Does the Gemini-direct PDF judge pipeline produce a healthier score distribution and differentiated judge behavior on a larger sample?</p><p><strong>Sample:</strong> ${payload.pdfs.length} PDF decks, ${payload.rows.length} judge cells, ${payload.model}. This report combines the existing 5-PDF pilot with the 15-PDF Gemini-only expansion.</p></section><section class="grid"><div class="card"><div class="label">Mean</div><div class="metric">${summary.mean}</div></div><div class="card"><div class="label">Max</div><div class="metric">${summary.max}</div></div><div class="card"><div class="label">>=70</div><div class="metric">${summary.pct_ge_70}%</div></div><div class="card"><div class="label">>=80</div><div class="metric">${summary.pct_ge_80}%</div></div><div class="card"><div class="label">Diff Panels</div><div class="metric">${summary.differentiated_panel_pct}%</div></div></section><section><h2>Distribution Graph</h2><div class="chart">${payload.distribution_svg}</div></section><section><h2>Summary</h2><table><thead><tr><th>Valid</th><th>Errors</th><th>Mean</th><th>Median</th><th>Min</th><th>Max</th><th>Stddev</th><th>>=70</th><th>>=80</th><th>Nonzero bins</th><th>Max bin share</th><th>Panel range</th><th>Diff panels</th></tr></thead><tbody><tr><td class="num">${summary.valid_count}</td><td class="num">${summary.error_count}</td><td class="num">${summary.mean}</td><td class="num">${summary.median}</td><td class="num">${summary.min}</td><td class="num">${summary.max}</td><td class="num">${summary.stddev}</td><td class="num">${summary.pct_ge_70}%</td><td class="num">${summary.pct_ge_80}%</td><td class="num">${summary.nonzero_bins}</td><td class="num">${summary.max_bin_share}%</td><td class="num">${summary.mean_panel_range}</td><td class="num">${summary.differentiated_panel_pct}%</td></tr></tbody></table></section><section><h2>10-Point Bin Counts</h2><table><thead><tr><th>Score bin</th><th>Count</th></tr></thead><tbody>${histRows}</tbody></table></section><section><h2>By Rubric</h2><table><thead><tr><th>Rubric</th><th>Valid</th><th>Mean</th><th>Median</th><th>Max</th><th>>=70</th><th>>=80</th><th>Stddev</th></tr></thead><tbody>${rubricRows}</tbody></table></section><section><h2>By Judge</h2><table><thead><tr><th>Judge</th><th>Valid</th><th>Mean</th><th>Median</th><th>Max</th><th>>=70</th><th>>=80</th><th>Stddev</th></tr></thead><tbody>${judgeRows}</tbody></table></section><section><h2>Top Scores</h2><table><thead><tr><th>Score</th><th>Deck</th><th>Rubric</th><th>Judge</th></tr></thead><tbody>${topRows}</tbody></table></section><section><h2>Decision</h2><p class="note">The Stage 1 result supports Gemini direct PDF judging as the primary PDF architecture. It uses the full low-to-high range, has a visible 80-90 band, and keeps panel differentiation high. The remaining engineering issue is reliability: malformed JSON cells should be repaired/retried before this becomes live product behavior.</p></section></main></body></html>`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options.inputs.length || !options.outDir) {
    throw new Error('Usage: --input report_a_results.json --input report_b_results.json --out-dir reports/stage1...')
  }
  const loaded = await Promise.all(options.inputs.map(async (input) => JSON.parse(await fs.readFile(input, 'utf8'))))
  const rows = loaded.flatMap((payload) => payload.review_rows || [])
    .filter((row) => row.pipeline === 'gemini_direct_pdf_judge')
  const pdfMap = new Map()
  for (const payload of loaded) {
    for (const pdf of payload.pdfs || []) pdfMap.set(pdf.relative_path, pdf)
  }
  const summary = summarize(rows)
  const payload = {
    generated_at: new Date().toISOString(),
    source_reports: options.inputs.map((input) => path.resolve(input)),
    model: loaded.map((item) => item.gemini_model).filter(Boolean).join(', '),
    pdfs: [...pdfMap.values()],
    rows,
    summary,
    by_rubric: summarizeBy(rows, 'rubric_name'),
    by_judge: summarizeBy(rows, 'judge_name'),
    top_scores: rows.filter((row) => !row.error && typeof row.overall_score === 'number')
      .sort((left, right) => right.overall_score - left.overall_score)
      .slice(0, 20),
  }
  payload.distribution_svg = renderDistributionSvg(summary)

  const outDir = path.resolve(options.outDir)
  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(path.join(outDir, 'stage1_gemini_direct_20_pdf_results.json'), JSON.stringify(payload, null, 2))
  await writeCsv(path.join(outDir, 'stage1_gemini_direct_20_pdf_scores.csv'), rows, ['pipeline','provider','file','team_name','rubric_id','rubric_name','judge_id','judge_name','overall_score','recommendation','overall_visual_grounding','judge_specific_take','error'])
  await writeCsv(path.join(outDir, 'stage1_gemini_direct_20_pdf_summary.csv'), [{ pipeline: 'gemini_direct_pdf_judge', ...summary }], ['pipeline','valid_count','error_count','mean','median','min','max','stddev','pct_ge_70','pct_ge_80','pct_ge_90','nonzero_bins','max_bin_share','mean_panel_range','differentiated_panel_pct'])
  await fs.writeFile(path.join(outDir, 'stage1_gemini_direct_20_pdf_report.html'), renderHtml(payload))
  console.log(JSON.stringify({ out_dir: outDir, summary }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
