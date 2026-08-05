import { approvalSummary, approvalTitle, requiresApproval } from '@/lib/assistant/approvals/policy'
import { now, uid } from '@/lib/assistant/runtime/state'
import { failure } from '@/lib/assistant/tools/results'
import { evaluatorPromptContractError } from '@/lib/evaluation/prompt-template'
import type { ToolExecution, ToolExecutorInput } from '@/lib/assistant/tools/types'

export async function executeTool(input: ToolExecutorInput): Promise<ToolExecution> {
  const tool = input.registry.get(input.call.name)
  if (!tool) {
    return {
      status: 'executed',
      result: failure(`Tool is not available on this surface: ${input.call.name}`),
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: input.call.name,
        status: 'failed',
        detail: 'not available',
      },
    }
  }

  if (requiresApproval(input.call)) {
    if (input.call.name === 'update_evaluator_prompt') {
      const contractError = evaluatorPromptContractError(input.call.arguments.promptTemplate)
      if (contractError) {
        return {
          status: 'executed',
          result: failure(contractError),
          event: {
            id: uid('tool'),
            name: input.call.name,
            label: tool.label,
            status: 'failed',
            detail: contractError,
          },
        }
      }
    }
    const request = {
      id: uid('approval'),
      toolCall: input.call,
      title: approvalTitle(input.call),
      summary: approvalSummary(input.call),
      status: 'pending' as const,
      createdAt: now(),
    }

    return {
      status: 'interrupted',
      request,
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: tool.label,
        status: 'interrupted',
        detail: 'approval required',
      },
    }
  }

  try {
    const result = await tool.execute(input.call.arguments, input.context)
    return {
      status: 'executed',
      result,
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: tool.label,
        status: result.ok ? 'completed' : 'failed',
        detail: result.ok ? result.message : result.error,
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      status: 'executed',
      result: failure(message),
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: tool.label,
        status: 'failed',
        detail: message,
      },
    }
  }
}

export async function executeApprovedTool(input: ToolExecutorInput): Promise<ToolExecution> {
  const tool = input.registry.get(input.call.name)
  if (!tool) {
    return {
      status: 'executed',
      result: failure(`Tool is not available on this surface: ${input.call.name}`),
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: input.call.name,
        status: 'failed',
        detail: 'not available',
      },
    }
  }

  try {
    const result = await tool.execute(input.call.arguments, input.context)
    return {
      status: 'executed',
      result,
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: tool.label,
        status: result.ok ? 'completed' : 'failed',
        detail: result.ok ? result.message : result.error,
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      status: 'executed',
      result: failure(message),
      event: {
        id: uid('tool'),
        name: input.call.name,
        label: tool.label,
        status: 'failed',
        detail: message,
      },
    }
  }
}
