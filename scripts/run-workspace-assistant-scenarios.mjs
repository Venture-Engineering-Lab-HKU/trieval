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
  form.append('task_state', JSON.stringify(state.taskState))
  form.append('surface_context', JSON.stringify({
    surface: 'profiles',
    entityType: 'profile',
    pageTitle: 'Evaluation profiles',
    availableActions: ['create_profile', 'edit_profile', 'create_rubric', 'edit_rubric', 'create_judges'],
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
    taskState: null,
  }

  console.log(`\n=== ${scenario.name} ===`)

  for (const turn of scenario.turns) {
    console.log(`\nUSER: ${turn.message}`)
    const body = await postTurn(state, turn)
    const assistantText = (body.messages || []).map((message) => message.content).join('\n\n')
    console.log(`ASSISTANT: ${assistantText}`)
    console.log(`STATUS: ${body.status}`)
    if (body.artifact?.type) console.log(`ARTIFACT: ${body.artifact.type}`)
    if (body.proposed_actions?.length) console.log(`ACTIONS: ${body.proposed_actions.map((action) => action.label).join(', ')}`)

    state.history.push({ role: 'user', content: turn.message })
    for (const message of body.messages || []) {
      state.history.push({ role: 'assistant', content: message.content })
    }
    state.history = state.history.slice(-12)
    state.knownSources = body.sources || state.knownSources
    state.taskState = body.task_state || state.taskState
  }
}

if (!cookie && !bearer) {
  console.warn('VCDECK_ASSISTANT_COOKIE or VCDECK_ASSISTANT_BEARER is not set. Authenticated routes may return 401.')
}

for (const scenario of scenarios) {
  await runScenario(scenario)
}
