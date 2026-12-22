import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'

test('generated numeric traits, list focus and optional nulls retain the judge group through approval', async () => {
  const judges = ['Customer', 'Market', 'Product'].map(name => ({ name, role_label: name, title: null, firm: null, expertise: `${name} evidence`, years_in_vc: 10, investment_strategy: 'Assess observable evidence against the rubric.', personality: 'Ask specific questions and explain uncertainty.', strictness: 4, risk_tolerance: 3, experience_level: 4, industry_focus: ['Startups', 'Technology'], authoring_mode: 'prompt', prompt_override: 'Evaluate only visible evidence, apply the active rubric independently, and explain missing evidence.' }))
  let calls = 0
  // Scout answers with DeepSeek; an offline double stands in for it.
  const offlineDeepSeek = {
    DEEPSEEK_CONFIG: { model: 'deepseek-flash' },
    deepSeekConfigured: () => true,
    deepSeekChat: async (request) => {
      assert.equal(request.json, true)
      return { content: JSON.stringify(calls++ === 0 ? { mode: 'tool_call', answer: '', tool_call: { name: 'update_judges', arguments: { judges } } } : { answer: 'Review this judge group.', tags: ['Needs approval'] }), toolCalls: [], model: 'deepseek-flash', usage: null, finishReason: 'stop' }
    },
  }
  const { runProfileEditorAgent } = loadWebSource('lib/assistant/surfaces/profile-editor/agent.ts', {
    '@/lib/llm/deepseek': offlineDeepSeek,
    '@/lib/observability/opik': { withOpikSpan: async (_config, run) => run() },
  })
  const input = { sessionId: crypto.randomUUID(), message: 'Create three judges.', history: [], sources: [], currentSourceIds: [], surfaceContext: { surface: 'profile-editor', mode: 'create_profile', allowedTools: ['update_judges'], visibleState: { name: 'Fixture', purpose: 'Evaluate startup pitches', metrics: [], judges: [] } }, approvalDecision: null }
  const proposed = await runProfileEditorAgent(input)
  const request = proposed.approval_requests[0]
  assert.ok(request)
  assert.equal(request.toolCall.arguments.judges.length, 3)
  assert.equal(request.toolCall.arguments.judges[0].strictness, '4')
  assert.equal(request.toolCall.arguments.judges[0].industry_focus, 'Startups, Technology')
  const applied = await runProfileEditorAgent({ ...input, approvalDecision: { requestId: request.id, request, decision: 'approve' } })
  assert.equal(applied.status, 'Applied')
  assert.equal(applied.applied_patch.judges.length, 3)
  assert.equal(calls, 2)
})

const offline = reply => ({
  DEEPSEEK_CONFIG: { model: 'deepseek-flash' },
  deepSeekConfigured: () => true,
  deepSeekChat: async () => ({ content: reply(), toolCalls: [], model: 'deepseek-flash', usage: null, finishReason: 'stop' }),
})
const scout = deepSeek => loadWebSource('lib/assistant/surfaces/profile-editor/agent.ts', {
  '@/lib/llm/deepseek': deepSeek,
  '@/lib/observability/opik': { withOpikSpan: async (_config, run) => run() },
}).runProfileEditorAgent
const turn = (message, visibleState = {}) => ({ sessionId: crypto.randomUUID(), message, history: [], sources: [], currentSourceIds: [], approvalDecision: null,
  surfaceContext: { surface: 'profile-editor', mode: 'create_profile', allowedTools: ['read_profile', 'add_judge', 'update_judges', 'update_rubric'], visibleState: { name: 'Fixture', purpose: 'Judge climate decks', metrics: [], judges: [], ...visibleState } } })

test('a reply with one closing brace too many, or words after the object, is still read (the live "add a judge" failure)', async () => {
  const judge = { name: 'Helen', role_label: 'Utility Procurement Buyer', expertise: 'Procurement, tenders', investment_strategy: 'Rewards field data.', strictness: 5, risk_tolerance: 2 }
  for (const tail of ['}', '\n\nThat is the judge with a "quoted" word and a } brace.']) {
    let calls = 0
    const run = scout(offline(() => calls++ === 0
      ? JSON.stringify({ mode: 'tool_call', answer: '', tool_call: { name: 'add_judge', arguments: { judge } } }) + tail
      : JSON.stringify({ answer: 'Ready below.', tags: ['Needs approval'] })))
    const proposed = await run(turn('Add one more judge: a strict utility buyer.'))
    assert.equal(proposed.status, 'Needs approval', tail)
    assert.equal(proposed.approval_requests[0].toolCall.arguments.judge.name, 'Helen')
  }
})

test('judges Scout writes are put in the house style: first name, short lens, form mode, no long prompt, no invented firm', async () => {
  const judges = [
    { name: 'Dr. Mei-Ling Chan, PhD', role_label: 'Climate Impact Scientist', title: 'Principal', firm: 'Hong Kong climate-tech venture fund', expertise: 'GHG accounting, MRV', investment_strategy: 'Rewards baselines. Marks down vague claims.', personality: 'Precise.', strictness: 9, risk_tolerance: 0, experience_level: 5, industry_focus: ['Climate', 'Energy'], authoring_mode: 'prompt', prompt_override: 'You are the climate impact and technical diligence judge. '.repeat(12) },
    { name: 'Maya', role_label: '', title: 'Seed Investor', expertise: 'Seed rounds', investment_strategy: 'Rewards paid pilots.', strictness: '2', risk_tolerance: '5', prompt_override: 'Never reward decks with no customer named.' },
    { name: 'Kwok', role_label: 'Industrial Buyer' },
  ]
  let calls = 0
  const run = scout(offline(() => JSON.stringify(calls++ === 0 ? { mode: 'tool_call', answer: '', tool_call: { name: 'update_judges', arguments: { judges } } } : { answer: 'Ready below.', tags: ['Needs approval'] })))
  const [first, second, third] = (await run(turn('Create 3 judges.'))).approval_requests[0].toolCall.arguments.judges
  assert.deepEqual([first.name, first.role_label, first.firm, first.authoring_mode, first.prompt_override, first.strictness, first.risk_tolerance, first.industry_focus],
    ['Mei-Ling Chan', 'Climate Impact Scientist', '', 'form', '', '3', '3', 'Climate, Energy'])
  // A short rule the person asked for is kept; a missing lens falls back to the title.
  assert.deepEqual([second.role_label, second.prompt_override, second.strictness, second.risk_tolerance], ['Seed Investor', 'Never reward decks with no customer named.', '2', '5'])
  assert.deepEqual([third.expertise, third.investment_strategy, third.strictness], ['', '', '3'])
})

test('a request to change something is never answered with a read, even when it says "current" or "review"', async () => {
  const seen = []
  const run = scout({ ...offline(() => JSON.stringify(seen.length === 1
    ? { mode: 'tool_call', answer: '', tool_call: { name: 'update_judges', arguments: { judges: [{ name: 'Maya', role_label: 'Seed Investor' }, { name: 'Kwok', role_label: 'Buyer' }, { name: 'Priya', role_label: 'Scientist' }] } } }
    : { answer: 'Ready below.', tags: ['Needs approval'] })), deepSeekChat: async request => { seen.push(request); return { content: JSON.stringify(seen.length === 1
      ? { mode: 'tool_call', answer: '', tool_call: { name: 'update_judges', arguments: { judges: [{ name: 'Maya', role_label: 'Seed Investor' }, { name: 'Kwok', role_label: 'Buyer' }, { name: 'Priya', role_label: 'Scientist' }] } } }
      : { answer: 'Ready below.', tags: ['Needs approval'] }), toolCalls: [], model: 'deepseek-flash', usage: null, finishReason: 'stop' } } })
  const proposed = await run(turn('Now create 3 judges for the current template.'))
  assert.equal(proposed.tool_events[0].name, 'update_judges')
  assert.equal(proposed.approval_requests[0].toolCall.arguments.judges.length, 3)
  // A plain question about the template is still a read, with no change prepared.
  const read = await run(turn('What do you think about this template?'))
  assert.equal(read.tool_events[0].name, 'read_profile')
  assert.equal(read.approval_required, false)
})

test('Scout is shown only what the editor shows: no prompt text, score anchors or ids', async () => {
  const seen = []
  const run = scout({ ...offline(() => ''), deepSeekChat: async request => { seen.push(request.messages[1].content); return { content: JSON.stringify({ answer: 'Looks fine.', tags: ['Discussing'] }), toolCalls: [], model: 'deepseek-flash', usage: null, finishReason: 'stop' } } })
  await run(turn('What do you think about this template?', { promptTemplate: 'You are {{judge_name}}', metrics: [{ id: 'm1', name: 'Market', description: 'Who pays.', weight: 100, subcriteria: [{ name: 'Named customers' }], score_anchors: [{ score: 3, label: 'Weak', description: 'ANCHOR-TEXT' }] }],
    judges: [{ name: 'Maya', role_label: 'Seed Investor', expertise: 'Seed rounds', investment_strategy: 'Rewards pilots.', strictness: '2', risk_tolerance: '5', prompt_override: '' }] }))
  const context = seen.join('\n')
  assert.match(context, /"lens": "Seed Investor"/); assert.match(context, /"what_it_checks": "Who pays\."/)
  assert.doesNotMatch(context, /ANCHOR-TEXT|judge_name|promptTemplate|score_anchors/)
})

test('the applied reply and the approval card speak the app\'s words', async () => {
  const { approvalTitle, approvalSummary } = loadWebSource('lib/assistant/approvals/policy.ts')
  const call = (name, args) => ({ id: 't', name, arguments: args })
  assert.equal(approvalTitle(call('update_judges', {})), 'New judges')
  assert.equal(approvalSummary(call('update_judges', { judges: [{}, {}, {}] })), '3 judges will replace the ones in this template.')
  assert.equal(approvalTitle(call('update_rubric', {})), 'New scoring parts')
  assert.equal(approvalSummary(call('add_judge', { judge: { name: 'Helen' } })), "Helen will be added to this template's judges.")
  for (const name of ['update_rubric', 'add_rubric_metric', 'add_judge', 'update_judges']) assert.doesNotMatch(approvalTitle(call(name, {})) + approvalSummary(call(name, {})), /rubric|metric|judge group|profile/i)
})

test('Scout says a template is ready only when it can be saved: a name, weights at 100, at least 3 judges', async () => {
  const { validateProfile } = loadWebSource('lib/assistant/surfaces/profile-editor/validators.ts')
  const judge = name => ({ name, role_label: 'Lens', expertise: 'Area', investment_strategy: 'Rewards proof.' })
  const part = weight => ({ name: 'Part ' + weight, weight })
  assert.deepEqual(validateProfile({ name: 'T', metrics: [part(60), part(40)], judges: [judge('A'), judge('B'), judge('C')] }), { valid: true, errors: [], warnings: [] })
  const short = validateProfile({ name: 'T', metrics: [part(60), part(30)], judges: [judge('A'), { name: 'B', role_label: '', expertise: '', investment_strategy: '' }] })
  assert.equal(short.valid, false)
  assert.deepEqual(short.errors, ['Weights must add up to 100%, currently 90%.', 'A template needs at least 3 judges, currently 2.'])
  assert.deepEqual(short.warnings, ['B is missing lens, background, how they judge.'])
  assert.doesNotMatch(JSON.stringify(short), /prompt|rubric|metric|profile/i)
})
