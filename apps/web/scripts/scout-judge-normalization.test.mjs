import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'

test('generated numeric traits, list focus and optional nulls retain the judge group through approval', async t => {
  const previous = process.env.GROQ_API_KEY
  process.env.GROQ_API_KEY = 'offline-fixture'
  t.after(() => { if (previous === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = previous })
  const judges = ['Customer', 'Market', 'Product'].map(name => ({ name, role_label: name, title: null, firm: null, expertise: `${name} evidence`, years_in_vc: 10, investment_strategy: 'Assess observable evidence against the rubric.', personality: 'Ask specific questions and explain uncertainty.', strictness: 4, risk_tolerance: 3, experience_level: 4, industry_focus: ['Startups', 'Technology'], authoring_mode: 'prompt', prompt_override: 'Evaluate only visible evidence, apply the active rubric independently, and explain missing evidence.' }))
  let calls = 0
  class OfflineGroq {
    chat = { completions: { create: async () => ({ choices: [{ message: { content: JSON.stringify(calls++ === 0 ? { mode: 'tool_call', answer: '', tool_call: { name: 'update_judges', arguments: { judges } } } : { answer: 'Review this judge group.', tags: ['Needs approval'] }) } }] }) } }
  }
  const { runProfileEditorAgent } = loadWebSource('lib/assistant/surfaces/profile-editor/agent.ts', {
    'groq-sdk': { __esModule: true, default: OfflineGroq },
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
