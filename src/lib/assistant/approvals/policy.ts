import type { ToolCall, ToolName } from '@/lib/assistant/runtime/state'

const APPROVAL_GATED_TOOLS = new Set<ToolName>([
  'add_rubric_metric',
  'update_rubric',
  'update_evaluator_prompt',
  'add_judge',
  'update_judges',
])

export function requiresApproval(call: ToolCall) {
  return APPROVAL_GATED_TOOLS.has(call.name)
}

export function approvalTitle(call: ToolCall) {
  if (call.name === 'update_rubric') return 'Review rubric update'
  if (call.name === 'add_rubric_metric') return 'Review rubric metric addition'
  if (call.name === 'update_evaluator_prompt') return 'Review evaluator prompt update'
  if (call.name === 'add_judge') return 'Review judge addition'
  if (call.name === 'update_judges') return 'Review judge group update'
  return 'Review change'
}

export function approvalSummary(call: ToolCall) {
  if (call.name === 'update_rubric') {
    const metrics = Array.isArray(call.arguments.metrics) ? call.arguments.metrics.length : 0
    return `${metrics} rubric metric${metrics === 1 ? '' : 's'} will replace the current rubric.`
  }
  if (call.name === 'add_rubric_metric') {
    const metric = call.arguments.metric
    const name = metric && typeof metric === 'object' && 'name' in metric && typeof metric.name === 'string'
      ? metric.name
      : 'a new rubric metric'
    return `${name} will be added and rubric weights will be rebalanced.`
  }
  if (call.name === 'update_evaluator_prompt') {
    return 'The evaluator prompt used by AI judges will be replaced.'
  }
  if (call.name === 'add_judge') {
    const judge = call.arguments.judge
    const name = judge && typeof judge === 'object' && 'name' in judge && typeof judge.name === 'string'
      ? judge.name
      : 'a new judge'
    return `${name} will be added to the current judge group.`
  }
  if (call.name === 'update_judges') {
    const judges = Array.isArray(call.arguments.judges) ? call.arguments.judges.length : 0
    return `${judges} judge${judges === 1 ? '' : 's'} will replace the current judge group.`
  }
  return 'This change needs approval before it is applied.'
}
