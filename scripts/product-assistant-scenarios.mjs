#!/usr/bin/env node

const baseUrl = process.env.PRODUCT_ASSISTANT_BASE_URL || 'http://localhost:3000'
const endpoint = process.env.PRODUCT_ASSISTANT_ENDPOINT || '/api/dev/product-assistant'
const url = new URL(endpoint, baseUrl).toString()

function expect(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function postTurn(payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${data.error || 'assistant request failed'}`)
  }
  return data
}

async function runConversation(name, config) {
  const sessionId = `scenario_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`
  let taskState = null
  const history = []
  let last = null

  console.log(`\nScenario: ${name}`)

  for (const turn of config.turns) {
    last = await postTurn({
      session_id: sessionId,
      message: turn.message,
      history,
      sources: turn.sources || config.sources || [],
      surface_context: config.surfaceContext,
      task_state: taskState,
    })

    const assistantText = last.messages?.map((item) => item.content).join('\n') || ''
    console.log(`- user: ${turn.message}`)
    console.log(`  mode: ${last.task_state?.mode || '-'} / ${last.task_state?.readiness || '-'}`)
    console.log(`  assistant: ${assistantText.slice(0, 180).replace(/\s+/g, ' ')}${assistantText.length > 180 ? '...' : ''}`)

    history.push({ role: 'user', content: turn.message })
    for (const item of last.messages || []) {
      history.push({ role: 'assistant', content: item.content })
    }
    taskState = last.task_state || taskState
  }

  config.assert(last)
  console.log(`  passed: ${name}`)
}

const infographicSources = [
  {
    id: 'source_env_ocean',
    kind: 'pdf',
    name: 'ENVS1401 Climate Infographic.pdf',
    summary: 'PDF text extracted. 1 page. Ocean acidification infographic.',
    text_excerpt: 'CO2 ocean acidification. Carbon dioxide, carbonic acid, carbonate ions, hydrogen ions. The science below the surface.',
    risk_tags: [],
  },
  {
    id: 'source_env_fashion',
    kind: 'pdf',
    name: 'ENVS1401 Final Infographic.pdf',
    summary: 'PDF text extracted. 1 page. Sustainable fashion infographic.',
    text_excerpt: 'Check material certifications GOTS for organic fibers. Check the care label. Beware of blends like cotton polyester.',
    risk_tags: [],
  },
]

const scenarios = [
  {
    name: 'Profile greetings stay conversational',
    surfaceContext: {
      surface: 'profiles',
      entityType: 'profile',
      pageTitle: 'Evaluation profiles',
      availableActions: ['create_profile', 'create_rubric', 'create_judges'],
    },
    turns: [
      { message: 'hi' },
      { message: 'how are you?' },
      { message: 'give me your intro' },
    ],
    assert(last) {
      const assistantText = last.messages?.map((item) => item.content).join('\n') || ''
      expect(last.task_state?.surface === 'profiles', 'expected profiles surface')
      expect(last.task_state?.mode === 'help', 'expected greeting to stay in help mode')
      expect(!last.artifact, 'greeting should not create artifact')
      expect(!/need one more decision before drafting/i.test(assistantText), 'greeting should not trigger profile intake')
    },
  },
  {
    name: 'Profile page general recommendation stays help',
    surfaceContext: {
      surface: 'profiles',
      entityType: 'profile',
      pageTitle: 'Evaluation profiles',
      availableActions: ['create_profile', 'create_rubric', 'create_judges'],
    },
    turns: [
      { message: 'I want to think about my problem statement first. What do you recommend?' },
    ],
    assert(last) {
      const assistantText = last.messages?.map((item) => item.content).join('\n') || ''
      expect(last.task_state?.mode === 'help', 'expected general recommendation to stay in help mode')
      expect(!last.artifact, 'general recommendation should not create artifact')
      expect(!/need one more decision before drafting/i.test(assistantText), 'general recommendation should not trigger profile intake')
    },
  },
  {
    name: 'Profile page attached PDF gets scanned before actions',
    surfaceContext: {
      surface: 'profiles',
      entityType: 'profile',
      pageTitle: 'Evaluation profiles',
      availableActions: ['create_profile', 'create_rubric', 'create_judges'],
    },
    sources: [infographicSources[0]],
    turns: [
      { message: 'Okay, I have one PDF could you understand it' },
      { message: 'Did you scan the PDF?' },
    ],
    assert(last) {
      const assistantText = last.messages?.map((item) => item.content).join('\n') || ''
      expect(last.task_state?.mode === 'help', 'material discussion should not force profile mode')
      expect(!last.artifact, 'material discussion should not create artifact')
      expect(/scanned|readable text|attached material/i.test(assistantText), 'expected material scan acknowledgement')
      expect(/ENVS1401 Climate Infographic\.pdf/i.test(assistantText), 'expected source name in response')
      expect(!/If you want me to take an action/i.test(assistantText), 'material question should not get generic product help')
      expect(!/need one more decision before drafting/i.test(assistantText), 'material question should not trigger profile intake')
    },
  },
  {
    name: 'Dashboard guidance without material',
    surfaceContext: {
      surface: 'dashboard',
      pageTitle: 'Workspace dashboard',
      availableActions: ['create_submission', 'open_reviews', 'manage_teams'],
    },
    turns: [
      { message: 'I am new here. What should I do first?' },
    ],
    assert(last) {
      expect(last.task_state?.surface === 'dashboard', 'expected dashboard surface')
      expect(last.task_state?.mode === 'help', 'expected help mode')
      expect(!last.artifact, 'dashboard guidance should not create artifact')
    },
  },
  {
    name: 'Profile workflow accumulates brief and drafts',
    surfaceContext: {
      surface: 'profiles',
      entityType: 'profile',
      pageTitle: 'Evaluation profiles',
      availableActions: ['create_profile', 'create_rubric', 'create_judges'],
    },
    sources: infographicSources,
    turns: [
      { message: 'Scan these materials first.' },
      { message: 'I am not sure how to evaluate these. Let us discuss possible parameters.' },
      { message: 'Credibility is difficult to prove, so do not consider credibility right now.' },
      { message: 'Let us start with five judges. What judge perspectives make sense?' },
      { message: 'Use a simple 1-5 scoring style.' },
      { message: 'Draft the profile now.' },
    ],
    assert(last) {
      const brief = last.task_state?.workingBrief
      expect(last.artifact?.type === 'profile_draft', 'expected a profile draft')
      expect(brief?.excludedCriteria?.some((item) => /credibility/i.test(item)), 'expected credibility to be excluded')
      expect(brief?.judgeCount === 5, 'expected five judges in working brief')
      expect(last.artifact.profile.judges.length === 5, 'expected five drafted judges')
    },
  },
  {
    name: 'Team settings creates judges only',
    surfaceContext: {
      surface: 'team_settings',
      entityType: 'team',
      entityId: 'team_demo',
      entityName: 'Demo team',
      pageTitle: 'Team setup',
      availableActions: ['create_judges', 'edit_rubric', 'edit_prompt'],
    },
    turns: [
      { message: 'Create only judges for environmental infographic review, no rubric changes. Use 5 reviewers.' },
    ],
    assert(last) {
      expect(last.task_state?.mode === 'create_judges', 'expected create_judges mode')
      expect(last.proposed_actions?.some((item) => item.target === 'judges'), 'expected proposed judge action')
      expect(!last.artifact, 'judges-only flow should not create full profile artifact')
    },
  },
  {
    name: 'Submission setup explains evaluation mode',
    surfaceContext: {
      surface: 'submissions',
      pageTitle: 'New submission',
      availableActions: ['upload_material', 'select_profile', 'choose_evaluation_mode'],
    },
    turns: [
      { message: 'Should I use AI, human, or hybrid evaluation for my first submission?' },
    ],
    assert(last) {
      expect(last.task_state?.mode === 'submission_setup', 'expected submission_setup mode')
      expect(!last.artifact, 'submission advice should not create profile artifact')
    },
  },
  {
    name: 'Report explanation stays explanatory',
    surfaceContext: {
      surface: 'reports',
      entityType: 'report',
      entityId: 'report_demo',
      pageTitle: 'Evaluation report',
      availableActions: ['explain_score', 'compare_versions'],
    },
    turns: [
      { message: 'Why did this score look low, and what should I improve before resubmitting?' },
    ],
    assert(last) {
      expect(last.task_state?.mode === 'report_explanation', 'expected report_explanation mode')
      expect(!last.artifact, 'report explanation should not create profile artifact')
    },
  },
]

async function main() {
  console.log(`Product assistant scenario runner`)
  console.log(`Endpoint: ${url}`)

  for (const scenario of scenarios) {
    await runConversation(scenario.name, scenario)
  }

  console.log('\nAll product assistant scenarios passed.')
}

main().catch((error) => {
  console.error('\nScenario runner failed.')
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
