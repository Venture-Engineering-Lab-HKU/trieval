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
