export const PROVIDERS = ['codex', 'claude_code', 'gemini_cli', 'antigravity'] as const
export type Provider = (typeof PROVIDERS)[number]

export const PROVIDER_LABELS: Record<Provider, string> = {
  codex: 'Codex',
  claude_code: 'Claude Code',
  gemini_cli: 'Gemini CLI',
  antigravity: 'Antigravity',
}

export type ProviderStatus =
  | 'disconnected'
  | 'authenticating'
  | 'ready'
  | 'degraded'
  | 'paused'
  | 'error'

export type ProviderJobStatus =
  | 'queued'
  | 'leased'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancel_requested'
  | 'cancelled'
  | 'expired'

export type UsageConfidence = 'provider_reported' | 'estimated' | 'unavailable'

export type ProviderUsage = {
  input_tokens?: number | null
  output_tokens?: number | null
  cached_input_tokens?: number | null
  reasoning_tokens?: number | null
  total_tokens?: number | null
  duration_ms?: number | null
  usage_confidence: UsageConfidence
}

export type ProviderCapabilities = {
  provider: Provider
  installed: boolean
  authenticated: boolean
  supported: boolean
  auth_mode?: string | null
  account_label?: string | null
  default_model?: string | null
  available_models: string[]
  message?: string | null
}

export type WorkerJob = {
  provider_job_id: string
  evaluation_job_id?: string | null
  requested_by_user_id: string
  provider: Provider
  connection_id: string
  model_requested?: string | null
  model_resolved?: string | null
  status: ProviderJobStatus
  attempt_count: number
  max_attempts: number
  input_reference: Record<string, unknown>
  metadata: Record<string, unknown>
}

export type WorkerResult = {
  model?: string | null
  usage: ProviderUsage
  result?: unknown
}
