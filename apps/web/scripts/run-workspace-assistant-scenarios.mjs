#!/usr/bin/env node

const baseUrl = process.env.VCDECK_ASSISTANT_BASE_URL || 'http://localhost:3000'
const cookie = process.env.VCDECK_ASSISTANT_COOKIE || ''
const bearer = process.env.VCDECK_ASSISTANT_BEARER || ''

const source = {
  id: 'scenario_source_envs1401',
  kind: 'pdf',
  name: 'ENVS1401 Climate Change Infographic.pdf',
  summary: 'Scenario PDF text extracted. 1 page. 2k characters available for draft context.',
  text_excerpt: [
    'Check Material Certifications GOTS for organic fibers.',
    'Check the Care Label. Beware of blends like cotton-polyester, harder to recycle.',
    'Fashion Transparency Index brand rankings based on public social and environmental disclosure.',
    'Consider climate change, textile waste, sustainable fashion choices, garment care, and recycling limitations.',
  ].join(' '),
  risk_tags: [],
}

const sampleProfile = {
  profile_id: 'scenario_profile',
  source_type: 'custom',
  name: 'Scenario evaluation profile',
  description: 'Draft profile used by the assistant scenario runner.',
  purpose: 'Evaluate submissions with evidence-led scoring.',
  rubricName: 'Scenario rubric',
  rubricDescription: 'Five metric rubric.',
  metrics: [
    {
      id: 'problem_clarity',
      name: 'Problem clarity',
      description: 'Evaluates whether the material clearly explains the problem and audience.',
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
      id: 'solution_quality',
      name: 'Solution quality',
      description: 'Evaluates whether the solution is clear, differentiated, and credible.',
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
      id: 'evidence_quality',
      name: 'Evidence quality',
      description: 'Evaluates whether claims are backed by visible evidence.',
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
      id: 'execution_feasibility',
      name: 'Execution feasibility',
      description: 'Evaluates whether the plan is realistic and actionable.',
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
      id: 'risk_clarity',
      name: 'Risk clarity',
      description: 'Evaluates whether material surfaces important risks and gaps.',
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
    'You are {{judge_name}}, a careful evaluator reviewing submitted material.',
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

const scenarios = [
  {
    name: 'general conversation',
    turns: [
      { message: 'hi' },
      { message: 'give me your intro' },
      { message: 'how are you?' },
    ],
  },
  {
    name: 'material discussion before drafting',
    knownSources: [source],
    turns: [
      { message: 'I have one PDF. Could you understand it?' },
      { message: 'Did you scan the PDF?' },
      { message: 'What kind of evaluation do you think I should do for this?' },
    ],
  },
  {
    name: 'profile drafting with assistant-chosen defaults',
    knownSources: [source],
    turns: [
      { message: 'Use this PDF and create an evaluation profile. Choose sensible judges and scoring defaults, but do not save it automatically.' },
    ],
  },
  {
    name: 'exploration without material',
    turns: [
      { message: 'I want to evaluate student sustainability infographics, but I am not sure what criteria matter.' },
      { message: 'Recommend the workflow first. Do not draft yet.' },
    ],
  },
  {
    name: 'criteria revision memory',
    turns: [
      { message: 'I want to work on evaluations of fashion startups' },
      { message: 'First, I want to decide the evaluation criteria.' },
      { message: 'I think we should need 7 criteria for evaluation' },
      { message: 'Why are you still giving me 8 criteria? I said I need 7 criteria.' },
    ],
  },
]

function headers() {
  const result = {}
  if (cookie) result.cookie = cookie
  if (bearer) result.authorization = `Bearer ${bearer}`
  return result
}

async function postTurn(state, turn) {
  const form = new FormData()
  form.append('session_id', state.sessionId)
  form.append('message', turn.message)
  form.append('history', JSON.stringify(state.history))
  form.append('known_sources', JSON.stringify(state.knownSources))
  form.append('surface_context', JSON.stringify({
    surface: 'profile-editor',
    mode: 'edit_profile',
    entityId: state.profile.profile_id,
    entityName: state.profile.name,
    visibleState: state.profile,
    allowedTools: [
      'read_profile',
      'update_profile_details',
      'update_rubric',
      'update_evaluator_prompt',
      'update_judges',
      'validate_profile',
    ],
    pendingApprovals: state.pendingApprovals,
  }))

  const response = await fetch(`${baseUrl}/api/user/evaluation-profile-assistant`, {
    method: 'POST',
    headers: headers(),
    body: form,
  })
  const body = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new Error(`${response.status} ${JSON.stringify(body)}`)
  }

  return body
}

async function runScenario(scenario) {
  const state = {
    sessionId: `scenario_${crypto.randomUUID()}`,
    history: [],
    knownSources: scenario.knownSources || [],
    profile: structuredClone(sampleProfile),
    pendingApprovals: [],
  }

  console.log(`\n=== ${scenario.name} ===`)

  for (const turn of scenario.turns) {
    console.log(`\nUSER: ${turn.message}`)
    const body = await postTurn(state, turn)
    const assistantText = (body.messages || []).map((message) => message.content).join('\n\n')
    console.log(`ASSISTANT: ${assistantText}`)
    console.log(`STATUS: ${body.status}`)
    if (body.approval_requests?.length) console.log(`APPROVALS: ${body.approval_requests.map((request) => request.title).join(', ')}`)
    if (body.applied_tool) console.log(`APPLIED TOOL: ${body.applied_tool}`)

    state.history.push({ role: 'user', content: turn.message })
    for (const message of body.messages || []) {
      state.history.push({ role: 'assistant', content: message.content })
    }
    state.history = state.history.slice(-12)
    state.knownSources = body.sources || state.knownSources
    state.pendingApprovals = body.approval_requests || state.pendingApprovals
    if (body.applied_patch) state.profile = { ...state.profile, ...body.applied_patch }
  }
}

if (!cookie && !bearer) {
  console.warn('VCDECK_ASSISTANT_COOKIE or VCDECK_ASSISTANT_BEARER is not set. Authenticated routes may return 401.')
}

for (const scenario of scenarios) {
  await runScenario(scenario)
}
