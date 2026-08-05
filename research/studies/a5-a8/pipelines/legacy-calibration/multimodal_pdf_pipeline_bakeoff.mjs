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

const BINS = ['0-10', '10-20', '20-30', '30-40', '40-50', '50-60', '60-70', '70-80', '80-90', '90-100']

function parseArgs(argv) {
  const options = {
    pdfDir: '',
    outDir: '',
    limit: 5,
    offset: 0,
    geminiModel: process.env.GEMINI_PDF_BAKEOFF_MODEL || process.env.EVALUATION_AGENT_VISION_MODEL || 'gemini-2.5-flash',
    openaiModel: 'gpt-4o-mini',
    concurrency: 2,
    mode: 'both',
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--pdf-dir' && next) {
      options.pdfDir = next
      index += 1
    } else if (arg === '--out-dir' && next) {
      options.outDir = next
      index += 1
    } else if (arg === '--limit' && next) {
      options.limit = Number(next)
      index += 1
    } else if (arg === '--offset' && next) {
      options.offset = Number(next)
      index += 1
    } else if (arg === '--gemini-model' && next) {
      options.geminiModel = next
      index += 1
    } else if (arg === '--openai-model' && next) {
      options.openaiModel = next
      index += 1
    } else if (arg === '--concurrency' && next) {
      options.concurrency = Number(next)
      index += 1
    } else if (arg === '--mode' && next) {
      options.mode = next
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

async function discoverPdfs(rootDir) {
  const files = []
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
        const stat = await fs.stat(fullPath)
        files.push({
          path: fullPath,
          filename: entry.name,
          relative_path: path.relative(rootDir, fullPath),
          bytes: stat.size,
          team_name: teamNameFromFile(entry.name),
        })
      }
    }
  }
  await walk(rootDir)
  return files.sort((left, right) => left.relative_path.localeCompare(right.relative_path))
}

function teamNameFromFile(filename) {
  return filename
    .replace(/\.pdf$/i, '')
    .replace(/^team_/i, '')
    .replace(/-cohort.*$/i, '')
    .replace(/^a8_\d+_/i, '')
    .replace(/[_-]+/g, ' ')
    .trim() || 'Unknown'
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function classifyError(error) {
  const status = Number(error?.status || error?.response?.status || 0)
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('quota')) {
    return { kind: 'rate_limit', retryable: true, waitMs: 60000, status, message }
  }
  if ([500, 502, 503, 504].includes(status) || lower.includes('timeout') || lower.includes('temporarily') || lower.includes('fetch failed')) {
    return { kind: 'transient_provider', retryable: true, waitMs: 30000, status, message }
  }
  if (status === 403 || lower.includes('permission') || lower.includes('access denied')) {
    return { kind: 'access_denied', retryable: false, waitMs: 30000, status, message }
  }
  return { kind: 'unknown', retryable: false, waitMs: 10000, status, message }
}

async function withRetries(label, fn) {
  let accessDeniedRetried = false
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      const classified = classifyError(error)
      if (classified.retryable && attempt < 3) {
        console.log(`${label}: ${classified.kind} attempt ${attempt}/3; waiting ${Math.round(classified.waitMs / 1000)}s`)
        await sleep(classified.waitMs)
        continue
      }
      if (classified.kind === 'access_denied' && !accessDeniedRetried && attempt < 3) {
        accessDeniedRetried = true
        console.log(`${label}: access denied attempt ${attempt}/3; waiting 30s before one retry`)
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
    const fenced = String(text).match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (fenced?.[1]) return JSON.parse(fenced[1])
    const match = String(text).match(/\{[\s\S]*\}/)
    if (!match) throw new Error('No JSON object found')
    return JSON.parse(match[0])
  }
}

async function uploadGeminiFile(fileBytes, displayName, mimeType) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY missing')
  const boundary = `----GeminiBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const encoder = new TextEncoder()
  const preamble = encoder.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`)
  const postamble = encoder.encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(preamble.length + fileBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(fileBytes, preamble.length)
  body.set(postamble, preamble.length + fileBytes.length)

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
    const error = new Error(`${response.status} ${JSON.stringify(payload)}`)
    error.status = response.status
    throw error
  }
  const file = payload?.file
  if (!file?.uri || !file?.name) throw new Error('Gemini file upload returned no file reference')
  return { uri: file.uri, name: file.name, state: file.state || 'PROCESSING' }
}

async function waitForGeminiFile(fileName) {
  const apiKey = process.env.GEMINI_API_KEY
  const delays = [1000, 2000, 3000, 3000, 5000, 5000, 8000, 8000]
  for (const delay of delays) {
    await sleep(delay)
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`)
    if (!response.ok) continue
    const payload = await response.json().catch(() => null)
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return
  await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`, { method: 'DELETE' }).catch(() => undefined)
}

async function callGeminiWithFile({ model, fileUri, mimeType, prompt, label }) {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY missing')
  return withRetries(label, async () => {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { file_data: { mime_type: mimeType, file_uri: fileUri } },
            { text: prompt },
          ],
        }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.35,
        },
      }),
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      const error = new Error(`${response.status} ${JSON.stringify(payload)}`)
      error.status = response.status
      throw error
    }
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim()
    if (!text) throw new Error('Gemini returned empty response')
    return extractJson(text)
  })
}

async function callOpenAi({ model, prompt, label }) {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY missing')
  return withRetries(label, async () => {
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
        max_tokens: 1400,
        response_format: { type: 'json_object' },
      }),
    })
    const body = await response.text()
    if (!response.ok) {
      const error = new Error(`${response.status} ${body}`)
      error.status = response.status
      throw error
    }
    return extractJson(JSON.parse(body).choices?.[0]?.message?.content || '{}')
  })
}

function extractionPrompt(pdf) {
  return `Read the actual PDF deck visually. Extract factual multimodal evidence that a judge can use later.

You must inspect text, diagrams, charts, visual hierarchy, layout, screenshots, icons, tables, and slide sequencing.

Return JSON only:
{
  "startup_name": "detected project/company/team name",
  "summary": "factual 2-4 sentence summary",
  "problem": "problem/pain evidence visible in the deck",
  "solution": "solution/product evidence visible in the deck",
  "market": "market/audience/segment evidence visible in the deck",
  "business_model": "pricing, revenue, GTM, or commercialization evidence",
  "traction": "customers, pilots, usage, revenue, validation, experiments, metrics",
  "team": "founder/team evidence",
  "financials": "numbers, financial claims, projections, unit economics, charts",
  "ask": "fundraising ask, call to action, milestones, use of funds",
  "visual_quality": "layout, hierarchy, readability, polish, consistency, density, design credibility",
  "chart_quality": "chart/table/data readability, support, misleading or unclear numbers",
  "slide_evidence": [
    {
      "slide_number": number,
      "title": "short title if visible",
      "visible_facts": ["specific text/data/fact visible"],
      "visual_observations": ["layout/chart/screenshot/design observation"],
      "risks_or_gaps": ["missing or unclear item"]
    }
  ],
  "strengths": ["specific strength"],
  "risks": ["specific risk"],
  "missing_information": ["important missing item"]
}

Do not invent facts. If absent, write "Not stated".
File name: ${pdf.filename}`
}

function criteriaText(rubric) {
  return rubric.criteria.map((criterion) =>
    `- ${criterion.id}: ${criterion.name}, weight ${criterion.weight}. ${criterion.description}`
  ).join('\n')
}

function scoreFields(rubric) {
  return rubric.criteria.map((criterion) => `"${criterion.id}": number`).join(', ')
}

function directGeminiReviewPrompt({ pdf, rubric, judge }) {
  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

You are seeing the original PDF pitch deck. Evaluate the real artifact, not only text. Use visible slide evidence, charts, design, product screenshots, diagrams, layout hierarchy, and sequencing.

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteriaText(rubric)}

Scoring scale:
- 1-2: unusable / absent / incoherent evidence
- 3-4: weak evidence
- 5: average early-stage deck evidence
- 6: above average
- 7: strong
- 8: very strong; top-quartile evidence for this rubric
- 9: standout; top-decile evidence
- 10: exceptional

Return JSON only:
{
  "scores": { ${scoreFields(rubric)} },
  "overall_visual_grounding": "what you saw visually that affected the review",
  "criterion_reasoning": {
    "criterion_id": "one sentence with specific visible evidence"
  },
  "slide_references": [
    {"slide_number": number, "reason": "specific visual/text/chart evidence used"}
  ],
  "judge_specific_take": "what this judge uniquely cares about here",
  "recommendation": "yes|borderline|no"
}

Rules:
- Scores are 1-10 and may use one decimal.
- Use the full scale.
- Do not invent facts.
- Cite visual evidence when it affects the score.
File name: ${pdf.filename}`
}

function formatEvidence(evidence) {
  return [
    `Startup: ${evidence.startup_name || 'Unknown'}`,
    `Summary: ${evidence.summary || 'Not stated'}`,
    `Problem: ${evidence.problem || 'Not stated'}`,
    `Solution: ${evidence.solution || 'Not stated'}`,
    `Market: ${evidence.market || 'Not stated'}`,
    `Business model: ${evidence.business_model || 'Not stated'}`,
    `Traction: ${evidence.traction || 'Not stated'}`,
    `Team: ${evidence.team || 'Not stated'}`,
    `Financials: ${evidence.financials || 'Not stated'}`,
    `Ask: ${evidence.ask || 'Not stated'}`,
    `Visual quality: ${evidence.visual_quality || 'Not stated'}`,
    `Chart quality: ${evidence.chart_quality || 'Not stated'}`,
    `Slide evidence: ${JSON.stringify(evidence.slide_evidence || [], null, 2)}`,
    `Strengths: ${(evidence.strengths || []).join('; ') || 'Not stated'}`,
    `Risks: ${(evidence.risks || []).join('; ') || 'Not stated'}`,
    `Missing information: ${(evidence.missing_information || []).join('; ') || 'Not stated'}`,
  ].join('\n')
}

function openAiFromEvidencePrompt({ pdf, evidence, rubric, judge }) {
  return `You are ${judge.name}, ${judge.title}.

Judge profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- Investment strategy / scoring bar: ${judge.strategy}

You are not seeing the original PDF. You are judging from Gemini's multimodal evidence extraction below. Treat it as evidence, including visual/layout/chart observations, but do not invent details beyond it.

Rubric: ${rubric.name}
Purpose: ${rubric.purpose}
Criteria:
${criteriaText(rubric)}

Gemini multimodal evidence:
"""
${formatEvidence(evidence)}
"""

Scoring scale:
- 1-2: unusable / absent / incoherent evidence
- 3-4: weak evidence
- 5: average early-stage deck evidence
- 6: above average
- 7: strong
- 8: very strong; top-quartile evidence for this rubric
- 9: standout; top-decile evidence
- 10: exceptional

Return JSON only:
{
  "scores": { ${scoreFields(rubric)} },
  "overall_visual_grounding": "what extracted visual evidence affected the review",
  "criterion_reasoning": {
    "criterion_id": "one sentence with specific extracted evidence"
  },
  "slide_references": [
    {"slide_number": number, "reason": "specific extracted slide evidence used"}
  ],
  "judge_specific_take": "what this judge uniquely cares about here",
  "recommendation": "yes|borderline|no"
}

Rules:
- Scores are 1-10 and may use one decimal.
- Use the full scale.
- Do not invent facts not present in the extracted evidence.
File name: ${pdf.filename}`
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
  if (!weight) return null
  return Number(((total / weight) * 10).toFixed(1))
}

function buildRow({ pipeline, provider, pdf, rubric, judge, raw, error }) {
  if (error) {
    return {
      pipeline,
      provider,
      file: pdf.relative_path,
      team_name: pdf.team_name,
      rubric_id: rubric.id,
      rubric_name: rubric.name,
      judge_id: judge.id,
      judge_name: judge.name,
      error: error instanceof Error ? error.message : String(error),
    }
  }
  const scores = Object.fromEntries(rubric.criteria.map((criterion) => [
    criterion.id,
    clampScore(raw?.scores?.[criterion.id]),
  ]))
  return {
    pipeline,
    provider,
    file: pdf.relative_path,
    team_name: pdf.team_name,
    rubric_id: rubric.id,
    rubric_name: rubric.name,
    judge_id: judge.id,
    judge_name: judge.name,
    overall_score: weightedOverall(scores, rubric),
    scores,
    overall_visual_grounding: raw?.overall_visual_grounding || '',
    criterion_reasoning: raw?.criterion_reasoning || {},
    slide_references: Array.isArray(raw?.slide_references) ? raw.slide_references : [],
    judge_specific_take: raw?.judge_specific_take || '',
    recommendation: raw?.recommendation || '',
    error: null,
  }
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length)
  let index = 0
  const runners = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, async () => {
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

function visualGroundingRate(rows) {
  const valid = rows.filter((row) => !row.error)
  if (!valid.length) return 0
  const grounded = valid.filter((row) => {
    const text = [
      row.overall_visual_grounding,
      row.judge_specific_take,
      JSON.stringify(row.criterion_reasoning || {}),
      JSON.stringify(row.slide_references || []),
    ].join(' ').toLowerCase()
    return /slide|visual|chart|table|layout|screenshot|diagram|image|graph|design|readability|hierarchy/.test(text)
  }).length
  return Number((grounded / valid.length * 100).toFixed(1))
}

function summarize(rows) {
  const valid = rows.filter((row) => !row.error && typeof row.overall_score === 'number')
  const values = valid.map((row) => row.overall_score)
  const panels = panelStats(rows)
  const hist = histogram(values)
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
    visual_grounding_rate: visualGroundingRate(rows),
    histogram: hist,
    panel_stats: panels,
  }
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

function renderDistributionSvg(summaries) {
  const width = 1160
  const height = 540
  const margin = { top: 100, right: 40, bottom: 64, left: 60 }
  const plotW = width - margin.left - margin.right
  const plotH = height - margin.top - margin.bottom
  const colors = ['#5477C4', '#CC6F47']
  const maxCount = Math.max(1, ...summaries.flatMap((entry) => BINS.map((bin) => entry.summary.histogram[bin] || 0)))
  const groupW = plotW / BINS.length
  const barW = Math.min(32, groupW / summaries.length - 8)
  const y = (value) => margin.top + plotH - (value / maxCount) * plotH
  const grid = [0, 0.25, 0.5, 0.75, 1].map((tick) => {
    const value = Math.round(maxCount * tick)
    const gy = y(value)
    return `<line x1="${margin.left}" y1="${gy}" x2="${width - margin.right}" y2="${gy}" stroke="#E6E8F0"/><text x="${margin.left - 10}" y="${gy + 4}" text-anchor="end" font-size="12" fill="#667085">${value}</text>`
  }).join('')
  const bars = BINS.map((bin, binIndex) => summaries.map((entry, rowIndex) => {
    const value = entry.summary.histogram[bin] || 0
    const bx = margin.left + binIndex * groupW + (groupW - summaries.length * barW) / 2 + rowIndex * barW
    const by = y(value)
    const bh = margin.top + plotH - by
    return `<rect x="${bx}" y="${by}" width="${barW - 4}" height="${bh}" rx="2" fill="${colors[rowIndex]}"><title>${escapeHtml(entry.pipeline)} ${bin}: ${value}</title></rect>`
  }).join('')).join('')
  const labels = BINS.map((bin, index) => `<text x="${margin.left + index * groupW + groupW / 2}" y="${height - 28}" text-anchor="middle" font-size="12" fill="#667085" font-weight="700">${bin}</text>`).join('')
  const legend = summaries.map((entry, index) => `<g><rect x="${60 + index * 360}" y="70" width="14" height="11" rx="2" fill="${colors[index]}"/><text x="${80 + index * 360}" y="80" font-size="13" fill="#475467" font-weight="800">${escapeHtml(entry.pipeline)}</text></g>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#FCFCFD"/><rect x="18" y="18" width="${width - 36}" height="${height - 36}" rx="14" fill="#FFFFFF" stroke="#D7DBE7"/><text x="60" y="44" font-size="24" fill="#1F2430" font-weight="900">Gemini Direct vs Gemini Evidence + OpenAI</text><text x="60" y="64" font-size="13" fill="#667085">10-point score bins across the selected PDF decks, rubrics, and judges.</text>${legend}${grid}${bars}<line x1="${margin.left}" y1="${margin.top + plotH}" x2="${width - margin.right}" y2="${margin.top + plotH}" stroke="#D7DBE7"/><line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotH}" stroke="#D7DBE7"/>${labels}</svg>`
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
  const summaryRows = payload.pipeline_summary.map((entry) => `<tr><td>${escapeHtml(entry.pipeline)}</td><td class="num">${entry.summary.mean}</td><td class="num">${entry.summary.median ?? 'N/A'}</td><td class="num">${entry.summary.max ?? 'N/A'}</td><td class="num">${entry.summary.pct_ge_70}%</td><td class="num">${entry.summary.pct_ge_80}%</td><td class="num">${entry.summary.stddev}</td><td class="num">${entry.summary.mean_panel_range}</td><td class="num">${entry.summary.differentiated_panel_pct}%</td><td class="num">${entry.summary.visual_grounding_rate}%</td><td class="num">${entry.summary.error_count}</td></tr>`).join('')
  const histRows = BINS.map((bin) => `<tr><td>${bin}</td>${payload.pipeline_summary.map((entry) => `<td class="num">${entry.summary.histogram[bin]}</td>`).join('')}</tr>`).join('')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Multimodal PDF Pipeline Bakeoff</title><style>body{margin:0;background:#fcfcfd;color:#1f2430;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.55}main{max-width:1160px;margin:0 auto;padding:34px 24px 56px}h1{font-size:42px;line-height:1.05;margin:0 0 16px}h2{font-size:24px;margin:32px 0 12px}.eyebrow{font-size:12px;text-transform:uppercase;font-weight:900;color:#0f766e;letter-spacing:.06em;margin-bottom:8px}.summary,.chart{background:#fff;border:1px solid #d7dbe7;border-radius:8px;padding:16px;margin:18px 0}p{font-size:16px;color:#667085;max-width:900px}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #d7dbe7;border-radius:8px;overflow:hidden;font-size:13px}th{text-align:left;color:#475467;font-size:11px;text-transform:uppercase;border-bottom:1px solid #d7dbe7;padding:10px 8px;background:#f8fafc}td{border-bottom:1px solid #edf1f6;padding:10px 8px}.num{text-align:right;font-variant-numeric:tabular-nums;font-weight:800}.chart svg{display:block;width:100%;height:auto}.note{border-left:4px solid #0f766e;background:#ecfdf3;padding:12px 14px;border-radius:4px;color:#344054}</style></head><body><main><div class="eyebrow">Stage 1C Multimodal Benchmark</div><h1>Multimodal PDF Pipeline Bakeoff</h1><section class="summary"><p><strong>Question:</strong> Is it better for Gemini to judge the PDF directly, or for Gemini to extract multimodal evidence and OpenAI to judge from that evidence?</p><p><strong>Sample:</strong> ${payload.pdfs.length} PDFs. Gemini model: ${escapeHtml(payload.gemini_model)}. OpenAI model: ${escapeHtml(payload.openai_model)}.</p></section><section><h2>Distribution Graph</h2><div class="chart">${payload.distribution_svg}</div></section><section><h2>Pipeline Summary</h2><table><thead><tr><th>Pipeline</th><th>Mean</th><th>Median</th><th>Max</th><th>&gt;=70</th><th>&gt;=80</th><th>Stddev</th><th>Panel range</th><th>Diff panels</th><th>Visual grounding</th><th>Errors</th></tr></thead><tbody>${summaryRows}</tbody></table></section><section><h2>10-Point Bin Counts</h2><table><thead><tr><th>Score bin</th>${payload.pipeline_summary.map((entry) => `<th>${escapeHtml(entry.pipeline)}</th>`).join('')}</tr></thead><tbody>${histRows}</tbody></table></section><section><h2>Caveat</h2><p class="note">This benchmark evaluates real PDF evidence. It is the right test for product validity, but it will use external Gemini and OpenAI APIs and should be run on an approved sample size.</p></section></main></body></html>`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  if (!options.pdfDir || !options.outDir) {
    throw new Error('Usage: --pdf-dir downloads/assignment-list-drive-v1 --out-dir reports/... [--limit 5] [--mode both|gemini-direct|extract-openai]')
  }
  await loadDotEnv(path.resolve(process.cwd(), '.env.local'))
  const allPdfs = await discoverPdfs(options.pdfDir)
  const pdfs = allPdfs.slice(options.offset, options.offset + options.limit)
  if (!pdfs.length) throw new Error('No PDFs selected')

  const outDir = path.resolve(options.outDir)
  await fs.mkdir(outDir, { recursive: true })

  const evidenceRows = []
  const reviewRows = []

  for (let pdfIndex = 0; pdfIndex < pdfs.length; pdfIndex += 1) {
    const pdf = pdfs[pdfIndex]
    console.log(`[${pdfIndex + 1}/${pdfs.length}] Uploading PDF to Gemini: ${pdf.relative_path}`)
    const bytes = new Uint8Array(await fs.readFile(pdf.path))
    const uploaded = await withRetries(`upload ${pdf.relative_path}`, () => uploadGeminiFile(bytes, pdf.filename, 'application/pdf'))
    try {
      if (uploaded.state !== 'ACTIVE') await waitForGeminiFile(uploaded.name)

      let evidence = null
      if (options.mode === 'both' || options.mode === 'extract-openai') {
        console.log(`[${pdfIndex + 1}/${pdfs.length}] Extracting multimodal evidence`)
        try {
          evidence = await callGeminiWithFile({
            model: options.geminiModel,
            fileUri: uploaded.uri,
            mimeType: 'application/pdf',
            prompt: extractionPrompt(pdf),
            label: `extract ${pdf.relative_path}`,
          })
          evidenceRows.push({ file: pdf.relative_path, team_name: pdf.team_name, evidence, error: null })
        } catch (error) {
          evidenceRows.push({ file: pdf.relative_path, team_name: pdf.team_name, evidence: null, error: error instanceof Error ? error.message : String(error) })
          console.log(`[${pdfIndex + 1}/${pdfs.length}] Evidence extraction error: ${error.message}`)
        }
      }

      const tasks = []
      for (const rubric of RUBRICS) {
        for (const judge of JUDGES) tasks.push({ pdf, rubric, judge })
      }

      if (options.mode === 'both' || options.mode === 'gemini-direct') {
        console.log(`[${pdfIndex + 1}/${pdfs.length}] Running Gemini direct PDF reviews`)
        const rows = await runWithConcurrency(tasks, options.concurrency, async (task, index) => {
          try {
            const raw = await callGeminiWithFile({
              model: options.geminiModel,
              fileUri: uploaded.uri,
              mimeType: 'application/pdf',
              prompt: directGeminiReviewPrompt(task),
              label: `gemini-direct ${pdf.relative_path} ${task.rubric.id} ${task.judge.id}`,
            })
            const row = buildRow({ pipeline: 'gemini_direct_pdf_judge', provider: 'gemini', pdf, rubric: task.rubric, judge: task.judge, raw })
            console.log(`  ${index + 1}/${tasks.length} Gemini direct ${task.rubric.id} ${task.judge.id}: ${row.overall_score}`)
            return row
          } catch (error) {
            console.log(`  ${index + 1}/${tasks.length} Gemini direct ${task.rubric.id} ${task.judge.id}: ERROR ${error.message}`)
            return buildRow({ pipeline: 'gemini_direct_pdf_judge', provider: 'gemini', pdf, rubric: task.rubric, judge: task.judge, error })
          }
        })
        reviewRows.push(...rows)
      }

      if ((options.mode === 'both' || options.mode === 'extract-openai') && evidence) {
        console.log(`[${pdfIndex + 1}/${pdfs.length}] Running OpenAI reviews from Gemini evidence`)
        const rows = await runWithConcurrency(tasks, options.concurrency, async (task, index) => {
          try {
            const raw = await callOpenAi({
              model: options.openaiModel,
              prompt: openAiFromEvidencePrompt({ ...task, evidence }),
              label: `openai-evidence ${pdf.relative_path} ${task.rubric.id} ${task.judge.id}`,
            })
            const row = buildRow({ pipeline: 'gemini_evidence_openai_judge', provider: 'openai', pdf, rubric: task.rubric, judge: task.judge, raw })
            console.log(`  ${index + 1}/${tasks.length} OpenAI evidence ${task.rubric.id} ${task.judge.id}: ${row.overall_score}`)
            return row
          } catch (error) {
            console.log(`  ${index + 1}/${tasks.length} OpenAI evidence ${task.rubric.id} ${task.judge.id}: ERROR ${error.message}`)
            return buildRow({ pipeline: 'gemini_evidence_openai_judge', provider: 'openai', pdf, rubric: task.rubric, judge: task.judge, error })
          }
        })
        reviewRows.push(...rows)
      }
    } finally {
      void deleteGeminiFile(uploaded.name)
    }
  }

  const pipelineSummary = ['gemini_direct_pdf_judge', 'gemini_evidence_openai_judge']
    .map((pipeline) => ({
      pipeline,
      summary: summarize(reviewRows.filter((row) => row.pipeline === pipeline)),
    }))
    .filter((entry) => entry.summary.valid_count > 0 || entry.summary.error_count > 0)

  const payload = {
    generated_at: new Date().toISOString(),
    pdf_dir: path.resolve(options.pdfDir),
    pdfs,
    gemini_model: options.geminiModel,
    openai_model: options.openaiModel,
    mode: options.mode,
    pipeline_summary: pipelineSummary,
    distribution_svg: renderDistributionSvg(pipelineSummary),
    evidence_rows: evidenceRows,
    review_rows: reviewRows,
  }

  await fs.writeFile(path.join(outDir, 'multimodal_pdf_pipeline_bakeoff_results.json'), JSON.stringify(payload, null, 2))
  await writeCsv(path.join(outDir, 'multimodal_pdf_pipeline_bakeoff_scores.csv'), reviewRows, ['pipeline','provider','file','team_name','rubric_id','rubric_name','judge_id','judge_name','overall_score','recommendation','overall_visual_grounding','judge_specific_take','error'])
  await writeCsv(path.join(outDir, 'multimodal_pdf_pipeline_bakeoff_summary.csv'), pipelineSummary.map((entry) => ({ pipeline: entry.pipeline, ...entry.summary })), ['pipeline','valid_count','error_count','mean','median','min','max','stddev','pct_ge_70','pct_ge_80','pct_ge_90','nonzero_bins','max_bin_share','mean_panel_range','differentiated_panel_pct','visual_grounding_rate'])
  await fs.writeFile(path.join(outDir, 'multimodal_pdf_pipeline_bakeoff_report.html'), renderHtml(payload))
  console.log(JSON.stringify({ out_dir: outDir, pipeline_summary: pipelineSummary }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
