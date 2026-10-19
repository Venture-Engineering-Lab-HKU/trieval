import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import {
  buildJudgeOwnedReviewerEvaluations,
  DEFAULT_PITCH_DECK_JUDGE_IDS,
} from '../src/lib/evaluation-agent/judge-owned-scoring.ts'
import { readSharedEvidence } from '../src/lib/evaluation-agent/shared-evidence-reader.ts'
import { getVenturePitchReviewRubrics } from '../src/lib/profiles/default-venture-profile.ts'

const defaultFile = 'public/examples/blossomtech.pdf'
const filePath = resolve(process.cwd(), process.argv[2] || defaultFile)
const bytes = new Uint8Array(await readFile(filePath))
const sha256 = createHash('sha256').update(bytes).digest('hex')
const profilePath = resolve(process.cwd(), '../../research/studies/model-reliability/pipelines/pitch-panel/judge-scoring-profiles.json')
const profiles = JSON.parse(readFileSync(profilePath, 'utf8')).judges
const names = {
  J101: ['Maya', 'Early-Stage Vision Investor'],
  J102: ['Daniel', 'Financial Risk Reviewer'],
  J103: ['Priya', 'Technical Diligence Partner'],
  J104: ['Elena', 'Design Story Operator'],
  J105: ['Marcus', 'Market Adoption Reviewer'],
  J106: ['Nora', 'Product-Led Growth Reviewer'],
  J107: ['Isaac', 'Enterprise Sales Operator'],
  J108: ['Sofia', 'Impact & Mission Reviewer'],
  J109: ['Omar', 'Founder Resilience Reviewer'],
  J110: ['Lina', 'Data & Metrics Reviewer'],
}
const judges = DEFAULT_PITCH_DECK_JUDGE_IDS.map((judgeId) => {
  const profile = profiles[judgeId]
  const [name, roleLabel] = names[judgeId]
  return {
    judge_id: judgeId,
    name,
    role_label: roleLabel,
    title: roleLabel,
    expertise: profile.industry_focus.join(', '),
    personality: profile.decision_style,
    investment_strategy: profile.advancement_policy,
    years_in_vc: 0,
    current_workload: 0,
    traits: {
      strictness: profile.strictness,
      risk_tolerance: profile.risk_tolerance,
      experience_level: profile.experience_level,
      industry_focus: profile.industry_focus,
    },
  }
})
const rubrics = getVenturePitchReviewRubrics()
const startedAt = Date.now()
const ledger = await readSharedEvidence({
  rubrics,
  settings: {
    evaluation_metrics: [],
    evaluation_prompt_template: '',
    default_llm_provider: 'openai-gpt-oss-120b',
    guidance_prompt: '',
    rejection_reasons: [],
  },
  material: {
    fileUrl: `file://${filePath}`,
    fileName: basename(filePath),
    mimeType: 'application/pdf',
  },
  pdfBytes: bytes,
})
const first = buildJudgeOwnedReviewerEvaluations({ judges, rubrics, ledger, evaluationDepth: 'detailed' })
const second = buildJudgeOwnedReviewerEvaluations({ judges, rubrics, ledger, evaluationDepth: 'detailed' })
const matrix = first.map((review) => ({
  judge_id: review.judge.judge_id,
  judge_name: review.judge.name,
  scores: Object.fromEntries(review.rubric_evaluations.map((row) => [row.rubric_id, row.overall_score])),
}))
const numeric = matrix.flatMap((row) => Object.values(row.scores)).filter((value) => typeof value === 'number')

console.log(JSON.stringify({
  contract: 'judge-owned-provider-smoke-v1',
  source: { file_name: basename(filePath), sha256 },
  provider_calls: rubrics.length * 3,
  elapsed_seconds: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
  evidence: {
    categories: ledger.categories.length,
    criteria: ledger.categories.reduce((sum, category) => sum + category.criteria.length, 0),
    unavailable: ledger.categories.flatMap((category) => category.criteria).filter((criterion) => criterion.level === null).length,
  },
  output: {
    judge_category_rows: numeric.length,
    distinct_scores: new Set(numeric).size,
    minimum: numeric.length ? Math.min(...numeric) : null,
    maximum: numeric.length ? Math.max(...numeric) : null,
    deterministic_repeat: JSON.stringify(first) === JSON.stringify(second),
    matrix,
  },
}, null, 2))
