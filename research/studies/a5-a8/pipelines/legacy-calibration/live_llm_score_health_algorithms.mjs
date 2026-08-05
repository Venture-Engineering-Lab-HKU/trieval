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

const ALGORITHMS = [
  {
    id: 'full_scale_anchored',
    name: 'Full-Scale Anchored Judge',
    scoringRules: `Use the full 1-10 scale. Your job is not to be globally strict; it is to make evidence-calibrated distinctions.
- 1-2: no usable evidence or fundamentally incoherent.
- 3-4: weak; major gaps dominate.
- 5: understandable but not convincing.
- 6: promising but incomplete.
- 7: strong for an accelerator/university demo-day deck.
- 8: very strong; specific evidence would make you actively advocate on this criterion.
- 9: exceptional; unusually strong and specific evidence.
- 10: rare, but use it when the criterion evidence is outstanding.
If a criterion is strong, score it high even if another criterion is weak. Do not compress everything into the 3-6 range.`,
  },
  {
    id: 'evidence_ledger_anchored',
    name: 'Evidence Ledger Anchored Judge',
    scoringRules: `First build an internal evidence ledger for each criterion: specific supporting evidence, missing evidence, and risk flags. Then score from that ledger.
Use criterion-specific anchors:
- 8-10 requires multiple specific supporting facts or one unusually strong fact.
- 6-7 requires at least one specific supporting fact plus a plausible story.
- 4-5 means the deck mentions the topic but lacks proof.
- 1-3 means absent, contradicted, or mostly unsupported.
Do not punish a criterion for missing evidence in a different criterion. Use 8+ when the visible evidence earns it.`,
  },
  {
    id: 'stage_relative_calibrated',
    name: 'Stage-Relative Calibrated Judge',
    scoringRules: `Score the deck relative to accelerator, university demo-day, and pre-seed pitch-deck quality, not relative to a fully de-risked Series A company.
The score means "strength of this deck for this rubric at its current stage":
- 1-2: incoherent or no usable evidence.
- 3-4: below acceptable; the deck names the topic but gives little substance.
- 5: average early deck; understandable but not differentiated.
- 6: above average; some specific evidence or unusually clear logic.
- 7: strong; a credible judge would take the next meeting for this rubric.
- 8: very strong for the stage; top-quartile early deck quality on this rubric.
- 9: standout; likely top-decile quality for this rubric.
- 10: exceptional and rare, but valid when the evidence is outstanding.
Do not treat missing Series A-level proof as automatic failure. Missing evidence should lower the relevant criterion, not compress the whole score.`,
  },
  {
    id: 'temperament_profiled',
    name: 'Temperament-Profiled Judge',
    scoringRules: `Let the judge's actual temperament change the scoring bar. The judges should not all have the same strict personality.
- Early-Stage Vision Investor: optimistic about upside; can give 8-9 when market, insight, team, or narrative is compelling even with incomplete traction.
- Financial Risk Reviewer: conservative; reserves 8+ for clear commercial, pricing, revenue, unit economics, or quantified traction evidence.
- Technical Diligence Partner: gives 8+ for plausible, defensible technical/product execution and strong feasibility evidence.
- Design Story Operator: gives 8+ for excellent clarity, emotional problem framing, user empathy, and narrative flow.
Score each criterion through that judge's lens. A judge may be generous on their home terrain and strict elsewhere. Do not make every judge an investment-committee skeptic.`,
  },
]

function parseArgs(argv) {
  const options = { model: 'openai/gpt-oss-120b', concurrency: 3 }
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

function buildPrompt({ pitch, rubric, judge, algorithm }) {
  const criteria = rubric.criteria.map((criterion) =>
    `- ${criterion.id}: ${criterion.name}, weight ${criterion.weight}. ${criterion.description}`
  ).join('\n')
  const scoreFields = rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')
  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

Algorithm: ${algorithm.name}
${algorithm.scoringRules}

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteria}

Pitch evidence:
Team: ${pitch.team_name}
Pair: ${pitch.pair_id}
A8 narrative label: ${pitch.a8_narrative}
"""
${pitch.a8_text}
"""

Return JSON only:
{
  "scores": { ${scoreFields} },
  "score_explanations": {
    "criterion_id": "one sentence explaining the score from visible evidence"
  },
  "reasoning": {
    "overall": "2-4 sentences from this judge's lens",
    "strongest_criterion": "criterion id",
    "weakest_criterion": "criterion id",
    "judge_specific_take": "what this judge uniquely cares about here"
  },
  "recommendation": "yes|borderline|no"
}

Rules:
- Scores are 1-10 and may use one decimal.
- Use the full scale when evidence deserves it.
- Do not invent facts.
- Different judges are allowed to disagree because their bars differ.`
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
    if (!match) throw new Error('No JSON object found')
    return JSON.parse(match[0])
  }
}

async function callGroq(client, model, prompt) {
  const response = await client.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: 'You are a venture evaluation judge. Return valid JSON only.' },
      { role: 'user', content: prompt },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.35,
    max_tokens: 1000,
    top_p: 1,
  })
  return extractJson(response.choices?.[0]?.message?.content || '')
}

async function runTask(task) {
  const { client, model, pitch, rubric, judge, algorithm } = task
  const prompt = buildPrompt({ pitch, rubric, judge, algorithm })
  let raw
  let error = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      raw = await callGroq(client, model, prompt)
      error = null
      break
    } catch (caught) {
      error = caught
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
    }
  }
  if (error) {
    return {
      algorithm_id: algorithm.id,
      algorithm_name: algorithm.name,
      pair_id: pitch.pair_id,
      team_name: pitch.team_name,
      rubric_id: rubric.id,
      rubric_name: rubric.name,
      judge_id: judge.id,
      judge_name: judge.name,
      error: error instanceof Error ? error.message : String(error),
    }
  }
  const scores = Object.fromEntries(rubric.criteria.map((criterion) => [criterion.id, clampScore(raw?.scores?.[criterion.id])]))
  return {
    algorithm_id: algorithm.id,
    algorithm_name: algorithm.name,
    pair_id: pitch.pair_id,
    team_name: pitch.team_name,
    rubric_id: rubric.id,
    rubric_name: rubric.name,
    judge_id: judge.id,
    judge_name: judge.name,
    overall_score: weightedOverall(scores, rubric),
    recommendation: raw?.recommendation || null,
    strongest_criterion: raw?.reasoning?.strongest_criterion || null,
    weakest_criterion: raw?.reasoning?.weakest_criterion || null,
    judge_specific_take: raw?.reasoning?.judge_specific_take || '',
    scores,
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

function summarize(rows, algorithms = ALGORITHMS) {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const byAlgorithm = []
  for (const algorithm of algorithms) {
    const algRows = valid.filter((row) => row.algorithm_id === algorithm.id)
    const scores = algRows.map((row) => row.overall_score)
    const groups = new Map()
    for (const row of algRows) {
      const key = `${row.pair_id}::${row.rubric_id}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(row)
    }
    const panelStats = []
    for (const groupRows of groups.values()) {
      const groupScores = groupRows.map((row) => row.overall_score)
      const range = Math.max(...groupScores) - Math.min(...groupScores)
      panelStats.push({
        pair_id: groupRows[0].pair_id,
        team_name: groupRows[0].team_name,
        rubric_name: groupRows[0].rubric_name,
        range: Number(range.toFixed(1)),
        stddev: Number(stdDev(groupScores).toFixed(1)),
        unique_rounded_scores: new Set(groupScores.map((score) => Math.round(score))).size,
      })
    }
    byAlgorithm.push({
      algorithm_id: algorithm.id,
      algorithm_name: algorithm.name,
      valid_count: algRows.length,
      error_count: rows.filter((row) => row.algorithm_id === algorithm.id && row.error).length,
      mean_score: Number((scores.reduce((sum, score) => sum + score, 0) / Math.max(1, scores.length)).toFixed(1)),
      median_score: scores.length ? scores.slice().sort((a, b) => a - b)[Math.floor(scores.length / 2)] : null,
      max_score: scores.length ? Math.max(...scores) : null,
      pct_ge_70: Number((scores.filter((score) => score >= 70).length / Math.max(1, scores.length) * 100).toFixed(1)),
      pct_ge_80: Number((scores.filter((score) => score >= 80).length / Math.max(1, scores.length) * 100).toFixed(1)),
      pct_ge_90: Number((scores.filter((score) => score >= 90).length / Math.max(1, scores.length) * 100).toFixed(1)),
      mean_panel_range: Number((panelStats.reduce((sum, row) => sum + row.range, 0) / Math.max(1, panelStats.length)).toFixed(1)),
      differentiated_panel_pct: Number((panelStats.filter((row) => row.range >= 5 && row.unique_rounded_scores >= 3).length / Math.max(1, panelStats.length) * 100).toFixed(1)),
      panel_stats: panelStats,
    })
  }
  return byAlgorithm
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

function renderHtml(payload) {
  const rows = payload.algorithm_summary.map((row) => `<tr><td>${row.algorithm_name}</td><td class="num">${row.mean_score}</td><td class="num">${row.max_score}</td><td class="num">${row.pct_ge_70}%</td><td class="num">${row.pct_ge_80}%</td><td class="num">${row.mean_panel_range}</td><td class="num">${row.differentiated_panel_pct}%</td><td class="num">${row.error_count}</td></tr>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Live Score Health Algorithms</title><style>body{margin:0;background:#f7f8fa;color:#1f2933;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.5}main{max-width:1120px;margin:0 auto;padding:30px}header{padding:42px 0 26px}.eyebrow{margin:0 0 10px;color:#0f766e;font-size:13px;font-weight:800;text-transform:uppercase}h1{margin:0;color:#111827;font-size:54px;line-height:1}p{color:#64748b;font-size:18px;max-width:850px}.panel{background:#fff;border:1px solid #d9e2ec;border-radius:8px;padding:18px;box-shadow:0 10px 32px rgba(15,23,42,.05);overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;color:#475569;font-size:12px;text-transform:uppercase;padding:0 10px 10px;border-bottom:1px solid #d9e2ec}td{padding:11px 10px;border-bottom:1px solid #eef2f6}.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800;color:#111827}</style></head><body><main><header><p class="eyebrow">Real LLM Score Health</p><h1>Scoring Algorithm Test</h1><p>These prompt algorithms test whether the real model can use the high end of the score scale without merely lowering thresholds.</p></header><section class="panel"><table><thead><tr><th>Algorithm</th><th>Mean</th><th>Max</th><th>>=70</th><th>>=80</th><th>Panel Range</th><th>Judge Diff</th><th>Errors</th></tr></thead><tbody>${rows}</tbody></table></section></main></body></html>`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options.input || !options.outDir) throw new Error('Usage: --input sample.json --out-dir dir')
  await loadDotEnv(path.resolve(process.cwd(), '.env.local'))
  if (!process.env.GROQ_API_KEY) throw new Error('GROQ_API_KEY missing')
  const input = JSON.parse(await fs.readFile(options.input, 'utf8'))
  const client = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const selectedAlgorithms = options.only?.length
    ? ALGORITHMS.filter((algorithm) => options.only.includes(algorithm.id))
    : ALGORITHMS
  if (selectedAlgorithms.length === 0) throw new Error(`No algorithms matched --only ${options.only.join(',')}`)
  const tasks = []
  for (const algorithm of selectedAlgorithms) {
    for (const pitch of input.pitches) {
      for (const rubric of RUBRICS) {
        for (const judge of JUDGES) tasks.push({ client, model: options.model, algorithm, pitch, rubric, judge })
      }
    }
  }
  console.log(`Running ${tasks.length} live score-health evaluations...`)
  const rows = await runWithConcurrency(tasks, options.concurrency, async (task, index) => {
    const row = await runTask(task)
    console.log(`${index + 1}/${tasks.length} ${task.algorithm.id} ${task.pitch.pair_id} ${task.rubric.id} ${task.judge.id}: ${row.error ? `ERROR ${row.error}` : row.overall_score}`)
    return row
  })
  const algorithmSummary = summarize(rows, selectedAlgorithms)
  const payload = {
    generated_at: new Date().toISOString(),
    model: options.model,
    call_count: rows.length,
    algorithms: selectedAlgorithms,
    algorithm_summary: algorithmSummary,
    rows,
  }
  const outDir = path.resolve(options.outDir)
  await fs.mkdir(outDir, { recursive: true })
  await fs.writeFile(path.join(outDir, 'live_score_health_algorithm_results.json'), JSON.stringify(payload, null, 2))
  await writeCsv(path.join(outDir, 'live_score_health_algorithm_scores.csv'), rows, ['algorithm_id','algorithm_name','pair_id','team_name','rubric_id','rubric_name','judge_id','judge_name','overall_score','recommendation','strongest_criterion','weakest_criterion','judge_specific_take','error'])
  await writeCsv(path.join(outDir, 'live_score_health_algorithm_summary.csv'), algorithmSummary, ['algorithm_id','algorithm_name','valid_count','error_count','mean_score','median_score','max_score','pct_ge_70','pct_ge_80','pct_ge_90','mean_panel_range','differentiated_panel_pct'])
  await fs.writeFile(path.join(outDir, 'live_score_health_algorithm_presentation.html'), renderHtml(payload))
  console.log(JSON.stringify({ out_dir: outDir, algorithm_summary: algorithmSummary.map(({ panel_stats, ...rest }) => rest) }, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})
