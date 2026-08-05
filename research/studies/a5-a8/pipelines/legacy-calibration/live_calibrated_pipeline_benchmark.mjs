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
    home: ['market', 'team', 'narrative', 'innovation', 'clarity'],
    strict: ['financial', 'risk'],
  },
  {
    id: 'LIVE_FINANCIAL_RISK',
    name: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    expertise: 'Financial model quality, business model, pricing, unit economics',
    personality: 'Risk-averse, methodical, conservative, skeptical of unsupported market and monetization claims',
    strategy: 'Rejects unclear monetization, weak financial logic, unsupported market sizing, and missing traction evidence.',
    home: ['business', 'traction', 'financial', 'revenue', 'commercial'],
    strict: ['vision', 'narrative', 'market'],
  },
  {
    id: 'LIVE_TECHNICAL_DILIGENCE',
    name: 'Technical Diligence Partner',
    title: 'Technical Partner',
    expertise: 'AI, infrastructure, R&D, technical defensibility, product feasibility',
    personality: 'Technical, scientific, precise, methodical',
    strategy: 'Invests when product claims are technically plausible, defensible, and executable by the team.',
    home: ['technical', 'product', 'feasibility', 'defensibility', 'team'],
    strict: ['financial', 'gtm'],
  },
  {
    id: 'LIVE_DESIGN_STORY',
    name: 'Design Story Operator',
    title: 'Operating Partner',
    expertise: 'Pitch clarity, customer storytelling, design quality, user experience',
    personality: 'Creative, operator-minded, direct, customer-empathetic',
    strategy: 'Looks for clear customer pain, sharp narrative, usable product explanation, and credible execution sequence.',
    home: ['story', 'clarity', 'customer', 'pain', 'gtm'],
    strict: ['financial', 'defensibility'],
  },
]

const ANCHORS = [
  { score: 1, label: 'No usable evidence', description: 'Absent, contradicted, irrelevant, or incoherent for this criterion.' },
  { score: 3, label: 'Weak', description: 'Mentions the topic but gives generic or unsupported evidence.' },
  { score: 5, label: 'Average / borderline', description: 'Understandable but not yet convincing for the current stage.' },
  { score: 7, label: 'Strong', description: 'Credible and above the normal accelerator/university demo-day bar.' },
  { score: 8.5, label: 'Very strong', description: 'Top-quartile early-stage evidence; a judge could actively advocate on this criterion.' },
  { score: 10, label: 'Exceptional', description: 'Rare, standout, specific evidence that is excellent for this criterion.' },
]

function parseArgs(argv) {
  const options = {
    provider: 'groq',
    model: '',
    concurrency: 3,
    runCurrentLive: false,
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
    } else if (arg === '--provider' && next) {
      options.provider = next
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
    } else if (arg === '--run-current-live') {
      options.runCurrentLive = true
    }
  }
  if (!options.model) {
    options.model = options.provider === 'openai'
      ? 'gpt-4o-mini'
      : options.provider === 'deepseek'
        ? 'deepseek-chat'
        : 'openai/gpt-oss-120b'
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
  if (status === 500 || status === 502 || status === 503 || status === 504 || lower.includes('timeout') || lower.includes('temporarily')) {
    return { kind: 'transient_provider', retryable: true, waitMs: 30000, status, message }
  }
  if (status === 403 || lower.includes('access denied')) {
    return { kind: 'access_denied', retryable: false, waitMs: 30000, status, message }
  }
  if (lower.includes('network') || lower.includes('fetch failed') || lower.includes('connection')) {
    return { kind: 'network', retryable: true, waitMs: 30000, status, message }
  }
  return { kind: 'unknown', retryable: false, waitMs: 10000, status, message }
}

function providerConfig(provider) {
  if (provider === 'openai') {
    return {
      apiKey: process.env.OPENAI_API_KEY,
      url: 'https://api.openai.com/v1/chat/completions',
    }
  }
  if (provider === 'deepseek') {
    return {
      apiKey: process.env.DEEPSEEK_API_KEY,
      url: 'https://api.deepseek.com/v1/chat/completions',
    }
  }
  return {
    apiKey: process.env.GROQ_API_KEY,
    url: 'https://api.groq.com/openai/v1/chat/completions',
  }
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

async function callProviderOnce(provider, model, prompt, maxTokens = 1400) {
  const config = providerConfig(provider)
  if (!config.apiKey) throw new Error(`${provider} API key missing`)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 45000)
  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
    model,
    messages: [
      { role: 'system', content: 'You are a careful venture evaluation system. Return valid JSON only.' },
      { role: 'user', content: prompt },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.25,
    max_tokens: maxTokens,
    top_p: 1,
    }),
    signal: controller.signal,
  }).finally(() => clearTimeout(timer))
  const text = await response.text()
  if (!response.ok) {
    const error = new Error(`${response.status} ${text}`)
    error.status = response.status
    throw error
  }
  const payload = JSON.parse(text)
  return extractJson(payload.choices?.[0]?.message?.content || '')
}

async function callProvider(provider, model, prompt, maxTokens = 1400, label = 'call') {
  const maxAttempts = 3
  let lastError
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await callProviderOnce(provider, model, prompt, maxTokens)
    } catch (error) {
      lastError = error
      const classified = classifyProviderError(error)
      const shouldRetry = classified.retryable && attempt < maxAttempts
      const shouldWaitOnceForAccessDenied = classified.kind === 'access_denied' && attempt === 1
      if (!shouldRetry && !shouldWaitOnceForAccessDenied) {
        throw Object.assign(new Error(`${classified.kind}: ${classified.message}`), { classified })
      }

      const waitMs = shouldWaitOnceForAccessDenied ? classified.waitMs : classified.waitMs * attempt
      console.log(`${label}: ${classified.kind} on attempt ${attempt}/${maxAttempts}; waiting ${Math.round(waitMs / 1000)}s before retry`)
      await sleep(waitMs)
    }
  }

  const classified = classifyProviderError(lastError)
  throw Object.assign(new Error(`${classified.kind}: ${classified.message}`), { classified })
}

async function runProviderHealthCheck(provider, model) {
  try {
    await callProvider(provider, model, 'Return JSON only: {"ok": true}', 50, 'provider health check')
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      classified: error?.classified || classifyProviderError(error),
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

function criterionList(rubric) {
  return rubric.criteria.map((criterion) =>
    `- ${criterion.id}: ${criterion.name}, weight ${criterion.weight}. ${criterion.description}`
  ).join('\n')
}

function buildEvidencePrompt(pitch, rubric) {
  const ledgerFields = rubric.criteria.map((criterion) =>
    `"${criterion.id}": {"supporting_evidence": string[], "missing_evidence": string[], "risk_flags": string[], "standout_positive_evidence": string[], "confidence": "low|medium|high"}`
  ).join(',\n    ')

  return `Extract evidence for a calibrated VC pitch evaluation. Do not score.

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criterionList(rubric)}

Pitch:
Team: ${pitch.team_name}
Pair: ${pitch.pair_id}
"""
${pitch.a8_text}
"""

Return JSON only:
{
  "evidence_ledger": {
    ${ledgerFields}
  }
}

Rules:
- Use only visible evidence.
- supporting_evidence must contain specific deck facts when present.
- missing_evidence must name important missing proof.
- risk_flags must identify unsupported claims or execution risks.
- standout_positive_evidence is only for evidence that could justify a high score.`
}

function buildDirectScoringPrompt({ pitch, rubric, judge }) {
  const criteria = criterionList(rubric)
  const scoreFields = rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')
  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Strategy / bar: ${judge.strategy}

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteria}

Pitch evidence:
Team: ${pitch.team_name}
Pair: ${pitch.pair_id}
"""
${pitch.a8_text}
"""

Return JSON only:
{
  "scores": { ${scoreFields} },
  "criterion_reasoning": {
    "criterion_id": "one sentence explaining the score from visible evidence"
  },
  "judge_specific_take": "what this judge uniquely cares about here",
  "recommendation": "yes|borderline|no"
}

Rules:
- Scores are 1-10 and may use one decimal.
- Use the full scale when evidence deserves it.
- Do not invent facts.
- Different judges are allowed to disagree because their bars differ.`
}

function metricMatchesJudgeHome(criterion, judge) {
  const text = `${criterion.id} ${criterion.name} ${criterion.description}`.toLowerCase()
  return judge.home.some((word) => text.includes(word))
}

function buildScoringPrompt({ pitch, rubric, judge, evidenceLedger }) {
  const anchors = ANCHORS.map((anchor) => `- ${anchor.score}: ${anchor.label} - ${anchor.description}`).join('\n')
  const fields = rubric.criteria.map((criterion) =>
    `"${criterion.id}": {"lower_anchor_score": number, "upper_anchor_score": number, "position_between_anchors": number, "rationale": string}`
  ).join(',\n    ')
  const homeCriteria = rubric.criteria.filter((criterion) => metricMatchesJudgeHome(criterion, judge)).map((criterion) => criterion.name)
  const nonHomeCriteria = rubric.criteria.filter((criterion) => !metricMatchesJudgeHome(criterion, judge)).map((criterion) => criterion.name)

  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Strategy / bar: ${judge.strategy}
- Home-terrain criteria in this rubric: ${homeCriteria.join(', ') || 'none obvious'}
- Stricter/non-home criteria in this rubric: ${nonHomeCriteria.join(', ') || 'none obvious'}

Calibrated anchor-comparison scoring:
${anchors}

Task:
For each criterion, compare the evidence ledger to the anchors. Choose the lower and upper anchor that bound the deck, then set position_between_anchors from 0 to 1.

Rules:
- This is not pass/fail threshold adjustment.
- Do not freehand a 0-100 score.
- Do not make every judge a strict investment committee reviewer.
- If evidence is strong on this judge's home terrain, it is valid to use 7, 8.5, or 10 anchors.
- If evidence is missing on this judge's strict terrain, stay low.
- Missing evidence in one criterion should not cap another criterion.
- Use high anchors only when the evidence ledger supports them.

Rubric: ${rubric.name}
Pitch: ${pitch.team_name}
Evidence ledger:
${JSON.stringify(evidenceLedger, null, 2)}

Return JSON only:
{
  "anchor_intervals": {
    ${fields}
  },
  "criterion_reasoning": {
    "criterion_id": "one short calibrated score explanation"
  },
  "judge_specific_take": "what this judge uniquely sees",
  "pros": ["specific strength"],
  "cons": ["specific weakness"],
  "recommendations": ["specific next step"],
  "recommendation": "yes|borderline|no"
}`
}

function clampScore(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.max(1, Math.min(10, Number(number.toFixed(1))))
}

function anchorScore(interval) {
  if (!interval || typeof interval !== 'object') return null
  const allowed = new Set(ANCHORS.map((anchor) => anchor.score))
  const lowerRaw = Number(interval.lower_anchor_score)
  const upperRaw = Number(interval.upper_anchor_score)
  const lower = allowed.has(lowerRaw) ? lowerRaw : null
  const upper = allowed.has(upperRaw) ? upperRaw : null
  if (lower === null || upper === null) return null
  const lo = Math.min(lower, upper)
  const hi = Math.max(lower, upper)
  const position = Math.max(0, Math.min(1, Number(interval.position_between_anchors)))
  return clampScore(lo + (hi - lo) * position)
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

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mean = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)
  return {
    count: values.length,
    mean: Number(mean.toFixed(1)),
    median: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
    min: sorted.length ? sorted[0] : null,
    max: sorted.length ? sorted[sorted.length - 1] : null,
    stddev: Number(stdDev(values).toFixed(1)),
    pct_ge_70: Number((values.filter((score) => score >= 70).length / Math.max(1, values.length) * 100).toFixed(1)),
    pct_ge_80: Number((values.filter((score) => score >= 80).length / Math.max(1, values.length) * 100).toFixed(1)),
    pct_ge_90: Number((values.filter((score) => score >= 90).length / Math.max(1, values.length) * 100).toFixed(1)),
  }
}

function histogram(values) {
  const bins = [[0, 10], [10, 20], [20, 30], [30, 40], [40, 50], [50, 60], [60, 70], [70, 80], [80, 90], [90, 101]]
  return Object.fromEntries(bins.map(([lo, hi]) => [`${lo}-${hi === 101 ? 100 : hi}`, values.filter((value) => value >= lo && value < hi).length]))
}

function summarizeRows(rows) {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const values = valid.map((row) => row.overall_score)
  const groups = new Map()
  for (const row of valid) {
    const key = `${row.pair_id}::${row.rubric_id}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const panelStats = [...groups.values()].map((groupRows) => {
    const groupScores = groupRows.map((row) => row.overall_score)
    return {
      pair_id: groupRows[0].pair_id,
      team_name: groupRows[0].team_name,
      rubric_name: groupRows[0].rubric_name,
      range: Number((Math.max(...groupScores) - Math.min(...groupScores)).toFixed(1)),
      stddev: Number(stdDev(groupScores).toFixed(1)),
      unique_rounded_scores: new Set(groupScores.map((score) => Math.round(score))).size,
    }
  })
  const differentiated = panelStats.filter((row) => row.range >= 5 && row.unique_rounded_scores >= 3).length
  return {
    ...stats(values),
    histogram: histogram(values),
    valid_count: valid.length,
    error_count: rows.length - valid.length,
    mean_panel_range: Number((panelStats.reduce((sum, row) => sum + row.range, 0) / Math.max(1, panelStats.length)).toFixed(1)),
    differentiated_panel_pct: Number((differentiated / Math.max(1, panelStats.length) * 100).toFixed(1)),
    panel_stats: panelStats,
  }
}

function summarizeBy(rows, key) {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const groups = new Map()
  for (const row of valid) {
    const value = row[key]
    if (!groups.has(value)) groups.set(value, [])
    groups.get(value).push(row.overall_score)
  }
  return [...groups.entries()].map(([group, values]) => ({ group, ...stats(values) }))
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

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderHtml(payload) {
  const verdict = payload.comparison.calibrated.summary.pct_ge_80 > payload.comparison.current.summary.pct_ge_80 &&
    payload.comparison.calibrated.summary.max > payload.comparison.current.summary.max
    ? 'Partial improvement'
    : 'Not approved'
  const fmt = (value) => value === null || value === undefined ? 'N/A' : value
  const errorNote = payload.blocked_reason
    ? `<section class="note fail"><strong>Provider status:</strong> ${escapeHtml(payload.blocked_reason)}</section>`
    : ''
  const summaryRows = [
    ['Current direct judge', payload.comparison.current.summary],
    ['Calibrated anchor pipeline', payload.comparison.calibrated.summary],
  ].map(([name, summary]) => `<tr><td>${name}</td><td class="num">${fmt(summary.mean)}</td><td class="num">${fmt(summary.median)}</td><td class="num">${fmt(summary.max)}</td><td class="num">${fmt(summary.pct_ge_70)}%</td><td class="num">${fmt(summary.pct_ge_80)}%</td><td class="num">${fmt(summary.mean_panel_range)}</td><td class="num">${fmt(summary.differentiated_panel_pct)}%</td><td class="num">${fmt(summary.error_count)}</td></tr>`).join('')
  const histRows = Object.keys(payload.comparison.current.summary.histogram).map((bin) => `<tr><td>${bin}</td><td class="num">${payload.comparison.current.summary.histogram[bin]}</td><td class="num">${payload.comparison.calibrated.summary.histogram[bin]}</td></tr>`).join('')
  const maxBinCount = Math.max(
    1,
    ...Object.values(payload.comparison.current.summary.histogram),
    ...Object.values(payload.comparison.calibrated.summary.histogram)
  )
  const graphRows = Object.keys(payload.comparison.current.summary.histogram).map((bin) => {
    const current = payload.comparison.current.summary.histogram[bin]
    const calibrated = payload.comparison.calibrated.summary.histogram[bin]
    const currentWidth = Math.max(2, current / maxBinCount * 100)
    const calibratedWidth = Math.max(2, calibrated / maxBinCount * 100)
    return `<div class="graph-row"><div class="bin">${bin}</div><div class="bars"><div class="bar current" style="width:${currentWidth}%"><span>${current}</span></div><div class="bar calibrated" style="width:${calibratedWidth}%"><span>${calibrated}</span></div></div></div>`
  }).join('')
  const topRows = payload.calibrated_rows
    .filter((row) => !row.error)
    .sort((left, right) => right.overall_score - left.overall_score)
    .slice(0, 12)
    .map((row) => `<tr><td class="num">${row.overall_score}</td><td>${row.team_name}</td><td>${row.rubric_name}</td><td>${row.judge_name}</td><td>${row.recommendation || ''}</td></tr>`)
    .join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Calibrated Pipeline Benchmark</title><style>body{margin:0;background:#f6f7f9;color:#17202a;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.5}main{max-width:1180px;margin:0 auto;padding:32px 24px 48px}.eyebrow{font-size:12px;text-transform:uppercase;font-weight:900;color:#0f766e;letter-spacing:.06em}h1{font-size:44px;line-height:1.05;margin:8px 0 10px}p{color:#667085;font-size:17px;max-width:900px}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:18px 0}.card,.panel{background:#fff;border:1px solid #d7dee8;border-radius:8px;padding:16px;box-shadow:0 10px 28px rgba(15,23,42,.04)}.metric{font-size:32px;font-weight:900}.label{font-size:12px;text-transform:uppercase;color:#667085;font-weight:800}.bad{color:#b42318}.good{color:#027a48}.warn{color:#b54708}table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:#475467;font-size:12px;text-transform:uppercase;border-bottom:1px solid #d7dee8;padding:0 8px 10px}td{border-bottom:1px solid #edf1f6;padding:10px 8px}.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800}h2{margin:28px 0 12px;font-size:22px}.note{border-left:4px solid #0f766e;background:#ecfdf3;padding:12px 14px;border-radius:4px;margin:12px 0;border-radius:4px}.fail{border-left-color:#b42318;background:#fff1f0}.legend{display:flex;gap:14px;align-items:center;margin:0 0 14px;color:#475467;font-size:13px;font-weight:800}.swatch{display:inline-block;width:14px;height:10px;border-radius:2px;margin-right:6px}.swatch.current{background:#0f766e}.swatch.calibrated{background:#b54708}.graph{display:grid;gap:10px}.graph-row{display:grid;grid-template-columns:70px minmax(0,1fr);gap:12px;align-items:center}.bin{font-size:12px;font-weight:900;color:#475467;text-align:right}.bars{display:grid;gap:3px}.bar{height:18px;border-radius:4px;min-width:24px;display:flex;align-items:center;justify-content:flex-end;padding-right:6px;color:white;font-size:11px;font-weight:900;font-variant-numeric:tabular-nums}.bar.current{background:#0f766e}.bar.calibrated{background:#b54708}</style></head><body><main><div class="eyebrow">Stage 1 Benchmark</div><h1>Current vs Calibrated Judge Pipeline</h1><p>Real ${payload.provider || 'provider'} ${payload.model} benchmark on the same five selected pitch samples. This compares the existing direct judging baseline against evidence-ledger plus anchor-comparison scoring. It does not move pass thresholds.</p><section class="grid"><div class="card"><div class="label">Verdict</div><div class="metric ${verdict === 'Not approved' ? 'bad' : 'warn'}">${verdict}</div></div><div class="card"><div class="label">Current max</div><div class="metric">${fmt(payload.comparison.current.summary.max)}</div></div><div class="card"><div class="label">Calibrated max</div><div class="metric">${fmt(payload.comparison.calibrated.summary.max)}</div></div><div class="card"><div class="label">Calibrated 80+</div><div class="metric ${payload.comparison.calibrated.summary.pct_ge_80 > 0 ? 'good' : 'bad'}">${fmt(payload.comparison.calibrated.summary.pct_ge_80)}%</div></div></section><section class="note ${verdict === 'Not approved' ? 'fail' : ''}"><strong>Decision:</strong> ${escapeHtml(payload.decision)}</section>${errorNote}<h2>Summary</h2><section class="panel"><table><thead><tr><th>Pipeline</th><th>Mean</th><th>Median</th><th>Max</th><th>>=70</th><th>>=80</th><th>Panel Range</th><th>Diff Panels</th><th>Errors</th></tr></thead><tbody>${summaryRows}</tbody></table></section><h2>Distribution Graph, 10-Point Bins</h2><section class="panel"><div class="legend"><span><i class="swatch current"></i>Current</span><span><i class="swatch calibrated"></i>Calibrated</span></div><div class="graph">${graphRows}</div></section><h2>Distribution Table</h2><section class="panel"><table><thead><tr><th>Score bin</th><th>Current</th><th>Calibrated</th></tr></thead><tbody>${histRows}</tbody></table></section><h2>Top Calibrated Scores</h2><section class="panel"><table><thead><tr><th>Score</th><th>Pitch</th><th>Rubric</th><th>Judge</th><th>Recommendation</th></tr></thead><tbody>${topRows}</tbody></table></section></main></body></html>`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options.sample || !options.outDir || (!options.baseline && !options.runCurrentLive)) {
    throw new Error('Usage: --sample live_llm_pitch_sample.json --out-dir reports/... [--baseline baseline.json | --run-current-live]')
  }
  await loadDotEnv(path.resolve(process.cwd(), '.env.local'))
  const config = providerConfig(options.provider)
  if (!config.apiKey) throw new Error(`${options.provider} API key missing`)
  const sample = JSON.parse(await fs.readFile(options.sample, 'utf8'))
  const baseline = options.baseline ? JSON.parse(await fs.readFile(options.baseline, 'utf8')) : null
  let currentRows = baseline
    ? baseline.rows
      .filter((row) => row && typeof row === 'object')
      .map((row) => ({ ...row, pipeline: 'current_direct_judge' }))
    : []

  console.log(`Running provider health check for ${options.provider} / ${options.model}...`)
  const health = await runProviderHealthCheck(options.provider, options.model)
  if (!health.ok) {
    const emptySummary = summarizeRows([])
    const currentSummary = summarizeRows(currentRows)
    const payload = {
      generated_at: new Date().toISOString(),
      status: 'blocked',
      blocked_reason: `Provider health check failed before benchmark fan-out: ${health.message}`,
      provider_error: health.classified,
      provider: options.provider,
      model: options.model,
      source_sample: path.resolve(options.sample),
      source_baseline: options.baseline ? path.resolve(options.baseline) : null,
      call_count: 1,
      comparison: {
        current: {
          summary: currentSummary,
          by_judge: summarizeBy(currentRows, 'judge_name'),
          by_rubric: summarizeBy(currentRows, 'rubric_name'),
        },
        calibrated: {
          summary: emptySummary,
          by_judge: [],
          by_rubric: [],
        },
      },
      decision: 'Stage 1 is blocked until live provider access works again. Do not move to Stage 2 UI testing from this run.',
      evidence_rows: [],
      calibrated_rows: [],
    }

    const outDir = path.resolve(options.outDir)
    await fs.mkdir(outDir, { recursive: true })
    await fs.writeFile(path.join(outDir, 'calibrated_pipeline_benchmark_results.json'), JSON.stringify(payload, null, 2))
    await writeCsv(path.join(outDir, 'calibrated_pipeline_scores.csv'), [], ['pipeline','pair_id','team_name','rubric_id','rubric_name','judge_id','judge_name','overall_score','recommendation','judge_specific_take','error'])
    await writeCsv(path.join(outDir, 'pipeline_summary.csv'), [
      { pipeline: 'current_direct_judge', ...currentSummary },
      { pipeline: 'calibrated_anchor_comparison', ...emptySummary },
    ], ['pipeline','valid_count','error_count','mean','median','min','max','stddev','pct_ge_70','pct_ge_80','pct_ge_90','mean_panel_range','differentiated_panel_pct'])
    await fs.writeFile(path.join(outDir, 'calibrated_pipeline_benchmark_report.html'), renderHtml(payload))
    console.log(JSON.stringify({ out_dir: outDir, status: 'blocked', provider_error: health.classified }, null, 2))
    return
  }

  if (options.runCurrentLive) {
    const directTasks = []
    for (const pitch of sample.pitches) {
      for (const rubric of RUBRICS) {
        for (const judge of JUDGES) directTasks.push({ pitch, rubric, judge })
      }
    }

    console.log(`Running ${directTasks.length} current direct judge calls on ${options.provider}...`)
    currentRows = await runWithConcurrency(directTasks, options.concurrency, async (task, index) => {
      try {
        const raw = await callProvider(options.provider, options.model, buildDirectScoringPrompt(task), 1200, `direct ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}`)
        const scores = Object.fromEntries(task.rubric.criteria.map((criterion) => [
          criterion.id,
          clampScore(raw?.scores?.[criterion.id]),
        ]))
        const row = {
          pipeline: 'current_direct_judge',
          pair_id: task.pitch.pair_id,
          team_name: task.pitch.team_name,
          rubric_id: task.rubric.id,
          rubric_name: task.rubric.name,
          judge_id: task.judge.id,
          judge_name: task.judge.name,
          overall_score: weightedOverall(scores, task.rubric),
          scores,
          criterion_reasoning: raw.criterion_reasoning || {},
          judge_specific_take: raw.judge_specific_take || '',
          recommendation: raw.recommendation || '',
          error: null,
        }
        console.log(`${index + 1}/${directTasks.length} direct ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ${row.overall_score}`)
        return row
      } catch (error) {
        console.log(`${index + 1}/${directTasks.length} direct ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ERROR ${error.message}`)
        return {
          pipeline: 'current_direct_judge',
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
  }

  const evidenceTasks = []
  for (const pitch of sample.pitches) {
    for (const rubric of RUBRICS) {
      evidenceTasks.push({ pitch, rubric })
    }
  }

  console.log(`Running ${evidenceTasks.length} evidence extraction calls...`)
  const evidenceRows = await runWithConcurrency(evidenceTasks, options.concurrency, async (task, index) => {
    try {
      const raw = await callProvider(options.provider, options.model, buildEvidencePrompt(task.pitch, task.rubric), 1800, `evidence ${task.pitch.pair_id} ${task.rubric.id}`)
      const ledger = raw.evidence_ledger || {}
      console.log(`${index + 1}/${evidenceTasks.length} evidence ${task.pitch.pair_id} ${task.rubric.id}: ok`)
      return {
        pair_id: task.pitch.pair_id,
        team_name: task.pitch.team_name,
        rubric_id: task.rubric.id,
        rubric_name: task.rubric.name,
        ledger,
        error: null,
      }
    } catch (error) {
      console.log(`${index + 1}/${evidenceTasks.length} evidence ${task.pitch.pair_id} ${task.rubric.id}: ERROR ${error.message}`)
      return {
        pair_id: task.pitch.pair_id,
        team_name: task.pitch.team_name,
        rubric_id: task.rubric.id,
        rubric_name: task.rubric.name,
        ledger: {},
        error: error instanceof Error ? error.message : String(error),
      }
    }
  })

  const evidenceByKey = new Map(evidenceRows.map((row) => [`${row.pair_id}::${row.rubric_id}`, row]))
  const scoringTasks = []
  for (const pitch of sample.pitches) {
    for (const rubric of RUBRICS) {
      for (const judge of JUDGES) scoringTasks.push({ pitch, rubric, judge })
    }
  }
  console.log(`Running ${scoringTasks.length} calibrated scoring calls...`)
  const calibratedRows = await runWithConcurrency(scoringTasks, options.concurrency, async (task, index) => {
    const evidence = evidenceByKey.get(`${task.pitch.pair_id}::${task.rubric.id}`)
    if (!evidence || evidence.error) {
      return {
        pair_id: task.pitch.pair_id,
        team_name: task.pitch.team_name,
        rubric_id: task.rubric.id,
        rubric_name: task.rubric.name,
        judge_id: task.judge.id,
        judge_name: task.judge.name,
        error: evidence?.error || 'missing evidence ledger',
      }
    }
    try {
      const raw = await callProvider(options.provider, options.model, buildScoringPrompt({
        pitch: task.pitch,
        rubric: task.rubric,
        judge: task.judge,
        evidenceLedger: evidence.ledger,
      }), 1400, `calibrated ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}`)
      const intervals = raw.anchor_intervals || {}
      const scores = Object.fromEntries(task.rubric.criteria.map((criterion) => [
        criterion.id,
        anchorScore(intervals[criterion.id]),
      ]))
      const row = {
        pipeline: 'calibrated_anchor_comparison',
        pair_id: task.pitch.pair_id,
        team_name: task.pitch.team_name,
        rubric_id: task.rubric.id,
        rubric_name: task.rubric.name,
        judge_id: task.judge.id,
        judge_name: task.judge.name,
        overall_score: weightedOverall(scores, task.rubric),
        scores,
        anchor_intervals: intervals,
        criterion_reasoning: raw.criterion_reasoning || {},
        judge_specific_take: raw.judge_specific_take || '',
        recommendation: raw.recommendation || '',
        error: null,
      }
      console.log(`${index + 1}/${scoringTasks.length} scoring ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ${row.overall_score}`)
      return row
    } catch (error) {
      console.log(`${index + 1}/${scoringTasks.length} scoring ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ERROR ${error.message}`)
      return {
        pipeline: 'calibrated_anchor_comparison',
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

  const currentSummary = summarizeRows(currentRows)
  const calibratedSummary = summarizeRows(calibratedRows)
  const decision = calibratedSummary.pct_ge_80 > 0
    ? 'The calibrated pipeline shows upper-tail usage and can move to a broader benchmark before any UI approval.'
    : 'The calibrated pipeline does not yet create 80+ scores on this benchmark, so it should not move to Stage 2 UI approval as-is. It needs real deck calibration examples before retesting.'

  const payload = {
    generated_at: new Date().toISOString(),
    provider: options.provider,
    model: options.model,
    source_sample: path.resolve(options.sample),
    source_baseline: options.baseline ? path.resolve(options.baseline) : null,
    current_source: options.runCurrentLive ? 'live_same_provider' : 'baseline_file',
    call_count: (options.runCurrentLive ? currentRows.length : 0) + evidenceRows.length + calibratedRows.length,
    comparison: {
      current: {
        summary: currentSummary,
        by_judge: summarizeBy(currentRows, 'judge_name'),
        by_rubric: summarizeBy(currentRows, 'rubric_name'),
      },
      calibrated: {
        summary: calibratedSummary,
        by_judge: summarizeBy(calibratedRows, 'judge_name'),
        by_rubric: summarizeBy(calibratedRows, 'rubric_name'),
      },
    },
    decision,
    evidence_rows: evidenceRows,
    current_rows: currentRows,
    calibrated_rows: calibratedRows,
  }

  const outDir = path.resolve(options.outDir)
  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(path.join(outDir, 'calibrated_pipeline_benchmark_results.json'), JSON.stringify(payload, null, 2))
  await writeCsv(path.join(outDir, 'calibrated_pipeline_scores.csv'), calibratedRows, ['pipeline','pair_id','team_name','rubric_id','rubric_name','judge_id','judge_name','overall_score','recommendation','judge_specific_take','error'])
  await writeCsv(path.join(outDir, 'pipeline_summary.csv'), [
    { pipeline: 'current_direct_judge', ...currentSummary },
    { pipeline: 'calibrated_anchor_comparison', ...calibratedSummary },
  ], ['pipeline','valid_count','error_count','mean','median','min','max','stddev','pct_ge_70','pct_ge_80','pct_ge_90','mean_panel_range','differentiated_panel_pct'])
  await fs.writeFile(path.join(outDir, 'calibrated_pipeline_benchmark_report.html'), renderHtml(payload))
  console.log(JSON.stringify({
    out_dir: outDir,
    current: currentSummary,
    calibrated: calibratedSummary,
    decision,
  }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
