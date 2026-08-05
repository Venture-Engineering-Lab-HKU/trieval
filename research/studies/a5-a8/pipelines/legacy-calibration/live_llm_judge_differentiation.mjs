#!/usr/bin/env node
import fs from 'fs/promises'
import path from 'path'
import process from 'process'
import Groq from 'groq-sdk'

const RUBRICS = [
  {
    id: 'investor_readiness',
    name: 'Investor Readiness',
    purpose: 'Would an investor understand the opportunity, proof, business model, team, and ask?',
    criteria: [
      { id: 'market_scale', name: 'Market scale', weight: 18, description: 'Market size, segment clarity, beachhead, why this can be venture-scale.' },
      { id: 'traction_validation', name: 'Traction / validation', weight: 24, description: 'Revenue, pilots, customers, LOIs, growth, retention, or demand proof.' },
      { id: 'business_model', name: 'Business model', weight: 18, description: 'Pricing, monetization, margins, sales model, and commercial logic.' },
      { id: 'team_execution', name: 'Team execution', weight: 16, description: 'Founder-market fit, team capability, relevant experience, execution credibility.' },
      { id: 'fundraising_ask', name: 'Fundraising ask', weight: 14, description: 'Round, use of funds, milestones, and financing logic.' },
      { id: 'moat_competition', name: 'Moat / competition', weight: 10, description: 'Competitive differentiation, defensibility, IP, data advantage, switching costs.' },
    ],
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    purpose: 'Does the deck prove demand with metrics, customers, pilots, revenue, or repeatable validation?',
    criteria: [
      { id: 'quant_metrics', name: 'Quantified metrics', weight: 22, description: 'Specific numbers, financial metrics, usage, conversion, growth, TAM/SAM/SOM.' },
      { id: 'customer_validation', name: 'Customer validation', weight: 24, description: 'Named or specific customer, user, pilot, LOI, waitlist, feedback, or case-study evidence.' },
      { id: 'commercial_proof', name: 'Commercial proof', weight: 20, description: 'Revenue, paid contracts, pricing, margin, sales pipeline, or unit economics.' },
      { id: 'experiment_proof', name: 'Experiment proof', weight: 18, description: 'MVP, prototype, trials, tests, retention, conversion, or validated learning.' },
      { id: 'repeatability', name: 'Repeatability', weight: 16, description: 'Repeatable GTM, channels, partnerships, distribution, and scalable customer acquisition.' },
    ],
  },
  {
    id: 'narrative_emotion',
    name: 'Narrative & Emotion',
    purpose: 'Does the deck make the problem emotionally legible while still sounding confident and clear?',
    criteria: [
      { id: 'pain_urgency', name: 'Pain and urgency', weight: 22, description: 'Clear problem, pain, urgency, stakes, or cost of inaction.' },
      { id: 'customer_empathy', name: 'Customer empathy', weight: 18, description: 'Specific user/customer understanding and lived problem clarity.' },
      { id: 'story_flow', name: 'Story flow', weight: 20, description: 'Coherent arc from problem to solution, market, proof, team, and ask.' },
      { id: 'confidence', name: 'Investor confidence', weight: 20, description: 'Credible tone, proof-backed confidence, traction narrative, and readiness.' },
      { id: 'clarity', name: 'Clarity', weight: 20, description: 'Plain explanation of what the product is, who it is for, and why it matters.' },
    ],
  },
  {
    id: 'risk_execution',
    name: 'Risk & Execution',
    purpose: 'Does the team show how it will execute, reduce risk, and defend the business?',
    criteria: [
      { id: 'gtm', name: 'Go-to-market', weight: 24, description: 'Sales channels, acquisition, launch motion, partnerships, and GTM sequence.' },
      { id: 'milestones', name: 'Milestones', weight: 18, description: 'Roadmap, timeline, use of funds, next milestones, and sequencing.' },
      { id: 'feasibility', name: 'Operational feasibility', weight: 18, description: 'Technical, product, regulatory, supply, or delivery feasibility.' },
      { id: 'risk_mitigation', name: 'Risk mitigation', weight: 22, description: 'Named risks, mitigation plan, compliance, privacy, IP, regulatory or clinical risk.' },
      { id: 'defensibility', name: 'Defensibility', weight: 18, description: 'Moat, proprietary tech/data, differentiation, advantage, and durability.' },
    ],
  },
]

const JUDGES = [
  {
    id: 'LIVE_EARLY_VISION',
    name: 'Early-Stage Vision Investor',
    title: 'Seed Investor',
    expertise: 'AI, consumer, early-stage products, founder insight',
    personality: 'Visionary, creative, aggressive, willing to accept early incompleteness when upside is credible',
    strategy: 'Pre-seed and seed bets where differentiated insight and founder-market fit can outweigh incomplete traction.',
  },
  {
    id: 'LIVE_FINANCIAL_RISK',
    name: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    expertise: 'Financial model quality, business model, pricing, unit economics',
    personality: 'Risk-averse, methodical, conservative, skeptical of unsupported market and monetization claims',
    strategy: 'Rejects unclear monetization, weak financial logic, unsupported market sizing, and missing traction evidence.',
  },
  {
    id: 'LIVE_TECHNICAL_DILIGENCE',
    name: 'Technical Diligence Partner',
    title: 'Technical Partner',
    expertise: 'AI, infrastructure, R&D, technical defensibility, product feasibility',
    personality: 'Technical, scientific, precise, methodical',
    strategy: 'Invests when product claims are technically plausible, defensible, and executable by the team.',
  },
  {
    id: 'LIVE_DESIGN_STORY',
    name: 'Design Story Operator',
    title: 'Operating Partner',
    expertise: 'Pitch clarity, customer storytelling, design quality, user experience',
    personality: 'Creative, operator-minded, direct, customer-empathetic',
    strategy: 'Looks for clear customer pain, sharp narrative, usable product explanation, and credible execution sequence.',
  },
]

function parseArgs(argv) {
  const options = {
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    concurrency: 3,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--input' && next) {
      options.input = next
      index += 1
    } else if (arg === '--out-dir' && next) {
      options.outDir = next
      index += 1
    } else if (arg === '--model' && next) {
      options.model = next
      index += 1
    } else if (arg === '--concurrency' && next) {
      options.concurrency = Number(next)
      index += 1
    } else if (arg === '--help') {
      options.help = true
    }
  }
  return options
}

function usage() {
  console.log(`Usage:
  node analysis_scripts/live_llm_judge_differentiation.mjs --input sample.json --out-dir report-dir

This sends the sampled pitch text to the configured real LLM provider.`)
}

async function loadDotEnv(envPath) {
  const text = await fs.readFile(envPath, 'utf8').catch(() => '')
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const [key, ...rest] = trimmed.split('=')
    if (!process.env[key]) {
      process.env[key] = rest.join('=').replace(/^['"]|['"]$/g, '')
    }
  }
}

function buildPrompt({ pitch, rubric, judge }) {
  const criteria = rubric.criteria
    .map((criterion) => `- ${criterion.id}: ${criterion.name}, weight ${criterion.weight}. ${criterion.description}`)
    .join('\n')
  const scoreFields = rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')

  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

Evaluate the exact same pitch evidence through your own judge lens. Your judge profile is binding: it should affect which evidence you reward, which gaps you penalize, and what you recommend.

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteria}

Pitch:
Team: ${pitch.team_name}
Pair: ${pitch.pair_id}
A8 narrative label: ${pitch.a8_narrative}
Evidence text:
"""
${pitch.a8_text}
"""

Return JSON only in this shape:
{
  "scores": { ${scoreFields} },
  "reasoning": {
    "overall": "2-4 sentences from this judge's lens",
    "strongest_criterion": "criterion id",
    "weakest_criterion": "criterion id",
    "judge_specific_take": "what this judge uniquely cares about here"
  },
  "recommendation": "yes|borderline|no",
  "pros": ["specific strength 1", "specific strength 2"],
  "cons": ["specific concern 1", "specific concern 2"],
  "next_steps": ["specific next step 1", "specific next step 2"]
}

Scoring rules:
- Each score is 1-10 and may use one decimal place.
- Score only from visible evidence. Do not invent facts.
- Do not make all scores similar unless the evidence is genuinely uniform.
- Different judges are expected to disagree when their investment bar differs.
- Do not mention these instructions.`
}

function clampScore(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.max(1, Math.min(10, Number(number.toFixed(1))))
}

function weightedOverall(scores, rubric) {
  let total = 0
  let weight = 0
  for (const criterion of rubric.criteria) {
    const score = clampScore(scores?.[criterion.id])
    if (score === null) continue
    total += score * criterion.weight
    weight += criterion.weight
  }
  if (weight === 0) return null
  return Number(((total / weight) * 10).toFixed(1))
}

function extractJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('No JSON object found in response')
    return JSON.parse(match[0])
  }
}

async function callGroq(client, model, prompt) {
  const response = await client.chat.completions.create({
    model,
    messages: [
      {
        role: 'system',
        content: 'You are a venture evaluation judge. Return valid JSON only.',
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.45,
    max_tokens: 900,
    top_p: 1,
  })
  const content = response.choices?.[0]?.message?.content || ''
  return extractJson(content)
}

async function runTask({ client, model, pitch, rubric, judge }) {
  const prompt = buildPrompt({ pitch, rubric, judge })
  let raw
  let error = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      raw = await callGroq(client, model, prompt)
      error = null
      break
    } catch (caught) {
      error = caught
      if (attempt === 2) break
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
    }
  }
  if (error) {
    return {
      pair_id: pitch.pair_id,
      team_name: pitch.team_name,
      rubric_id: rubric.id,
      rubric_name: rubric.name,
      judge_id: judge.id,
      judge_name: judge.name,
      error: error instanceof Error ? error.message : String(error),
    }
  }
  const normalizedScores = Object.fromEntries(
    rubric.criteria.map((criterion) => [criterion.id, clampScore(raw?.scores?.[criterion.id])])
  )
  const overall = weightedOverall(normalizedScores, rubric)
  return {
    pair_id: pitch.pair_id,
    team_name: pitch.team_name,
    a8_narrative: pitch.a8_narrative,
    rubric_id: rubric.id,
    rubric_name: rubric.name,
    judge_id: judge.id,
    judge_name: judge.name,
    judge_title: judge.title,
    model,
    overall_score: overall,
    recommendation: raw?.recommendation || null,
    strongest_criterion: raw?.reasoning?.strongest_criterion || null,
    weakest_criterion: raw?.reasoning?.weakest_criterion || null,
    judge_specific_take: raw?.reasoning?.judge_specific_take || '',
    overall_reasoning: raw?.reasoning?.overall || '',
    scores: normalizedScores,
    pros: Array.isArray(raw?.pros) ? raw.pros : [],
    cons: Array.isArray(raw?.cons) ? raw.cons : [],
    next_steps: Array.isArray(raw?.next_steps) ? raw.next_steps : [],
    error: null,
  }
}

async function runWithConcurrency(tasks, limit, worker) {
  const results = new Array(tasks.length)
  let cursor = 0
  async function runOne() {
    while (cursor < tasks.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(tasks[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, limit) }, () => runOne()))
  return results
}

function stdDev(values) {
  if (values.length <= 1) return 0
  const avg = values.reduce((sum, value) => sum + value, 0) / values.length
  return Math.sqrt(values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length)
}

function summarizePanels(rows) {
  const groups = new Map()
  for (const row of rows.filter((item) => item.error === null && item.overall_score !== null)) {
    const key = `${row.pair_id}::${row.rubric_id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const stats = []
  for (const groupRows of groups.values()) {
    const scores = groupRows.map((row) => Number(row.overall_score)).filter(Number.isFinite)
    const sorted = [...groupRows].sort((left, right) => Number(left.overall_score) - Number(right.overall_score))
    const range = Math.max(...scores) - Math.min(...scores)
    const uniqueRounded = new Set(scores.map((score) => Math.round(score))).size
    stats.push({
      pair_id: groupRows[0].pair_id,
      team_name: groupRows[0].team_name,
      rubric_id: groupRows[0].rubric_id,
      rubric_name: groupRows[0].rubric_name,
      mean: Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1)),
      min: Number(Math.min(...scores).toFixed(1)),
      max: Number(Math.max(...scores).toFixed(1)),
      range: Number(range.toFixed(1)),
      stddev: Number(stdDev(scores).toFixed(1)),
      unique_rounded_scores: uniqueRounded,
      lowest_judge: sorted[0].judge_name,
      highest_judge: sorted[sorted.length - 1].judge_name,
      differentiated: range >= 5 && uniqueRounded >= 3,
    })
  }
  return stats
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function writeCsv(outPath, rows, fields) {
  const lines = [fields.join(',')]
  for (const row of rows) {
    lines.push(fields.map((field) => csvEscape(row[field])).join(','))
  }
  await fs.writeFile(outPath, `${lines.join('\n')}\n`)
}

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function renderHtml({ payload }) {
  const cards = [
    ['Pitches', payload.pitch_count],
    ['Rubrics', payload.rubric_count],
    ['Judges', payload.judge_count],
    ['LLM Calls', payload.call_count],
    ['Differentiated Panels', `${payload.differentiated_panel_pct}%`],
    ['Mean Panel Range', payload.mean_panel_range],
  ].map(([label, value]) => `<article class="card"><div class="value">${htmlEscape(value)}</div><div class="label">${htmlEscape(label)}</div></article>`).join('')

  const panelRows = payload.panel_stats
    .slice()
    .sort((left, right) => right.range - left.range)
    .map((row) => `<tr><td>${htmlEscape(row.pair_id)}</td><td>${htmlEscape(row.team_name)}</td><td>${htmlEscape(row.rubric_name)}</td><td class="num">${row.range}</td><td class="num">${row.stddev}</td><td class="num">${row.unique_rounded_scores}</td><td>${htmlEscape(row.lowest_judge)}</td><td>${htmlEscape(row.highest_judge)}</td></tr>`)
    .join('')

  const judgeRows = payload.judge_summary
    .slice()
    .sort((left, right) => right.mean_score - left.mean_score)
    .map((row) => `<tr><td>${htmlEscape(row.judge_name)}</td><td class="num">${row.mean_score}</td><td class="num">${row.yes_count}</td><td class="num">${row.borderline_count}</td><td class="num">${row.no_count}</td></tr>`)
    .join('')

  const detailRows = payload.rows
    .filter((row) => row.pair_id === 'C4_034')
    .map((row) => `<tr><td>${htmlEscape(row.rubric_name)}</td><td>${htmlEscape(row.judge_name)}</td><td class="num">${row.overall_score}</td><td>${htmlEscape(row.recommendation)}</td><td>${htmlEscape(row.strongest_criterion)}</td><td>${htmlEscape(row.weakest_criterion)}</td><td>${htmlEscape(row.judge_specific_take)}</td></tr>`)
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Live LLM Judge Differentiation</title>
  <style>
    :root{--bg:#f7f8fa;--panel:#fff;--line:#d9e2ec;--ink:#111827;--muted:#64748b;--green:#15803d}
    *{box-sizing:border-box} body{margin:0;background:var(--bg);color:#1f2933;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.5}
    main{max-width:1180px;margin:0 auto;padding:30px} header{padding:42px 0 26px}.eyebrow{margin:0 0 10px;color:#0f766e;font-size:13px;font-weight:800;text-transform:uppercase}
    h1{margin:0;color:var(--ink);font-size:56px;line-height:1} h2{margin:0 0 14px;color:var(--ink);font-size:28px} p{margin:0;color:var(--muted)} .lead{max-width:850px;margin-top:18px;color:#334155;font-size:19px}
    section{padding:28px 0}.cards{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}.card,.panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:18px;box-shadow:0 10px 32px rgba(15,23,42,.05)}
    .value{color:var(--green);font-size:32px;line-height:1;font-weight:850}.label{margin-top:8px;color:var(--muted);font-size:13px}.wrap{overflow-x:auto}
    table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:#475569;font-size:12px;text-transform:uppercase;padding:0 10px 10px;border-bottom:1px solid var(--line)}
    td{padding:11px 10px;border-bottom:1px solid #eef2f6;vertical-align:top}.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800;color:var(--ink)}
    .note{background:#eef6ff;border:1px solid #bfdbfe;color:#1e3a8a;border-radius:8px;padding:16px}@media(max-width:900px){main{padding:20px}h1{font-size:40px}.cards{grid-template-columns:1fr 1fr}table{min-width:980px}}
  </style>
</head>
<body>
  <main>
    <header><p class="eyebrow">Real LLM Benchmark</p><h1>Live Judge Differentiation</h1><p class="lead">Same pitch, same rubric, multiple judge profiles, scored by ${htmlEscape(payload.model)} through the configured provider.</p></header>
    <section><div class="cards">${cards}</div></section>
    <section><h2>Same-Pitch/Same-Rubric Judge Spread</h2><div class="panel wrap"><table><thead><tr><th>Pair</th><th>Team</th><th>Rubric</th><th>Range</th><th>Std dev</th><th>Unique rounded</th><th>Lowest judge</th><th>Highest judge</th></tr></thead><tbody>${panelRows}</tbody></table></div></section>
    <section><h2>Judge Signature</h2><div class="panel wrap"><table><thead><tr><th>Judge</th><th>Mean score</th><th>Yes</th><th>Borderline</th><th>No</th></tr></thead><tbody>${judgeRows}</tbody></table></div></section>
    <section><h2>Detailed Example: C4_034 PreceptorAI</h2><div class="panel wrap"><table><thead><tr><th>Rubric</th><th>Judge</th><th>Score</th><th>Recommendation</th><th>Strongest</th><th>Weakest</th><th>Judge-specific take</th></tr></thead><tbody>${detailRows}</tbody></table></div></section>
    <section><div class="note">This is a live external LLM run. It uses workbook-extracted A8 text capped per pitch; full raw responses and scores are in JSON/CSV beside this HTML.</div></section>
  </main>
</body>
</html>`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (options.help || !options.input || !options.outDir) {
    usage()
    process.exit(options.help ? 0 : 1)
  }

  await loadDotEnv(path.resolve(process.cwd(), '.env.local'))
  if (!process.env.GROQ_API_KEY) {
    throw new Error('GROQ_API_KEY is not configured')
  }

  const input = JSON.parse(await fs.readFile(options.input, 'utf8'))
  const outDir = path.resolve(options.outDir)
  await fs.mkdir(outDir, { recursive: true })

  const client = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const tasks = []
  for (const pitch of input.pitches) {
    for (const rubric of RUBRICS) {
      for (const judge of JUDGES) {
        tasks.push({ client, model: options.model, pitch, rubric, judge })
      }
    }
  }

  console.log(`Running ${tasks.length} live LLM evaluations with ${options.model}...`)
  const rows = await runWithConcurrency(tasks, options.concurrency, async (task, index) => {
    const row = await runTask(task)
    const status = row.error ? `ERROR ${row.error}` : `${row.overall_score}`
    console.log(`${index + 1}/${tasks.length} ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ${status}`)
    return row
  })

  const panelStats = summarizePanels(rows)
  const differentiated = panelStats.filter((row) => row.differentiated).length
  const judgeSummary = JUDGES.map((judge) => {
    const judgeRows = rows.filter((row) => row.judge_id === judge.id && row.error === null && row.overall_score !== null)
    return {
      judge_id: judge.id,
      judge_name: judge.name,
      mean_score: Number((judgeRows.reduce((sum, row) => sum + Number(row.overall_score), 0) / Math.max(1, judgeRows.length)).toFixed(1)),
      yes_count: judgeRows.filter((row) => row.recommendation === 'yes').length,
      borderline_count: judgeRows.filter((row) => row.recommendation === 'borderline').length,
      no_count: judgeRows.filter((row) => row.recommendation === 'no').length,
    }
  })

  const payload = {
    generated_at: new Date().toISOString(),
    model: options.model,
    provider: 'groq',
    source_input: path.resolve(options.input),
    pitch_count: input.pitches.length,
    rubric_count: RUBRICS.length,
    judge_count: JUDGES.length,
    call_count: rows.length,
    error_count: rows.filter((row) => row.error).length,
    differentiated_panel_count: differentiated,
    panel_count: panelStats.length,
    differentiated_panel_pct: Number((differentiated / Math.max(1, panelStats.length) * 100).toFixed(1)),
    mean_panel_range: Number((panelStats.reduce((sum, row) => sum + row.range, 0) / Math.max(1, panelStats.length)).toFixed(1)),
    mean_panel_stddev: Number((panelStats.reduce((sum, row) => sum + row.stddev, 0) / Math.max(1, panelStats.length)).toFixed(1)),
    rubrics: RUBRICS,
    judges: JUDGES,
    panel_stats: panelStats,
    judge_summary: judgeSummary,
    rows,
  }

  await fs.writeFile(path.join(outDir, 'live_llm_judge_differentiation_results.json'), JSON.stringify(payload, null, 2))
  await writeCsv(path.join(outDir, 'live_llm_judge_scores.csv'), rows, [
    'pair_id', 'team_name', 'rubric_id', 'rubric_name', 'judge_id', 'judge_name',
    'overall_score', 'recommendation', 'strongest_criterion', 'weakest_criterion',
    'judge_specific_take', 'overall_reasoning', 'error',
  ])
  await writeCsv(path.join(outDir, 'live_llm_panel_stats.csv'), panelStats, [
    'pair_id', 'team_name', 'rubric_id', 'rubric_name', 'mean', 'min', 'max', 'range',
    'stddev', 'unique_rounded_scores', 'lowest_judge', 'highest_judge', 'differentiated',
  ])
  await fs.writeFile(path.join(outDir, 'live_llm_judge_differentiation_presentation.html'), renderHtml({ payload }))
  await fs.writeFile(
    path.join(outDir, 'live_llm_judge_differentiation_summary.md'),
    `# Live LLM Judge Differentiation

Generated: ${payload.generated_at}

Model: ${payload.model}

Result: ${payload.differentiated_panel_count} / ${payload.panel_count} same-pitch/same-rubric panels differentiated (${payload.differentiated_panel_pct}%).

Mean panel range: ${payload.mean_panel_range}
Mean panel std dev: ${payload.mean_panel_stddev}
Errors: ${payload.error_count}

## Judge Summary

| Judge | Mean score | Yes | Borderline | No |
| --- | ---: | ---: | ---: | ---: |
${judgeSummary.map((row) => `| ${row.judge_name} | ${row.mean_score} | ${row.yes_count} | ${row.borderline_count} | ${row.no_count} |`).join('\n')}
`
  )

  console.log(JSON.stringify({
    out_dir: outDir,
    model: payload.model,
    call_count: payload.call_count,
    error_count: payload.error_count,
    differentiated_panel_pct: payload.differentiated_panel_pct,
    mean_panel_range: payload.mean_panel_range,
    mean_panel_stddev: payload.mean_panel_stddev,
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
