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
  if (call.name === 'update_rubric') return 'New scoring parts'
  if (call.name === 'add_rubric_metric') return 'New scoring part'
  if (call.name === 'update_evaluator_prompt') return 'New judge instructions'
  if (call.name === 'add_judge') return 'New judge'
  if (call.name === 'update_judges') return 'New judges'
  return 'Review change'
}

export function approvalSummary(call: ToolCall) {
  if (call.name === 'update_rubric') {
    const metrics = Array.isArray(call.arguments.metrics) ? call.arguments.metrics.length : 0
    return `${metrics} scoring part${metrics === 1 ? '' : 's'} will replace the ones in this template.`
  }
  if (call.name === 'add_rubric_metric') {
    const metric = call.arguments.metric
    const name = metric && typeof metric === 'object' && 'name' in metric && typeof metric.name === 'string'
      ? metric.name
      : 'A new scoring part'
    return `${name} will be added and the weights rebalanced to total 100%.`
  }
  if (call.name === 'update_evaluator_prompt') {
    return 'The instructions the judges follow will be replaced.'
  }
  if (call.name === 'add_judge') {
    const judge = call.arguments.judge
    const name = judge && typeof judge === 'object' && 'name' in judge && typeof judge.name === 'string'
      ? judge.name
      : 'A new judge'
    return `${name} will be added to this template's judges.`
  }
  if (call.name === 'update_judges') {
    const judges = Array.isArray(call.arguments.judges) ? call.arguments.judges.length : 0
    return `${judges} judge${judges === 1 ? '' : 's'} will replace the ones in this template.`
  }
  return 'Accept to put this change in the template.'
}
