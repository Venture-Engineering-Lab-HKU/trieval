import type { ProfilePatch, SurfaceContext, ToolCall, ToolEvent, ToolName } from '@/lib/assistant/runtime/state'

export type ToolContext = {
  surfaceContext: SurfaceContext
}

export type ToolSuccess = {
  ok: true
  patch?: ProfilePatch
  data?: unknown
  message?: string
}

export type ToolFailure = {
  ok: false
  error: string
  recoverable?: boolean
}

export type ToolResult = ToolSuccess | ToolFailure

export type ToolDefinition = {
  name: ToolName
  label: string
  description: string
  execute: (args: Record<string, unknown>, context: ToolContext) => Promise<ToolResult> | ToolResult
}

export type ToolExecution =
  | { status: 'executed'; result: ToolResult; event: ToolEvent }
  | { status: 'interrupted'; request: import('@/lib/assistant/runtime/state').ApprovalRequest; event: ToolEvent }

export type ToolRegistry = Map<ToolName, ToolDefinition>

export type ToolExecutorInput = {
  call: ToolCall
  registry: ToolRegistry
  context: ToolContext
}
