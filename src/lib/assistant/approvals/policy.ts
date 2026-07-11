import type { ToolCall, ToolName } from '@/lib/assistant/runtime/state'

const APPROVAL_GATED_TOOLS = new Set<ToolName>([
  'update_rubric',
  'update_evaluator_prompt',
  'update_judges',
])

export function requiresApproval(call: ToolCall) {
  return APPROVAL_GATED_TOOLS.has(call.name)
}

export function approvalTitle(call: ToolCall) {
  if (call.name === 'update_rubric') return 'Review rubric update'
  if (call.name === 'update_evaluator_prompt') return 'Review evaluator prompt update'
  if (call.name === 'update_judges') return 'Review judge group update'
  return 'Review change'
}

export function approvalSummary(call: ToolCall) {
  if (call.name === 'update_rubric') {
    const metrics = Array.isArray(call.arguments.metrics) ? call.arguments.metrics.length : 0
    return `${metrics} rubric metric${metrics === 1 ? '' : 's'} will replace the current rubric.`
  }
  if (call.name === 'update_evaluator_prompt') {
    return 'The evaluator prompt used by AI judges will be replaced.'
  }
  if (call.name === 'update_judges') {
    const judges = Array.isArray(call.arguments.judges) ? call.arguments.judges.length : 0
    return `${judges} judge${judges === 1 ? '' : 's'} will replace the current judge group.`
  }
  return 'This change needs approval before it is applied.'
}
