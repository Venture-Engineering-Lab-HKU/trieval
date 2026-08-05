import { track } from 'opik'
import { runAssistant } from '@/lib/assistant/runtime/runner'
import { toProfileSurfaceContext } from '@/lib/assistant/surfaces/profile-editor/adapter'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'
import type { HistoryItem, SourceSummary } from '@/lib/assistant/runtime/state'

const sampleProfile: ProfileEditorState = {
  profile_id: 'opik-playground-profile',
  source_type: 'custom',
  name: 'Playground evaluation profile',
  description: 'Draft profile for testing Trieval Scout behavior.',
  purpose: 'Evaluate startup submissions with evidence-led scoring.',
  rubricName: 'Startup evaluation rubric',
  rubricDescription: 'Five metric rubric for pitch deck review.',
  metrics: [
    {
      id: 'problem_clarity',
      name: 'Problem clarity',
      description: 'Evaluates whether the deck explains the customer problem and target segment.',
      weight: 20,
      order: 1,
      min_score: 1,
      max_score: 10,
      score_step: 0.1,
      subcriteria: [],
      evidence_requirements: [],
      score_anchors: [],
      calibration_examples: [],
    },
    {
      id: 'solution_differentiation',
      name: 'Solution differentiation',
      description: 'Evaluates whether the product has a clear advantage over alternatives.',
      weight: 20,
      order: 2,
      min_score: 1,
      max_score: 10,
      score_step: 0.1,
      subcriteria: [],
      evidence_requirements: [],
      score_anchors: [],
      calibration_examples: [],
    },
    {
      id: 'market_opportunity',
      name: 'Market opportunity',
      description: 'Evaluates market size, timing, and customer urgency.',
      weight: 20,
      order: 3,
      min_score: 1,
      max_score: 10,
      score_step: 0.1,
      subcriteria: [],
      evidence_requirements: [],
      score_anchors: [],
      calibration_examples: [],
    },
    {
      id: 'traction',
      name: 'Traction and evidence',
      description: 'Evaluates demand proof, customer validation, and early results.',
      weight: 20,
      order: 4,
      min_score: 1,
      max_score: 10,
      score_step: 0.1,
      subcriteria: [],
      evidence_requirements: [],
      score_anchors: [],
      calibration_examples: [],
    },
    {
      id: 'team',
      name: 'Team execution',
      description: 'Evaluates founder-market fit and ability to execute.',
      weight: 20,
      order: 5,
      min_score: 1,
      max_score: 10,
      score_step: 0.1,
      subcriteria: [],
      evidence_requirements: [],
      score_anchors: [],
      calibration_examples: [],
    },
  ],
  promptName: 'Evaluator instructions',
  promptDescription: 'Evidence-led scoring prompt.',
  promptTemplate: [
    'You are {{judge_name}}, a careful evaluator reviewing the submitted material.',
    '',
    'Score the submission using the rubric below.',
    '',
    '{{criteria_list}}',
    '',
    'Use visible evidence from the material. Separate evidence from assumptions.',
  ].join('\n'),
  visualPromptTemplate: '',
  guidancePrompt: '',
  judges: [],
}

const sampleSources: Record<string, SourceSummary[]> = {
  sustainability: [
    {
      id: 'playground_source_sustainability_infographic',
      kind: 'pdf',
      name: 'Sustainable Fashion Infographic.pdf',
      summary: 'Scenario PDF text extracted. One-page environmental communication artifact with readable text.',
      text_excerpt: [
        'Check Material Certifications such as GOTS for organic fibers.',
        'Check the care label. Beware of blends like cotton-polyester because they are harder to recycle.',
        'Fashion Transparency Index rankings are based on public social and environmental disclosure.',
        'Consider climate change, textile waste, sustainable fashion choices, garment care, and recycling limitations.',
      ].join(' '),
      risk_tags: [],
    },
  ],
  venture: [
    {
      id: 'playground_source_venture_pitch',
      kind: 'pdf',
      name: 'Sample Venture Pitch Deck.pdf',
      summary: 'Scenario pitch deck text extracted. Startup claims a B2B workflow product with early pilots and unclear pricing.',
      text_excerpt: [
        'The company helps university accelerators evaluate startup submissions faster.',
        'Current traction includes three pilot programs, twenty submitted teams, and positive evaluator feedback.',
        'The pitch explains the workflow, AI reviewer panel, rubric customization, and reporting dashboard.',
        'Missing information includes pricing, sales pipeline, retention, and security requirements.',
      ].join(' '),
      risk_tags: [],
    },
  ],
}

const scenarioMessages: Record<string, string> = {
  intro: 'What can you do?',
  material: 'Could you understand this material first? Do not draft yet.',
  workflow: 'What kind of evaluation workflow should I use for this material?',
  rubric_only: 'Create only a rubric for this material. Do not create judges.',
  judge_only: 'Create only a judge group for this material. Do not create a full profile.',
  profile: 'What do you think about this profile?',
}

function safeJson<T>(value: string | undefined, fallback: T): T {
  if (!value?.trim()) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function normalizeSources(value: unknown): SourceSummary[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item): SourceSummary | null => {
      if (!item || typeof item !== 'object') return null
      const candidate = item as Partial<SourceSummary>
      if (!candidate.id || !candidate.name || !candidate.kind || !candidate.summary) return null
      return {
        id: String(candidate.id),
        kind: candidate.kind,
        name: String(candidate.name),
        summary: String(candidate.summary),
        text_excerpt: candidate.text_excerpt ? String(candidate.text_excerpt) : undefined,
        risk_tags: Array.isArray(candidate.risk_tags) ? candidate.risk_tags : [],
      }
    })
    .filter((source): source is SourceSummary => Boolean(source))
}

function resolveScenarioSources(scenario: string, includeSampleMaterial: boolean) {
  if (!includeSampleMaterial) return []
  return scenario === 'profile' || scenario === 'venture'
    ? sampleSources.venture
    : sampleSources.sustainability
}

async function runScoutPlaygroundAgent(
  message: string,
  scenario = 'material',
  includeSampleMaterial = true,
  sourcesJson = '',
  historyJson = ''
) {
  const trimmedScenario = scenario.trim() || 'material'
  const sourcesFromJson = normalizeSources(safeJson<unknown>(sourcesJson, []))
  const sources = sourcesFromJson.length
    ? sourcesFromJson
    : resolveScenarioSources(trimmedScenario, includeSampleMaterial)
  const history = safeJson<HistoryItem[]>(historyJson, [])
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
    .slice(-12)
  const resolvedMessage = message.trim() || scenarioMessages[trimmedScenario] || scenarioMessages.material
  const sessionId = `opik_playground_${crypto.randomUUID()}`

  const response = await runAssistant({
    sessionId,
    message: resolvedMessage,
    history,
    sources,
    surfaceContext: toProfileSurfaceContext({
      mode: 'edit_profile',
      profile: sampleProfile,
      pendingApprovals: [],
    }),
  })

  return {
    session_id: response.session_id,
    status: response.status,
    answer: response.messages.map((item) => item.content).join('\n\n'),
    messages: response.messages,
    approval_required: response.approval_required,
    approval_requests: response.approval_requests,
    applied_tool: response.applied_tool,
    applied_patch: response.applied_patch,
    tool_events: response.tool_events,
    sources: response.sources.map((source) => ({
      id: source.id,
      name: source.name,
      kind: source.kind,
      summary: source.summary,
      text_excerpt_length: source.text_excerpt?.length || 0,
      risk_tags: source.risk_tags,
    })),
  }
}

export const runTrievalScoutPlayground = track({
  name: 'runTrievalScoutPlayground',
  projectName: 'trieval-scout',
  entrypoint: true,
  params: [
    { name: 'message', type: 'string', presence: 'required' },
    { name: 'scenario', type: 'string', presence: 'optional' },
    { name: 'includeSampleMaterial', type: 'boolean', presence: 'optional' },
    { name: 'sourcesJson', type: 'string', presence: 'optional' },
    { name: 'historyJson', type: 'string', presence: 'optional' },
  ],
  enrichSpan: (result) => ({
    metadata: {
      status: result?.status,
      approval_required: Boolean(result?.approval_required),
      approval_count: result?.approval_requests?.length || 0,
      applied_tool: result?.applied_tool || null,
    },
  }),
}, runScoutPlaygroundAgent)
