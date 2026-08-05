#!/usr/bin/env node
import fs from 'fs/promises'
import path from 'path'
import process from 'process'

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
    posture: 'You are allowed to be enthusiastic. Reward upside, clarity of insight, founder-market fit, differentiated story, and bold but plausible ambition.',
  },
  {
    id: 'LIVE_FINANCIAL_RISK',
    name: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    expertise: 'Financial model quality, business model, pricing, unit economics',
    personality: 'Risk-averse, methodical, conservative, skeptical of unsupported market and monetization claims',
    strategy: 'Rejects unclear monetization, weak financial logic, unsupported market sizing, and missing traction evidence.',
    posture: 'You are the strictest judge. Reward revenue, pricing, unit economics, pipeline, quantified traction, and concrete commercial logic.',
  },
  {
    id: 'LIVE_TECHNICAL_DILIGENCE',
    name: 'Technical Diligence Partner',
    title: 'Technical Partner',
    expertise: 'AI, infrastructure, R&D, technical defensibility, product feasibility',
    personality: 'Technical, scientific, precise, methodical',
    strategy: 'Invests when product claims are technically plausible, defensible, and executable by the team.',
    posture: 'You reward technical plausibility, product feasibility, implementation depth, defensibility, and team capability more than pitch polish.',
  },
  {
    id: 'LIVE_DESIGN_STORY',
    name: 'Design Story Operator',
    title: 'Operating Partner',
    expertise: 'Pitch clarity, customer storytelling, design quality, user experience',
    personality: 'Creative, operator-minded, direct, customer-empathetic',
    strategy: 'Looks for clear customer pain, sharp narrative, usable product explanation, and credible execution sequence.',
    posture: 'You reward emotional clarity, customer empathy, narrative flow, practical product explanation, and a credible execution sequence.',
  },
]

const ALGORITHMS = [
  {
    id: 'stage_relative_full_scale',
    name: 'Stage-Relative Full-Scale',
    description: 'Scores against accelerator/pre-seed deck quality rather than Series A diligence maturity.',
    scoringRules: `Score relative to accelerator, university demo-day, and pre-seed pitch decks. Do not grade against a fully de-risked Series A company.
Use the whole 1-10 scale:
- 1-2: unusable, incoherent, absent, or contradicted.
- 3-4: below acceptable; topic is named but weakly supported.
- 5: average early deck; understandable but not differentiated.
- 6: above average; plausible logic or some specific evidence.
- 7: strong; a credible judge would continue the conversation for this rubric.
- 8: very strong; top-quartile quality for this rubric at this stage.
- 9: standout; top-decile quality for this rubric.
- 10: exceptional, rare, but valid when the evidence is outstanding.
Missing evidence should lower the relevant criterion, not compress the entire deck into 30-50.`,
  },
  {
    id: 'population_percentile',
    name: 'Population Percentile Mapping',
    description: 'Forces every criterion score to mean a percentile among comparable early-stage decks.',
    scoringRules: `For each criterion, estimate where this deck sits among comparable early-stage/demo-day decks.
Map percentile to score:
- bottom 10% => 1-2
- 10th-25th percentile => 3-4
- 25th-45th percentile => 5
- 45th-65th percentile => 6
- 65th-80th percentile => 7
- 80th-90th percentile => 8
- 90th-97th percentile => 9
- top 3% => 10
This is not forced ranking inside this five-deck sample. It is population-relative calibration. Use high scores when the pitch would be high percentile for the rubric.`,
  },
  {
    id: 'judge_posture_weighted',
    name: 'Judge Posture Weighted',
    description: 'Makes each judge apply a different generosity/strictness lens before scoring.',
    scoringRules: `The judge profile must materially change scoring.
Each judge should be generous in their home terrain and stricter outside it:
- Vision investor can give 8-9 for compelling upside, founder insight, market ambition, and story even if financial proof is early.
- Financial risk reviewer should stay conservative and reserve 8+ for commercial proof, pricing logic, revenue, or quantified traction.
- Technical diligence partner can give 8-9 for credible technical feasibility, defensibility, product depth, or execution ability.
- Design story operator can give 8-9 for excellent problem clarity, emotional urgency, user empathy, and narrative flow.
Do not let all judges become generic strict investment committee members. A score distribution with no high scores is a failure if some rubric evidence is clearly strong.`,
  },
  {
    id: 'score_distribution_guardrails',
    name: 'Score Distribution Guardrails',
    description: 'Adds explicit anti-compression rules while preserving evidence-based scoring.',
    scoringRules: `Avoid score compression. Many weak decks should score low, average decks should score around 50-60, good decks should score 70-80, and unusually strong rubric evidence should score 80-90.
Use these guardrails:
- Never give 30-50 merely because a deck is early-stage.
- A criterion with clear, specific, above-average evidence should be at least 7.
- A criterion that is one of the strongest examples you would expect in an accelerator cohort should be 8 or 9.
- A deck can receive low evidence scores and high narrative scores at the same time.
- Strictness must be criterion-specific, not a global personality applied to every rubric.
Do not force a bell curve for this small sample, but score as if the scale must remain useful across hundreds of decks.`,
  },
]

const BINS = ['0-10', '10-20', '20-30', '30-40', '40-50', '50-60', '60-70', '70-80', '80-90', '90-100']

function parseArgs(argv) {
  const options = {
    sample: '',
    baseline: '',
    outDir: '',
    model: 'gpt-4o-mini',
    concurrency: 2,
    only: null,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--sample' && next) {
      options.sample = next
      index += 1
    } else if (arg === '--baseline' && next) {
      options.baseline = next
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
    } else if (arg === '--only' && next) {
      options.only = next.split(',').map((value) => value.trim()).filter(Boolean)
      index += 1
    }
  }
  return options
}

async function loadDotEnv(envPath) {
  const text = await fs.readFile(envPath, 'utf8').catch(() => '')
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
    const [key, ...rest] = trimmed.split('=')
    if (!process.env[key]) process.env[key] = rest.join('=').replace(/^['"]|['"]$/g, '')
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function classifyProviderError(error) {
  const status = Number(error?.status || error?.response?.status || 0)
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests')) {
    return { kind: 'rate_limit', retryable: true, waitMs: 60000, status, message }
  }
  if (status === 500 || status === 502 || status === 503 || status === 504 || lower.includes('timeout') || lower.includes('temporarily') || lower.includes('fetch failed')) {
    return { kind: 'transient_provider', retryable: true, waitMs: 30000, status, message }
  }
  return { kind: 'unknown', retryable: false, waitMs: 10000, status, message }
}

async function callOpenAiOnce(model, prompt, maxTokens = 1300) {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY missing')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'You are a precise pitch-deck evaluator. Return valid JSON only.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.35,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
    }),
    signal: controller.signal,
  }).finally(() => clearTimeout(timer))
  const body = await response.text()
  if (!response.ok) {
    const error = new Error(`${response.status} ${body}`)
    error.status = response.status
    throw error
  }
  return extractJson(JSON.parse(body).choices?.[0]?.message?.content || '{}')
}

async function callOpenAi(model, prompt, maxTokens, label) {
  let accessDeniedRetried = false
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await callOpenAiOnce(model, prompt, maxTokens)
    } catch (error) {
      const classified = classifyProviderError(error)
      if (classified.retryable && attempt < 3) {
        console.log(`${label}: ${classified.kind} on attempt ${attempt}/3; waiting ${Math.round(classified.waitMs / 1000)}s`)
        await sleep(classified.waitMs)
        continue
      }
      if (classified.status === 403 && !accessDeniedRetried && attempt < 3) {
        accessDeniedRetried = true
        console.log(`${label}: access denied on attempt ${attempt}/3; waiting 30s before one retry`)
        await sleep(30000)
        continue
      }
      throw new Error(`${classified.kind}: ${classified.message}`)
    }
  }
  throw new Error(`${label}: failed after retries`)
}

function extractJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    const match = String(text).match(/\{[\s\S]*\}/)
    if (!match) throw new Error('No JSON object found')
    return JSON.parse(match[0])
  }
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

function buildPrompt({ pitch, rubric, judge, algorithm }) {
  const criteria = rubric.criteria.map((criterion) =>
    `- ${criterion.id}: ${criterion.name}, weight ${criterion.weight}. ${criterion.description}`
  ).join('\n')
  const scoreFields = rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')
  const percentileFields = rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')
  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}
- Distinct scoring posture: ${judge.posture}

Scoring algorithm: ${algorithm.name}
${algorithm.scoringRules}

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteria}

Pitch evidence:
Team: ${pitch.team_name}
Pair: ${pitch.pair_id}
A8 narrative label: ${pitch.a8_narrative || ''}
"""
${pitch.a8_text}
"""

Return JSON only:
{
  "scores": { ${scoreFields} },
  "criterion_percentiles": { ${percentileFields} },
  "score_explanations": {
    "criterion_id": "one sentence explaining the score from visible evidence"
  },
  "reasoning": {
    "overall": "2-4 sentences from this judge's lens",
    "distribution_note": "why the score is low, average, strong, or exceptional relative to comparable early-stage decks",
    "judge_specific_take": "what this judge uniquely cares about here"
  },
  "recommendation": "yes|borderline|no"
}

Rules:
- Scores are 1-10 and may use one decimal.
- Use the full scale. Do not compress all scores into 3-6.
- High scores are allowed when the criterion is strong for this stage.
- Low scores are allowed when evidence is genuinely weak.
- Do not invent facts.
- Different judges are expected to disagree because their scoring bars differ.`
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length)
  let index = 0
  const runners = Array.from({ length: concurrency }, async () => {
    while (index < items.length) {
      const current = index
      index += 1
      results[current] = await worker(items[current], current)
    }
  })
  await Promise.all(runners)
  return results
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
    const clamped = Math.max(0, Math.min(100, Number(value)))
    const index = Math.min(9, Math.floor(clamped / 10))
    bins[BINS[index]] += 1
  }
  return bins
}

function panelStats(rows) {
  const groups = new Map()
  for (const row of rows) {
    if (row.error || typeof row.overall_score !== 'number') continue
    const key = `${row.pair_id}::${row.rubric_id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const stats = []
  for (const groupRows of groups.values()) {
    const values = groupRows.map((row) => row.overall_score)
    const rounded = new Set(values.map((value) => Math.round(value / 5) * 5))
    stats.push({
      pair_id: groupRows[0].pair_id,
      team_name: groupRows[0].team_name,
      rubric_name: groupRows[0].rubric_name,
      range: Number((Math.max(...values) - Math.min(...values)).toFixed(1)),
      stddev: Number(stddev(values).toFixed(1)),
      unique_rounded_scores: rounded.size,
    })
  }
  return stats
}

function summarizeRows(rows) {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const values = valid.map((row) => row.overall_score)
  const panels = panelStats(rows)
  const hist = histogram(values)
  const maxBinShare = values.length
    ? Math.max(...Object.values(hist)) / values.length * 100
    : 0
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
    max_bin_share: Number(maxBinShare.toFixed(1)),
    mean_panel_range: panels.length ? Number((panels.reduce((sum, panel) => sum + panel.range, 0) / panels.length).toFixed(1)) : 0,
    differentiated_panel_pct: panels.length ? Number((panels.filter((panel) => panel.unique_rounded_scores >= 3).length / panels.length * 100).toFixed(1)) : 0,
    histogram: hist,
    panel_stats: panels,
  }
}

function distributionHealth(summary) {
  const checks = [
    { id: 'no_errors', pass: summary.error_count === 0, weight: 15 },
    { id: 'upper_tail_exists', pass: summary.pct_ge_80 >= 5, weight: 20 },
    { id: 'upper_tail_not_inflated', pass: summary.pct_ge_80 <= 25, weight: 8 },
    { id: 'strong_scores_exist', pass: summary.pct_ge_70 >= 20, weight: 12 },
    { id: 'not_everything_passes', pass: summary.pct_ge_70 <= 65, weight: 8 },
    { id: 'usable_max', pass: summary.max >= 85, weight: 10 },
    { id: 'mean_sane', pass: summary.mean >= 50 && summary.mean <= 75, weight: 8 },
    { id: 'spread_sane', pass: summary.stddev >= 8 && summary.stddev <= 18, weight: 7 },
    { id: 'not_single_bin', pass: summary.max_bin_share <= 40, weight: 6 },
    { id: 'judge_difference', pass: summary.differentiated_panel_pct >= 70 && summary.mean_panel_range >= 10, weight: 6 },
  ]
  const total = checks.reduce((sum, check) => sum + check.weight, 0)
  const earned = checks.filter((check) => check.pass).reduce((sum, check) => sum + check.weight, 0)
  return {
    score: Number((earned / total * 100).toFixed(1)),
    checks,
    passed: checks.filter((check) => check.pass).map((check) => check.id),
    failed: checks.filter((check) => !check.pass).map((check) => check.id),
  }
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function writeCsv(outPath, rows, fields) {
  const lines = [fields.join(',')]
  for (const row of rows) lines.push(fields.map((field) => csvEscape(row[field])).join(','))
  await fs.writeFile(outPath, `${lines.join('\n')}\n`)
}

function renderDistributionSvg(summaries) {
  const width = 1180
  const height = 620
  const margin = { top: 112, right: 38, bottom: 74, left: 62 }
  const plotW = width - margin.left - margin.right
  const plotH = height - margin.top - margin.bottom
  const rows = summaries.map((entry) => ({ label: entry.algorithm_name, histogram: entry.summary.histogram }))
  const palette = ['#5477C4', '#CC6F47', '#71B436', '#BD569B', '#B8A037']
  const maxCount = Math.max(1, ...rows.flatMap((row) => BINS.map((bin) => row.histogram[bin] || 0)))
  const groupW = plotW / BINS.length
  const barW = Math.min(18, groupW / rows.length - 2)
  const y = (value) => margin.top + plotH - (value / maxCount) * plotH
  const grid = [0, 0.25, 0.5, 0.75, 1].map((tick) => {
    const value = Math.round(maxCount * tick)
    const gy = y(value)
    return `<line x1="${margin.left}" y1="${gy}" x2="${width - margin.right}" y2="${gy}" stroke="#E6E8F0"/><text x="${margin.left - 10}" y="${gy + 4}" text-anchor="end" font-size="12" fill="#667085">${value}</text>`
  }).join('')
  const bars = BINS.map((bin, binIndex) => rows.map((row, rowIndex) => {
    const value = row.histogram[bin] || 0
    const bx = margin.left + binIndex * groupW + (groupW - rows.length * barW) / 2 + rowIndex * barW
    const by = y(value)
    const bh = margin.top + plotH - by
    return `<rect x="${bx}" y="${by}" width="${barW - 2}" height="${bh}" rx="2" fill="${palette[rowIndex % palette.length]}"><title>${row.label} ${bin}: ${value}</title></rect>`
  }).join('')).join('')
  const xLabels = BINS.map((bin, index) => `<text x="${margin.left + index * groupW + groupW / 2}" y="${height - 34}" text-anchor="middle" font-size="12" fill="#667085" font-weight="700">${bin}</text>`).join('')
  const legend = rows.map((row, index) => {
    const x = 48 + (index % 3) * 360
    const yPos = 76 + Math.floor(index / 3) * 22
    return `<g><rect x="${x}" y="${yPos}" width="14" height="11" rx="2" fill="${palette[index % palette.length]}"/><text x="${x + 20}" y="${yPos + 10}" font-size="12" fill="#475467" font-weight="800">${escapeHtml(row.label)}</text></g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#FCFCFD"/><rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="14" fill="#FFFFFF" stroke="#D7DBE7"/><text x="48" y="44" font-size="24" fill="#1F2430" font-weight="900">Distribution Bakeoff, 10-Point Score Bins</text><text x="48" y="66" font-size="13" fill="#667085">Same five samples, four rubrics, four judges. A useful algorithm should avoid low-score compression and use the upper tail when evidence deserves it.</text>${legend}${grid}${bars}<line x1="${margin.left}" y1="${margin.top + plotH}" x2="${width - margin.right}" y2="${margin.top + plotH}" stroke="#D7DBE7"/><line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="#D7DBE7"/>${xLabels}</svg>`
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderHtml(payload) {
  const rows = payload.algorithm_summary
  const best = rows[0]
  const summaryTable = rows.map((entry) => `<tr><td>${escapeHtml(entry.algorithm_name)}</td><td class="num">${entry.health.score}</td><td class="num">${entry.summary.mean}</td><td class="num">${entry.summary.median}</td><td class="num">${entry.summary.max}</td><td class="num">${entry.summary.pct_ge_70}%</td><td class="num">${entry.summary.pct_ge_80}%</td><td class="num">${entry.summary.stddev}</td><td class="num">${entry.summary.max_bin_share}%</td><td class="num">${entry.summary.mean_panel_range}</td><td class="num">${entry.summary.differentiated_panel_pct}%</td><td class="num">${entry.summary.error_count}</td></tr>`).join('')
  const checkRows = rows.map((entry) => `<tr><td>${escapeHtml(entry.algorithm_name)}</td><td>${entry.health.passed.map(escapeHtml).join(', ')}</td><td>${entry.health.failed.map(escapeHtml).join(', ')}</td></tr>`).join('')
  const histHeader = rows.map((entry) => `<th>${escapeHtml(entry.algorithm_name)}</th>`).join('')
  const histRows = BINS.map((bin) => `<tr><td>${bin}</td>${rows.map((entry) => `<td class="num">${entry.summary.histogram[bin]}</td>`).join('')}</tr>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>OpenAI Distribution Bakeoff</title><style>body{margin:0;background:#fcfcfd;color:#1f2430;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.55}main{max-width:1180px;margin:0 auto;padding:34px 24px 56px}h1{font-size:42px;line-height:1.05;margin:0 0 16px}h2{font-size:24px;margin:32px 0 12px}.eyebrow{font-size:12px;text-transform:uppercase;font-weight:900;color:#0f766e;letter-spacing:.06em;margin-bottom:8px}.summary{background:#fff;border:1px solid #d7dbe7;border-radius:8px;padding:18px 20px;margin:18px 0}.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0}.card{background:#fff;border:1px solid #d7dbe7;border-radius:8px;padding:15px;min-height:104px}.label{font-size:12px;text-transform:uppercase;color:#667085;font-weight:900}.metric{font-size:30px;font-weight:900;margin-top:6px}.good{color:#027a48}.bad{color:#b42318}.warn{color:#b54708}p{color:#667085;font-size:16px;max-width:940px}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #d7dbe7;border-radius:8px;overflow:hidden;font-size:13px}th{text-align:left;color:#475467;font-size:11px;text-transform:uppercase;border-bottom:1px solid #d7dbe7;padding:10px 8px;background:#f8fafc}td{border-bottom:1px solid #edf1f6;padding:10px 8px;vertical-align:top}.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800}.chart{background:#fff;border:1px solid #d7dbe7;border-radius:8px;padding:10px}.chart svg{display:block;width:100%;height:auto}.note{border-left:4px solid #0f766e;background:#ecfdf3;padding:12px 14px;border-radius:4px;color:#344054}.fail{border-left-color:#b42318;background:#fff1f0}@media(max-width:760px){.cards{grid-template-columns:1fr 1fr}h1{font-size:34px}}@media(max-width:520px){.cards{grid-template-columns:1fr}main{padding:24px 16px}}</style></head><body><main><div class="eyebrow">Stage 1B Score Distribution</div><h1>OpenAI Distribution Bakeoff</h1><section><h2>Executive Summary</h2><div class="summary"><p><strong>We are ignoring before/after sensitivity in this run.</strong> This benchmark only asks whether the scoring algorithm uses the score scale in a healthy way.</p><p><strong>Current best by distribution-health score:</strong> ${escapeHtml(best.algorithm_name)} with health ${best.health.score}/100, mean ${best.summary.mean}, max ${best.summary.max}, ${best.summary.pct_ge_70}% at 70+, and ${best.summary.pct_ge_80}% at 80+.</p><p><strong>Decision rule:</strong> do not move to a manual upload UI until one algorithm reliably passes upper-tail usage, non-compression, sane mean/spread, and judge differentiation.</p></div></section><section class="cards"><div class="card"><div class="label">Best algorithm</div><div class="metric ${best.health.score >= 80 ? 'good' : 'warn'}">${escapeHtml(best.algorithm_name)}</div></div><div class="card"><div class="label">Health score</div><div class="metric ${best.health.score >= 80 ? 'good' : 'warn'}">${best.health.score}</div></div><div class="card"><div class="label">Best 80+</div><div class="metric ${best.summary.pct_ge_80 >= 5 ? 'good' : 'bad'}">${best.summary.pct_ge_80}%</div></div><div class="card"><div class="label">Best diff panels</div><div class="metric ${best.summary.differentiated_panel_pct >= 70 ? 'good' : 'bad'}">${best.summary.differentiated_panel_pct}%</div></div></section><section><h2>Distribution Graph</h2><p>The graph uses 10-point bins because the issue is shape, not just averages. We want a visible upper tail without all scores collapsing into one or two bins.</p><div class="chart">${payload.distribution_svg}</div></section><section><h2>Algorithm Summary</h2><table><thead><tr><th>Algorithm</th><th>Health</th><th>Mean</th><th>Median</th><th>Max</th><th>&gt;=70</th><th>&gt;=80</th><th>Stddev</th><th>Max bin</th><th>Panel range</th><th>Diff panels</th><th>Errors</th></tr></thead><tbody>${summaryTable}</tbody></table></section><section><h2>Pass/Fail Checks</h2><table><thead><tr><th>Algorithm</th><th>Passed</th><th>Failed</th></tr></thead><tbody>${checkRows}</tbody></table></section><section><h2>10-Point Bin Counts</h2><table><thead><tr><th>Bin</th>${histHeader}</tr></thead><tbody>${histRows}</tbody></table></section><section><h2>Caveats</h2><p class="note">This is still only five selected pitches x four rubrics x four judges. It is enough to reject algorithms that collapse the scale, but a candidate should be re-run on a larger deck set before becoming the live default.</p></section></main></body></html>`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options.sample || !options.baseline || !options.outDir) {
    throw new Error('Usage: --sample live_llm_pitch_sample.json --baseline calibrated_pipeline_openai_benchmark_results.json --out-dir reports/... [--model gpt-4o-mini] [--only algorithm_id]')
  }
  await loadDotEnv(path.resolve(process.cwd(), '.env.local'))
  const sample = JSON.parse(await fs.readFile(options.sample, 'utf8'))
  const baseline = JSON.parse(await fs.readFile(options.baseline, 'utf8'))
  const baselineRows = (baseline.current_rows || [])
    .filter((row) => row && typeof row === 'object')
    .map((row) => ({
      ...row,
      algorithm_id: 'openai_current_direct',
      algorithm_name: 'OpenAI Current Direct',
    }))

  const algorithms = ALGORITHMS.filter((algorithm) => !options.only || options.only.includes(algorithm.id))
  const allRows = [...baselineRows]
  for (const algorithm of algorithms) {
    const tasks = []
    for (const pitch of sample.pitches) {
      for (const rubric of RUBRICS) {
        for (const judge of JUDGES) tasks.push({ pitch, rubric, judge, algorithm })
      }
    }
    console.log(`Running ${tasks.length} calls for ${algorithm.name} on ${options.model}...`)
    const rows = await runWithConcurrency(tasks, options.concurrency, async (task, index) => {
      try {
        const raw = await callOpenAi(options.model, buildPrompt(task), 1400, `${algorithm.id} ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}`)
        const scores = Object.fromEntries(task.rubric.criteria.map((criterion) => [
          criterion.id,
          clampScore(raw?.scores?.[criterion.id]),
        ]))
        const row = {
          algorithm_id: algorithm.id,
          algorithm_name: algorithm.name,
          pair_id: task.pitch.pair_id,
          team_name: task.pitch.team_name,
          rubric_id: task.rubric.id,
          rubric_name: task.rubric.name,
          judge_id: task.judge.id,
          judge_name: task.judge.name,
          overall_score: weightedOverall(scores, task.rubric),
          scores,
          criterion_percentiles: raw.criterion_percentiles || {},
          score_explanations: raw.score_explanations || {},
          reasoning: raw.reasoning || {},
          recommendation: raw.recommendation || '',
          error: null,
        }
        console.log(`${index + 1}/${tasks.length} ${algorithm.id} ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ${row.overall_score}`)
        return row
      } catch (error) {
        console.log(`${index + 1}/${tasks.length} ${algorithm.id} ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ERROR ${error.message}`)
        return {
          algorithm_id: algorithm.id,
          algorithm_name: algorithm.name,
          pair_id: task.pitch.pair_id,
          team_name: task.pitch.team_name,
          rubric_id: task.rubric.id,
          rubric_name: task.rubric.name,
          judge_id: task.judge.id,
          judge_name: task.judge.name,
          error: error instanceof Error ? error.message : String(error),
        }
      }
    })
    allRows.push(...rows)
  }

  const algorithmIds = ['openai_current_direct', ...algorithms.map((algorithm) => algorithm.id)]
  const algorithmSummary = algorithmIds.map((algorithmId) => {
    const rows = allRows.filter((row) => row.algorithm_id === algorithmId)
    const algorithmName = rows[0]?.algorithm_name || algorithmId
    const summary = summarizeRows(rows)
    return {
      algorithm_id: algorithmId,
      algorithm_name: algorithmName,
      summary,
      health: distributionHealth(summary),
    }
  }).sort((left, right) => right.health.score - left.health.score)

  const distributionSvg = renderDistributionSvg(algorithmSummary)
  const payload = {
    generated_at: new Date().toISOString(),
    provider: 'openai',
    model: options.model,
    source_sample: path.resolve(options.sample),
    source_baseline: path.resolve(options.baseline),
    algorithms: [
      { id: 'openai_current_direct', name: 'OpenAI Current Direct', source: 'baseline current_rows from prior live run' },
      ...algorithms,
    ],
    algorithm_summary: algorithmSummary,
    distribution_svg: distributionSvg,
    rows: allRows,
  }

  const outDir = path.resolve(options.outDir)
  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(path.join(outDir, 'openai_distribution_bakeoff_results.json'), JSON.stringify(payload, null, 2))
  await writeCsv(path.join(outDir, 'openai_distribution_bakeoff_scores.csv'), allRows, ['algorithm_id','algorithm_name','pair_id','team_name','rubric_id','rubric_name','judge_id','judge_name','overall_score','recommendation','error'])
  await writeCsv(path.join(outDir, 'openai_distribution_bakeoff_summary.csv'), algorithmSummary.map((entry) => ({ algorithm_id: entry.algorithm_id, algorithm_name: entry.algorithm_name, health_score: entry.health.score, ...entry.summary })), ['algorithm_id','algorithm_name','health_score','valid_count','error_count','mean','median','min','max','stddev','pct_ge_70','pct_ge_80','pct_ge_90','nonzero_bins','max_bin_share','mean_panel_range','differentiated_panel_pct'])
  await fs.writeFile(path.join(outDir, 'openai_distribution_bakeoff_report.html'), renderHtml(payload))
  console.log(JSON.stringify({
    out_dir: outDir,
    best: {
      algorithm: algorithmSummary[0].algorithm_name,
      health: algorithmSummary[0].health.score,
      summary: algorithmSummary[0].summary,
      failed: algorithmSummary[0].health.failed,
    },
  }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
