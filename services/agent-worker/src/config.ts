import type { Provider } from '@trieval/provider-contracts'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

function csv(value: string | undefined, fallback: Provider[]): Provider[] {
  const values = (value || fallback.join(','))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean) as Provider[]
  return values
}

export const config = {
  supabaseUrl: required('SUPABASE_URL'),
  serviceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  workerName: process.env.TRIEVAL_WORKER_NAME || `worker-${process.pid}`,
  workerVersion: process.env.TRIEVAL_WORKER_VERSION || 'dev',
  pollMs: Number(process.env.TRIEVAL_WORKER_POLL_MS || 1500),
  leaseSeconds: Number(process.env.TRIEVAL_WORKER_LEASE_SECONDS || 900),
  controlHost: process.env.TRIEVAL_WORKER_CONTROL_HOST || '127.0.0.1',
  controlPort: Number(process.env.TRIEVAL_WORKER_CONTROL_PORT || 8787),
  controlSecret: process.env.TRIEVAL_WORKER_CONTROL_SECRET || '',
  webBaseUrl: process.env.TRIEVAL_WEB_BASE_URL || '',
  evaluationRequestTimeoutMs: Number(process.env.TRIEVAL_EVALUATION_REQUEST_TIMEOUT_MS || 330_000),
  pdftoppmBin: process.env.TRIEVAL_PDFTOPPM_BIN || 'pdftoppm',
  pdftotextBin: process.env.TRIEVAL_PDFTOTEXT_BIN || 'pdftotext',
  modalOcrEndpoint: process.env.MODAL_OCR_ENDPOINT || '',
  modalOcrSecret: process.env.MODAL_OCR_SECRET || '',
  ocrMaxPages: Number(process.env.OCR_MAX_PAGES || 40),
  supportedProviders: csv(process.env.TRIEVAL_WORKER_PROVIDERS, ['codex']),
  codexBin: process.env.TRIEVAL_CODEX_BIN || 'codex',
  claudeBin: process.env.TRIEVAL_CLAUDE_BIN || 'claude',
  geminiBin: process.env.TRIEVAL_GEMINI_BIN || 'gemini',
  antigravityBin: process.env.TRIEVAL_ANTIGRAVITY_BIN || 'agy',
}
