#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const ANALYSIS_PATH = path.resolve(
  'reports/trieval-experiment/final-analysis/analysis.json',
)
const EXPLANATORY_PATH = path.resolve(
  'reports/trieval-experiment/final-analysis/explanatory-effects.json',
)
const OUTPUT_DIR = path.resolve(
  'reports/trieval-experiment/final-report/charts',
)

const COLORS = {
  ink: '#14213D',
  muted: '#64748B',
  grid: '#DCE5EE',
  panel: '#F6F9FC',
  blue: '#2563EB',
  navy: '#174A7E',
  teal: '#0D9488',
  sky: '#38BDF8',
  orange: '#F59E0B',
  coral: '#EF6A5B',
  pink: '#DB2777',
  purple: '#7C3AED',
  olive: '#76944A',
}

const MODEL_COLORS = {
  'Gemini 3.5 Flash': COLORS.blue,
  'GPT-5.6 Terra medium': COLORS.teal,
  'Claude Sonnet 5': COLORS.purple,
  'DeepSeek V4 Pro': COLORS.orange,
  'Inkling 64K medium': COLORS.pink,
}

function esc(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function text(x, y, value, options = {}) {
  const {
    size = 18,
    weight = 400,
    fill = COLORS.ink,
    anchor = 'start',
    family = 'Arial, Helvetica, sans-serif',
    opacity = 1,
  } = options
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="${family}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" opacity="${opacity}">${esc(value)}</text>`
}

function multilineText(x, y, lines, options = {}) {
  const {
    size = 18,
    weight = 400,
    fill = COLORS.ink,
    anchor = 'start',
    lineHeight = 1.15,
  } = options
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${lines.map((line, index) =>
    `<tspan x="${x}" dy="${index ? lineHeight : 0}em">${esc(line)}</tspan>`
  ).join('')}</text>`
}

function wrapText(value, maxCharacters) {
  const words = String(value).split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (candidate.length > maxCharacters && line) {
      lines.push(line)
      line = word
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)
  return lines
}

function chartFrame(title, subtitle, body, width = 1200, height = 680) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <rect width="${width}" height="${height}" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="9" fill="${COLORS.blue}"/>
  <rect x="${width * 0.2}" y="0" width="${width * 0.2}" height="9" fill="${COLORS.teal}"/>
  <rect x="${width * 0.4}" y="0" width="${width * 0.2}" height="9" fill="${COLORS.orange}"/>
  <rect x="${width * 0.6}" y="0" width="${width * 0.2}" height="9" fill="${COLORS.pink}"/>
  <rect x="${width * 0.8}" y="0" width="${width * 0.2}" height="9" fill="${COLORS.purple}"/>
  ${text(58, 58, title, { size: 30, weight: 700 })}
  ${text(58, 91, subtitle, { size: 16, fill: COLORS.muted })}
  ${body}
</svg>`
}

function horizontalBars({
  title,
  subtitle,
  rows,
  min = 0,
  max,
  valueFormat = (value) => value.toFixed(1),
  zeroLine = false,
  footnote = '',
  tickCount = 5,
}) {
  const width = 1200
  const height = 680
  const plot = { x: 300, y: 142, w: 820, h: 420 }
  const rowStep = plot.h / rows.length
  const barHeight = Math.min(42, rowStep * 0.62)
  const x = (value) => plot.x + (value - min) / (max - min) * plot.w
  const body = []
  body.push(`<rect x="${plot.x}" y="${plot.y}" width="${plot.w}" height="${plot.h}" rx="14" fill="${COLORS.panel}"/>`)
  for (let index = 0; index <= tickCount; index += 1) {
    const value = min + (max - min) * index / tickCount
    const px = x(value)
    body.push(`<line x1="${px}" y1="${plot.y}" x2="${px}" y2="${plot.y + plot.h}" stroke="${COLORS.grid}" stroke-width="1"/>`)
    body.push(text(px, plot.y + plot.h + 28, Number.isInteger(value) ? value : value.toFixed(1), {
      size: 13,
      fill: COLORS.muted,
      anchor: 'middle',
    }))
  }
  if (zeroLine && min < 0 && max > 0) {
    body.push(`<line x1="${x(0)}" y1="${plot.y - 8}" x2="${x(0)}" y2="${plot.y + plot.h + 8}" stroke="${COLORS.ink}" stroke-width="2"/>`)
  }
  rows.forEach((row, index) => {
    const cy = plot.y + rowStep * index + rowStep / 2
    const start = zeroLine ? x(Math.min(0, row.value)) : x(min)
    const end = x(Math.max(zeroLine ? 0 : min, row.value))
    body.push(text(plot.x - 18, cy + 6, row.label, {
      size: 16,
      weight: 600,
      fill: COLORS.ink,
      anchor: 'end',
    }))
    body.push(`<rect x="${Math.min(start, end)}" y="${cy - barHeight / 2}" width="${Math.max(2, Math.abs(end - start))}" height="${barHeight}" rx="8" fill="${row.color}" opacity="0.96"/>`)
    const labelX = row.value >= 0 ? end + 12 : start - 12
    body.push(text(labelX, cy + 6, valueFormat(row.value), {
      size: 16,
      weight: 700,
      fill: row.color,
      anchor: row.value >= 0 ? 'start' : 'end',
    }))
  })
  if (footnote) body.push(text(58, height - 34, footnote, { size: 14, fill: COLORS.muted }))
  return chartFrame(title, subtitle, body.join(''), width, height)
}

function modelCalibration(models) {
  const rows = [...models]
    .sort((left, right) => right.mean_score - left.mean_score)
    .map((model) => ({
      label: model.model,
      value: model.mean_score,
      color: MODEL_COLORS[model.model],
    }))
  return horizontalBars({
    title: 'Mean score calibration by model',
    subtitle: 'Same seven decks, three judge types and three repeats; score level is not evaluator quality',
    rows,
    min: 0,
    max: 70,
    tickCount: 7,
    footnote: 'Observed model mean range: 14.4 points.',
  })
}

function qualityMap(models) {
  const width = 1200
  const height = 700
  const plot = { x: 105, y: 145, w: 950, h: 430 }
  const xMin = 3
  const xMax = 9
  const yMin = 0.5
  const yMax = 2.1
  const x = (value) => plot.x + (value - xMin) / (xMax - xMin) * plot.w
  const y = (value) => plot.y + plot.h - (value - yMin) / (yMax - yMin) * plot.h
  const body = []
  body.push(`<rect x="${x(5.5)}" y="${y(1.2)}" width="${x(9) - x(5.5)}" height="${y(0.5) - y(1.2)}" rx="16" fill="#E7F7F4"/>`)
  body.push(text(x(8.8), y(0.63), 'better balance', {
    size: 14,
    weight: 700,
    fill: COLORS.teal,
    anchor: 'end',
  }))
  for (let value = 3; value <= 9; value += 1) {
    body.push(`<line x1="${x(value)}" y1="${plot.y}" x2="${x(value)}" y2="${plot.y + plot.h}" stroke="${COLORS.grid}"/>`)
    body.push(text(x(value), plot.y + plot.h + 28, value, { size: 13, fill: COLORS.muted, anchor: 'middle' }))
  }
  for (const value of [0.5, 0.9, 1.3, 1.7, 2.1]) {
    body.push(`<line x1="${plot.x}" y1="${y(value)}" x2="${plot.x + plot.w}" y2="${y(value)}" stroke="${COLORS.grid}"/>`)
    body.push(text(plot.x - 16, y(value) + 5, value.toFixed(1), { size: 13, fill: COLORS.muted, anchor: 'end' }))
  }
  body.push(text(plot.x + plot.w / 2, 642, 'Between-deck score SD - more discrimination to the right', {
    size: 15,
    weight: 600,
    anchor: 'middle',
  }))
  body.push(`<text x="32" y="${plot.y + plot.h / 2}" fill="${COLORS.ink}" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="600" text-anchor="middle" transform="rotate(-90 32 ${plot.y + plot.h / 2})">Repeat SD - lower is more stable</text>`)
  const offsets = {
    'Gemini 3.5 Flash': [-12, -20, 'end'],
    'GPT-5.6 Terra medium': [14, 2, 'start'],
    'Claude Sonnet 5': [14, -12, 'start'],
    'DeepSeek V4 Pro': [14, 22, 'start'],
    'Inkling 64K medium': [14, -16, 'start'],
  }
  models.forEach((model) => {
    const px = x(model.between_deck_sd)
    const py = y(model.mean_within_cell_repeat_sd)
    const color = MODEL_COLORS[model.model]
    body.push(`<circle cx="${px}" cy="${py}" r="14" fill="${color}" stroke="#FFFFFF" stroke-width="4"/>`)
    const [dx, dy, anchor] = offsets[model.model]
    body.push(text(px + dx, py + dy, model.model.replace(' medium', ''), {
      size: 15,
      weight: 700,
      fill: color,
      anchor,
    }))
  })
  return chartFrame(
    'Deck discrimination vs repeat variation',
    'A useful evaluator separates decks while keeping rerun noise low',
    body.join(''),
    width,
    height,
  )
}

function judgeCalibration(models) {
  const width = 1200
  const height = 700
  const plot = { x: 85, y: 150, w: 1060, h: 390 }
  const max = 70
  const series = [
    ['expert', 'Expert', COLORS.blue],
    ['peer', 'Peer', COLORS.orange],
    ['crowd', 'Crowd', COLORS.pink],
  ]
  const groupWidth = plot.w / models.length
  const barWidth = 42
  const body = []
  for (let value = 0; value <= max; value += 10) {
    const py = plot.y + plot.h - value / max * plot.h
    body.push(`<line x1="${plot.x}" y1="${py}" x2="${plot.x + plot.w}" y2="${py}" stroke="${COLORS.grid}"/>`)
    body.push(text(plot.x - 14, py + 5, value, { size: 13, fill: COLORS.muted, anchor: 'end' }))
  }
  models.forEach((model, modelIndex) => {
    const center = plot.x + groupWidth * modelIndex + groupWidth / 2
    series.forEach(([field, , color], seriesIndex) => {
      const value = model.judge_means[field]
      const x = center + (seriesIndex - 1) * (barWidth + 7) - barWidth / 2
      const h = value / max * plot.h
      body.push(`<rect x="${x}" y="${plot.y + plot.h - h}" width="${barWidth}" height="${h}" rx="7" fill="${color}"/>`)
      body.push(text(x + barWidth / 2, plot.y + plot.h - h - 9, value.toFixed(1), {
        size: 12,
        weight: 700,
        anchor: 'middle',
      }))
    })
    const label = model.model
      .replace('GPT-5.6 Terra medium', 'GPT Terra')
      .replace('Gemini 3.5 Flash', 'Gemini')
      .replace('Claude Sonnet 5', 'Claude')
      .replace('DeepSeek V4 Pro', 'DeepSeek')
      .replace('Inkling 64K medium', 'Inkling')
    body.push(text(center, plot.y + plot.h + 31, label, { size: 14, weight: 600, anchor: 'middle' }))
  })
  series.forEach(([, label, color], index) => {
    const x = 400 + index * 155
    body.push(`<circle cx="${x}" cy="625" r="7" fill="${color}"/>`)
    body.push(text(x + 14, 630, label, { size: 14, fill: COLORS.muted }))
  })
  return chartFrame(
    'Mean score by judge type and model',
    'Expert, peer and crowd personas evaluated the same seven-deck benchmark',
    body.join(''),
    width,
    height,
  )
}

function promptStability(prompt) {
  const labels = {
    p1_plain: 'P1 Plain',
    p2_anchored: 'P2 Anchored',
    p3_structured: 'P3 Structured',
    p4_evidence_first: 'P4 Evidence-first',
    p5_engineered: 'P5 Engineered',
  }
  const width = 1280
  const height = 700
  const body = []
  const panels = [
    {
      x: 60,
      title: 'Mean score',
      subtitle: 'Higher is not automatically better',
      max: 60,
      field: 'mean_score',
      suffix: '',
      lowerBetter: false,
    },
    {
      x: 665,
      title: 'Repeat variation (SD)',
      subtitle: 'Lower is more reproducible',
      max: 4.5,
      field: 'mean_within_deck_repeat_sd',
      suffix: '',
      lowerBetter: true,
    },
  ]
  panels.forEach((panel) => {
    body.push(text(panel.x, 145, panel.title, { size: 21, weight: 700 }))
    body.push(text(panel.x, 172, panel.subtitle, { size: 14, fill: COLORS.muted }))
    const plotX = panel.x + 165
    const plotW = 425
    const rowStep = 74
    prompt.summaries.forEach((row, index) => {
      const y = 215 + index * rowStep
      const value = row[panel.field]
      const isEngineered = row.prompt_variant === 'p5_engineered'
      const color = isEngineered ? COLORS.teal : COLORS.blue
      body.push(text(plotX - 16, y + 25, labels[row.prompt_variant], {
        size: 14,
        weight: isEngineered ? 700 : 500,
        anchor: 'end',
      }))
      body.push(`<rect x="${plotX}" y="${y}" width="${plotW}" height="38" rx="8" fill="${COLORS.panel}"/>`)
      body.push(`<rect x="${plotX}" y="${y}" width="${value / panel.max * plotW}" height="38" rx="8" fill="${color}"/>`)
      body.push(text(plotX + value / panel.max * plotW + 10, y + 25, value.toFixed(panel.field === 'mean_score' ? 1 : 2), {
        size: 14,
        weight: 700,
        fill: color,
      }))
    })
  })
  body.push(`<rect x="930" y="610" width="18" height="18" rx="4" fill="${COLORS.teal}"/>`)
  body.push(text(958, 625, 'P5: most stable, not highest-scoring', { size: 14, weight: 700, fill: COLORS.teal }))
  return chartFrame(
    'Prompt score level and repeat stability',
    'Five prompt formulations on Gemini 3.5 Flash across seven decks and three repeats',
    body.join(''),
    width,
    height,
  )
}

function personaEffects(personas) {
  const labels = {
    gender: 'Gender',
    age: 'Age',
    ethnicity: 'Ethnicity',
    experience: 'Experience',
    domain_knowledge: 'Domain knowledge',
    risk_aversion: 'Risk tolerance',
  }
  const order = ['risk_aversion', 'ethnicity', 'age', 'experience', 'gender', 'domain_knowledge']
  const rows = order.map((attribute) => {
    const row = personas.find((entry) => entry.attribute === attribute)
    return {
      label: labels[attribute],
      value: row.mean_delta,
      color: row.mean_delta >= 0 ? (attribute === 'risk_aversion' ? COLORS.teal : COLORS.blue) : COLORS.coral,
    }
  })
  return horizontalBars({
    title: 'Mean score shift by persona attribute',
    subtitle: 'Second persona setting minus first; seven-deck Gemini screen',
    rows,
    min: -6,
    max: 18,
    tickCount: 4,
    zeroLine: true,
    valueFormat: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}`,
    footnote: 'Demographic differences are bias-audit signals, not recommended production persona controls.',
  })
}

function riskConfirmation(crossModel) {
  const rows = [...crossModel]
    .sort((left, right) => right.risk_persona.mean_delta - left.risk_persona.mean_delta)
    .map((row) => ({
      label: row.provider,
      value: row.risk_persona.mean_delta,
      color: MODEL_COLORS[row.provider],
    }))
  return horizontalBars({
    title: 'Risk-tolerant minus risk-averse score by model',
    subtitle: 'Matched two-deck confirmation; positive values mean the risk-tolerant judge scored higher',
    rows,
    min: 0,
    max: 18,
    tickCount: 6,
    valueFormat: (value) => `+${value.toFixed(1)}`,
    footnote: 'The direction persisted across all five model families; magnitude remained model-dependent.',
  })
}

function representationChart(pdfRows) {
  const providers = pdfRows.filter((row) => !row.provider.startsWith('Gemini'))
  const variants = [
    ['original', 'Original', COLORS.blue],
    ['text_layout', 'Text + layout', COLORS.teal],
    ['text_linear', 'Linear text', COLORS.orange],
    ['visuals_layout', 'Visuals only', COLORS.pink],
  ]
  const width = 1200
  const height = 700
  const plot = { x: 95, y: 150, w: 1040, h: 390 }
  const max = 60
  const body = []
  for (let value = 0; value <= max; value += 10) {
    const py = plot.y + plot.h - value / max * plot.h
    body.push(`<line x1="${plot.x}" y1="${py}" x2="${plot.x + plot.w}" y2="${py}" stroke="${COLORS.grid}"/>`)
    body.push(text(plot.x - 14, py + 5, value, { size: 13, fill: COLORS.muted, anchor: 'end' }))
  }
  const groupWidth = plot.w / providers.length
  const barWidth = 48
  providers.forEach((provider, providerIndex) => {
    const center = plot.x + groupWidth * providerIndex + groupWidth / 2
    variants.forEach(([id, , color], variantIndex) => {
      const value = provider.variants.find((row) => row.representation === id).mean_score
      const x = center + (variantIndex - 1.5) * (barWidth + 8) - barWidth / 2
      const h = value / max * plot.h
      body.push(`<rect x="${x}" y="${plot.y + plot.h - h}" width="${barWidth}" height="${h}" rx="8" fill="${color}"/>`)
      body.push(text(x + barWidth / 2, plot.y + plot.h - h - 8, value.toFixed(1), {
        size: 12,
        weight: 700,
        anchor: 'middle',
      }))
    })
    const label = provider.provider
      .replace('GPT-5.6 Terra medium', 'GPT Terra')
      .replace('Claude Sonnet 5', 'Claude')
      .replace('Inkling 64K medium', 'Inkling')
    body.push(text(center, plot.y + plot.h + 31, label, { size: 15, weight: 700, anchor: 'middle' }))
  })
  variants.forEach(([, label, color], index) => {
    const x = 260 + index * 190
    body.push(`<rect x="${x}" y="615" width="17" height="17" rx="4" fill="${color}"/>`)
    body.push(text(x + 27, 629, label, { size: 14, fill: COLORS.muted }))
  })
  return chartFrame(
    'Mean score by document representation',
    'Two decks and three repeats per provider; Inkling used ordered page images',
    body.join(''),
    width,
    height,
  )
}

function memoryEffects(memory) {
  const deckNames = {
    '01-snappink': 'SnapPink',
    '02-beautybestfriends': 'BeautyBestFriends',
    '03-bio-ink-co-ltd': 'Bio Ink',
    '04-osseolabs': 'OsseoLabs',
    '05-futurefund': 'FutureFund',
  }
  const rows = Object.entries(memory.by_deck)
    .sort(([, left], [, right]) => right - left)
    .map(([deck, value]) => ({
      label: deckNames[deck],
      value,
      color: value >= 0 ? COLORS.teal : COLORS.coral,
    }))
  return horizontalBars({
    title: 'Memory effect by deck',
    subtitle: 'Memory minus no-memory score; matched forward and reverse sequences',
    rows,
    min: -8,
    max: 8,
    tickCount: 4,
    zeroLine: true,
    valueFormat: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}`,
    footnote: `Overall prior-memory mean: +${memory.prior_memory_positions_mean_delta.toFixed(1)}; 95% interval ${memory.prior_memory_positions_ci95.lower.toFixed(1)} to +${memory.prior_memory_positions_ci95.upper.toFixed(1)}.`,
  })
}

function counterfactualEffects(counterfactual) {
  const deltas = counterfactual.by_variant.traction_removed.rubric_deltas_vs_baseline
  const rows = [
    ['Evidence & traction', deltas.evidence_traction, COLORS.coral],
    ['Investor readiness', deltas.investor_readiness, COLORS.orange],
    ['Risk & execution', deltas.risk_execution, COLORS.orange],
    ['Narrative & emotion', deltas.narrative_emotion, COLORS.muted],
    ['Visual deck quality', deltas.visual_deck_quality, COLORS.teal],
  ].map(([label, value, color]) => ({ label, value, color }))
  return horizontalBars({
    title: 'Rubric response after traction evidence was removed',
    subtitle: 'SnapPink counterfactual on GPT Terra; change from the unchanged baseline deck',
    rows,
    min: -20,
    max: 10,
    tickCount: 6,
    zeroLine: true,
    valueFormat: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}`,
    footnote: 'The intended evidence rubric moved most; narrative remained essentially unchanged.',
  })
}

function interpretationPipeline() {
  const width = 1400
  const height = 760
  const stages = [
    {
      x: 58,
      color: COLORS.blue,
      number: '1',
      title: ['Deck', 'representation'],
      lines: ['PDF, page images,', 'layout text, or', 'linear text'],
    },
    {
      x: 280,
      color: COLORS.teal,
      number: '2',
      title: ['Evaluation', 'context'],
      lines: ['Model + prompt +', 'judge persona +', 'memory + rubrics'],
    },
    {
      x: 502,
      color: COLORS.orange,
      number: '3',
      title: ['Evidence', 'interpretation'],
      lines: ['Claims, metrics,', 'omissions, sequence,', 'risks, and visuals'],
    },
    {
      x: 724,
      color: COLORS.pink,
      number: '4',
      title: ['Criterion', 'assessment'],
      lines: ['Evidence citation +', 'rationale + one', 'score per rubric'],
    },
    {
      x: 946,
      color: COLORS.purple,
      number: '5',
      title: ['TriEval', 'normalization'],
      lines: ['Validate fields and', 'compute the equal-', 'weight mean score'],
    },
    {
      x: 1168,
      color: COLORS.olive,
      number: '6',
      title: ['Evaluation', 'output'],
      lines: ['Five rubric scores,', 'overall score,', 'decision, confidence'],
    },
  ]
  const body = []
  stages.forEach((stage, index) => {
    body.push(`<rect x="${stage.x}" y="165" width="178" height="340" rx="24" fill="${stage.color}" opacity="0.10"/>`)
    body.push(`<rect x="${stage.x}" y="165" width="178" height="9" rx="4" fill="${stage.color}"/>`)
    body.push(`<circle cx="${stage.x + 34}" cy="212" r="19" fill="${stage.color}"/>`)
    body.push(text(stage.x + 34, 219, stage.number, {
      size: 16,
      weight: 700,
      fill: '#FFFFFF',
      anchor: 'middle',
    }))
    body.push(multilineText(stage.x + 22, 265, stage.title, {
      size: 21,
      weight: 700,
      lineHeight: 1.15,
    }))
    body.push(multilineText(stage.x + 22, 360, stage.lines, {
      size: 15,
      fill: COLORS.muted,
      lineHeight: 1.45,
    }))
    if (index < stages.length - 1) {
      body.push(`<line x1="${stage.x + 184}" y1="335" x2="${stage.x + 210}" y2="335" stroke="${COLORS.grid}" stroke-width="5" stroke-linecap="round"/>`)
      body.push(`<path d="M ${stage.x + 204} 326 L ${stage.x + 216} 335 L ${stage.x + 204} 344" fill="none" stroke="${COLORS.grid}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`)
    }
  })
  body.push(`<rect x="58" y="555" width="1288" height="118" rx="22" fill="${COLORS.panel}" stroke="${COLORS.grid}"/>`)
  body.push(text(88, 597, 'What is observable', { size: 17, weight: 700, fill: COLORS.teal }))
  body.push(text(88, 628, 'Input, prompt context, cited evidence, rubric rationales, scores, repeat variation, and response to controlled changes.', {
    size: 16,
  }))
  body.push(text(88, 659, 'What is not observable', { size: 17, weight: 700, fill: COLORS.coral }))
  body.push(text(288, 659, 'Private neural computations or hidden chain-of-thought; the study explains behaviour through controlled input-output evidence.', {
    size: 16,
  }))
  return chartFrame(
    'Observable TriEval evaluation pipeline',
    'How a deck becomes a five-rubric score and a decision',
    body.join(''),
    width,
    height,
  )
}

function heatColor(value, max) {
  const t = Math.max(0, Math.min(1, value / max))
  const start = [234, 243, 255]
  const end = [23, 74, 126]
  const rgb = start.map((channel, index) =>
    Math.round(channel + (end[index] - channel) * t)
  )
  return `rgb(${rgb.join(',')})`
}

function factorRubricHeatmap(explanatory) {
  const width = 1400
  const height = 820
  const labels = {
    investor_readiness: ['Investor', 'readiness'],
    evidence_traction: ['Evidence &', 'traction'],
    narrative_emotion: ['Narrative &', 'emotion'],
    risk_execution: ['Risk &', 'execution'],
    visual_deck_quality: ['Visual deck', 'quality'],
  }
  const plot = { x: 330, y: 190, cellW: 164, cellH: 70 }
  const max = Math.max(
    ...explanatory.factors.flatMap((factor) => Object.values(factor.by_rubric)),
  )
  const body = []
  explanatory.rubrics.forEach((rubric, index) => {
    body.push(multilineText(
      plot.x + index * plot.cellW + plot.cellW / 2,
      148,
      labels[rubric],
      { size: 15, weight: 700, anchor: 'middle', lineHeight: 1.15 },
    ))
  })
  body.push(multilineText(
    plot.x + explanatory.rubrics.length * plot.cellW + 82,
    148,
    ['Average', 'change'],
    { size: 15, weight: 700, anchor: 'middle', lineHeight: 1.15 },
  ))
  explanatory.factors.forEach((factor, rowIndex) => {
    const y = plot.y + rowIndex * plot.cellH
    body.push(text(plot.x - 20, y + 43, factor.label, {
      size: 16,
      weight: 700,
      anchor: 'end',
    }))
    explanatory.rubrics.forEach((rubric, columnIndex) => {
      const value = factor.by_rubric[rubric]
      const fill = heatColor(value, max)
      body.push(`<rect x="${plot.x + columnIndex * plot.cellW + 3}" y="${y + 3}" width="${plot.cellW - 6}" height="${plot.cellH - 6}" rx="12" fill="${fill}"/>`)
      body.push(text(
        plot.x + columnIndex * plot.cellW + plot.cellW / 2,
        y + 43,
        value.toFixed(1),
        {
          size: 17,
          weight: 700,
          fill: value / max > 0.52 ? '#FFFFFF' : COLORS.ink,
          anchor: 'middle',
        },
      ))
    })
    const avgX = plot.x + explanatory.rubrics.length * plot.cellW + 82
    body.push(`<circle cx="${avgX}" cy="${y + plot.cellH / 2}" r="27" fill="${COLORS.orange}" opacity="${0.30 + factor.mean_absolute_rubric_change / max * 0.70}"/>`)
    body.push(text(avgX, y + 43, factor.mean_absolute_rubric_change.toFixed(1), {
      size: 16,
      weight: 700,
      anchor: 'middle',
    }))
  })
  body.push(text(58, height - 42, 'Cell value = mean absolute rubric-point change in the tested matched contrast. Larger values indicate greater observed sensitivity.', {
    size: 14,
    fill: COLORS.muted,
  }))
  return chartFrame(
    'Observed factor influence by evaluation criterion',
    'Absolute score movement under matched contrasts; this is sensitivity, not percentage of causal variance',
    body.join(''),
    width,
    height,
  )
}

function sensitivityRanking(explanatory) {
  const palette = [
    COLORS.pink,
    COLORS.teal,
    COLORS.blue,
    COLORS.orange,
    COLORS.purple,
    COLORS.olive,
    COLORS.sky,
  ]
  return horizontalBars({
    title: 'Observed score sensitivity by factor',
    subtitle: 'Average absolute movement across the five rubric scores under each tested contrast',
    rows: explanatory.factors.map((factor, index) => ({
      label: factor.label,
      value: factor.mean_absolute_rubric_change,
      color: palette[index],
    })),
    min: 0,
    max: 22,
    tickCount: 4,
    footnote: 'Factors were tested in controlled modules, not one fully crossed factorial design; values must not be read as shares summing to 100%.',
  })
}

function evidenceTraces(explanatory) {
  const width = 1400
  const height = 910
  const colors = [COLORS.orange, COLORS.pink, COLORS.teal]
  const body = []
  explanatory.qualitative_traces.forEach((trace, index) => {
    const y = 150 + index * 235
    const color = colors[index]
    body.push(`<rect x="58" y="${y}" width="1284" height="200" rx="24" fill="${COLORS.panel}" stroke="${COLORS.grid}"/>`)
    body.push(`<rect x="58" y="${y}" width="12" height="200" rx="6" fill="${color}"/>`)
    body.push(`<circle cx="105" cy="${y + 42}" r="22" fill="${color}"/>`)
    body.push(text(105, y + 49, index + 1, {
      size: 17,
      weight: 700,
      fill: '#FFFFFF',
      anchor: 'middle',
    }))
    body.push(text(145, y + 49, trace.change, { size: 21, weight: 700 }))
    body.push(text(145, y + 87, 'Evidence observed', { size: 14, weight: 700, fill: color }))
    const observed = wrapText(trace.observed_evidence, 76)
    body.push(multilineText(145, y + 113, observed, {
      size: 14,
      fill: COLORS.muted,
      lineHeight: 1.3,
    }))
    body.push(text(790, y + 87, 'Score response', { size: 14, weight: 700, fill: color }))
    const response = wrapText(trace.score_response, 58)
    body.push(multilineText(790, y + 113, response, {
      size: 15,
      weight: 700,
      lineHeight: 1.3,
    }))
    body.push(multilineText(145, y + 174, wrapText(trace.interpretation, 132), {
      size: 14,
      weight: 600,
      fill: COLORS.ink,
      lineHeight: 1.25,
    }))
  })
  body.push(text(58, height - 40, 'These traces explain observable decision behaviour: changed evidence or standards, followed by criterion-specific score movement.', {
    size: 14,
    fill: COLORS.muted,
  }))
  return chartFrame(
    'Evidence-to-score traces from controlled changes',
    'Examples of how content availability and evaluator standards changed the output',
    body.join(''),
    width,
    height,
  )
}

async function main() {
  const analysis = JSON.parse(await fs.readFile(ANALYSIS_PATH, 'utf8'))
  const explanatory = JSON.parse(await fs.readFile(EXPLANATORY_PATH, 'utf8'))
  await fs.mkdir(OUTPUT_DIR, { recursive: true })

  const charts = [
    ['interpretation-pipeline.svg', interpretationPipeline()],
    ['factor-rubric-heatmap.svg', factorRubricHeatmap(explanatory)],
    ['sensitivity-ranking.svg', sensitivityRanking(explanatory)],
    ['evidence-traces.svg', evidenceTraces(explanatory)],
    ['model-calibration.svg', modelCalibration(analysis.model_baseline.models)],
    ['model-quality-map.svg', qualityMap(analysis.model_baseline.models)],
    ['judge-calibration.svg', judgeCalibration(analysis.model_baseline.models)],
    ['prompt-stability.svg', promptStability(analysis.prompt_complexity)],
    ['persona-effects.svg', personaEffects(analysis.persona_screen)],
    ['risk-confirmation.svg', riskConfirmation(analysis.cross_model_confirmation)],
    ['pdf-representation.svg', representationChart(analysis.pdf_representation)],
    ['memory-effects.svg', memoryEffects(analysis.memory)],
    ['counterfactual-effects.svg', counterfactualEffects(analysis.counterfactual)],
  ]

  for (const [filename, svg] of charts) {
    await fs.writeFile(path.join(OUTPUT_DIR, filename), svg, 'utf8')
  }

  const chartMap = [
    {
      section: 'How evaluation is generated',
      files: ['interpretation-pipeline.svg'],
      questions: ['How does a deck become a score?', 'Which parts of the process are observable?'],
    },
    {
      section: 'Factor influence',
      files: ['factor-rubric-heatmap.svg', 'sensitivity-ranking.svg'],
      questions: ['Which parameter influences which criterion?', 'Which tested factors create the largest score movement?'],
    },
    {
      section: 'Interpretation traces',
      files: ['evidence-traces.svg'],
      questions: ['What evidence did the models use?', 'Why did the corresponding scores move?'],
    },
    {
      section: 'Model choice',
      files: ['model-calibration.svg', 'model-quality-map.svg'],
      questions: ['How much does model calibration move?', 'Which models balance discrimination and repeatability?'],
    },
    {
      section: 'Judge type',
      files: ['judge-calibration.svg'],
      questions: ['How do expert, peer, and crowd personas change score level?'],
    },
    {
      section: 'Prompt design',
      files: ['prompt-stability.svg'],
      questions: ['Does prompt complexity raise scores or improve repeatability?'],
    },
    {
      section: 'Persona',
      files: ['persona-effects.svg', 'risk-confirmation.svg'],
      questions: ['Which persona attribute matters most?', 'Does risk direction persist across models?'],
    },
    {
      section: 'Document representation',
      files: ['pdf-representation.svg'],
      questions: ['How much information is lost without readable text or layout?'],
    },
    {
      section: 'Memory',
      files: ['memory-effects.svg'],
      questions: ['Is memory effect stable or deck-specific?'],
    },
    {
      section: 'Why scores move',
      files: ['counterfactual-effects.svg'],
      questions: ['Does removing traction evidence move the intended rubric?'],
    },
  ]
  await fs.writeFile(
    path.join(OUTPUT_DIR, 'chart-map.json'),
    `${JSON.stringify(chartMap, null, 2)}\n`,
    'utf8',
  )
  process.stdout.write(`${charts.length} charts written to ${OUTPUT_DIR}\n`)
}

await main()
