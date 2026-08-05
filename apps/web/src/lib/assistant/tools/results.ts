import type { ProfilePatch } from '@/lib/assistant/runtime/state'
import type { ToolFailure, ToolSuccess } from '@/lib/assistant/tools/types'

export function success(input: Omit<ToolSuccess, 'ok'> = {}): ToolSuccess {
  return { ok: true, ...input }
}

export function patch(patchValue: ProfilePatch, message?: string): ToolSuccess {
  return { ok: true, patch: patchValue, message }
}

export function failure(error: string, recoverable = true): ToolFailure {
  return { ok: false, error, recoverable }
}
