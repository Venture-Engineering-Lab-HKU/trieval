import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import type { ProviderCapabilities, ProviderUsage, WorkerJob, WorkerResult } from '@trieval/provider-contracts'
import { config } from '../config.ts'

type Json = Record<string, unknown>
const CODEX_REASONING_EFFORT = 'medium'

export class CodexAppServer {
  private child: ReturnType<typeof spawn> | null = null
  private nextId = 0
  private pending = new Map<number, {
    resolve: (value: Json) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  }>()
  private messages: Json[] = []
  private processError: Error | null = null
  private stderr = ''
  private waiters: Array<{
    predicate: (message: Json) => boolean
    resolve: (message: Json) => void
    reject: (error: Error) => void
  }> = []

  async start() {
    this.processError = null
    this.stderr = ''
    const child = spawn(config.codexBin, ['app-server', '--stdio'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env },
    })
    this.child = child
    child.once('error', (error) => {
      const processError = error as NodeJS.ErrnoException
      const message = processError.code === 'ENOENT'
        ? `Codex executable was not found at ${config.codexBin}`
        : `Codex app-server process error: ${error.message}`
      this.fail(new Error(message))
    })
    child.once('exit', (code, signal) => {
      if (this.child !== child) return
      const diagnostic = this.stderr.trim().slice(-1000)
      const suffix = diagnostic ? `: ${diagnostic}` : ''
      this.fail(new Error(`Codex app-server exited before responding (code=${code ?? 'null'}, signal=${signal ?? 'none'})${suffix}`))
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      this.stderr = `${this.stderr}${String(chunk)}`.slice(-4000)
    })
    const stdout = child.stdout
    const stdin = child.stdin
    if (!stdout || !stdin) throw new Error('Codex app-server pipes unavailable')
    createInterface({ input: stdout }).on('line', (line) => {
      try {
        const message = JSON.parse(line) as Json
        const id = typeof message.id === 'number' ? message.id : null
        if (id !== null && this.pending.has(id)) {
          this.pending.get(id)?.resolve(message)
          this.pending.delete(id)
          return
        }
        const waiterIndex = this.waiters.findIndex((waiter) => waiter.predicate(message))
        if (waiterIndex >= 0) {
          const waiter = this.waiters.splice(waiterIndex, 1)[0]
          waiter.resolve(message)
        } else {
          this.messages.push(message)
        }
      } catch {
        // Ignore non-JSON diagnostics; provider errors are reported by request timeout.
      }
    })
    await this.request('initialize', {
      clientInfo: { name: 'trieval-agent-worker', title: 'Trieval Agent Worker', version: config.workerVersion },
      capabilities: { optOutNotificationMethods: ['item/agentMessage/delta', 'item/reasoning/summaryTextDelta'] },
    })
    stdin.write(`${JSON.stringify({ method: 'initialized', params: {} })}\n`)
  }

  async waitForMessage(predicate: (message: Json) => boolean, timeoutMs = 300_000): Promise<Json> {
    const queuedIndex = this.messages.findIndex(predicate)
    if (queuedIndex >= 0) return this.messages.splice(queuedIndex, 1)[0]

    return new Promise<Json>((resolve, reject) => {
      const waiter = { predicate, resolve, reject }
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter)
        if (index >= 0) this.waiters.splice(index, 1)
        reject(new Error('Codex did not complete the turn in time'))
      }, timeoutMs)
      this.waiters.push({
        predicate,
        resolve: (message) => {
          clearTimeout(timer)
          resolve(message)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
    })
  }

  async request(method: string, params: Json): Promise<Json> {
    if (this.processError) throw this.processError
    if (!this.child?.stdin) throw new Error('Codex app-server is not running')
    const id = ++this.nextId
    const response = new Promise<Json>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        const diagnostic = this.stderr.trim().slice(-1000)
        reject(new Error(`Codex did not answer ${method} in time${diagnostic ? `: ${diagnostic}` : ''}`))
      }, 30_000)
      this.pending.set(id, {
        timer,
        resolve: (value) => {
          clearTimeout(timer)
          if (value.error) reject(new Error(String((value.error as Json).message || 'Codex request failed')))
          else resolve((value.result as Json) || {})
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
    })
    try {
      this.child.stdin.write(`${JSON.stringify({ method, id, params })}\n`)
    } catch (error) {
      const pending = this.pending.get(id)
      this.pending.delete(id)
      pending?.reject(error instanceof Error ? error : new Error('Could not write to Codex app-server'))
    }
    return response
  }

  private fail(error: Error) {
    this.processError = error
    for (const [id, pending] of this.pending.entries()) {
      clearTimeout(pending.timer)
      pending.reject(error)
      this.pending.delete(id)
    }
    for (const waiter of this.waiters.splice(0)) waiter.reject(error)
  }

  stop() {
    const child = this.child
    this.child = null
    child?.kill()
    this.fail(new Error('Codex session stopped'))
    this.messages = []
    this.processError = null
    this.stderr = ''
  }
}

function accountLabel(account: Json): string | null {
  const value = account.account as Json | null | undefined
  if (!value) return null
  return typeof value.email === 'string' ? value.email : typeof value.id === 'string' ? value.id : 'Connected account'
}

export async function verifyCodex(): Promise<ProviderCapabilities> {
  const session = new CodexAppServer()
  try {
    await session.start()
    const account = await session.request('account/read', { refreshToken: false })
    const models = await session.request('model/list', { limit: 100, includeHidden: false })
    const availableModels = Array.isArray(models.data)
      ? models.data.flatMap((item) => typeof item === 'object' && item && typeof (item as Json).id === 'string' ? [(item as Json).id as string] : [])
      : []
    const accountValue = account.account as Json | null | undefined
    return {
      provider: 'codex',
      installed: true,
      authenticated: Boolean(accountValue),
      supported: true,
      auth_mode: typeof accountValue?.type === 'string' ? accountValue.type : 'chatgpt',
      account_label: accountLabel(account),
      default_model: availableModels[0] || null,
      available_models: availableModels,
      message: accountValue ? 'Codex app-server connection verified.' : 'Codex is installed but signed out.',
    }
  } finally {
    session.stop()
  }
}

function normalizedUsage(raw: unknown, durationMs: number): ProviderUsage {
  const envelope = raw && typeof raw === 'object' ? raw as Json : {}
  const value = envelope.total && typeof envelope.total === 'object'
    ? envelope.total as Json
    : envelope.last && typeof envelope.last === 'object'
      ? envelope.last as Json
      : envelope
  const number = (key: string) => typeof value[key] === 'number' ? value[key] as number : null
  const input = number('inputTokens') ?? number('input_tokens')
  const output = number('outputTokens') ?? number('output_tokens')
  const total = number('totalTokens') ?? number('total_tokens') ?? (input !== null && output !== null ? input + output : null)
  return {
    input_tokens: input,
    output_tokens: output,
    cached_input_tokens: number('cachedInputTokens') ?? number('cached_input_tokens'),
    reasoning_tokens: number('reasoningTokens') ?? number('reasoning_tokens') ?? number('reasoningOutputTokens'),
    total_tokens: total,
    duration_ms: durationMs,
    usage_confidence: total !== null ? 'provider_reported' : 'unavailable',
  }
}

function validateControlledInput(job: WorkerJob) {
  const input = job.input_reference
  const forbidden = ['file_url', 'original_file_url', 'source_url', 'pdf_url']
  if (forbidden.some((key) => key in input)) {
    throw new Error('Provider jobs may not receive original document URLs; use a controlled input bundle.')
  }
  if (!job.evaluation_job_id) return
  const representation = input.representation_id
  if (typeof input.input_bundle_id !== 'string' || typeof input.artifact_id !== 'string' || typeof input.artifact_sha256 !== 'string') {
    throw new Error('Evaluation provider job is missing its controlled input bundle metadata.')
  }
  if (typeof representation !== 'string' || representation === 'provider_native_pdf') {
    throw new Error('Provider-native PDF is not accepted by the Codex worker.')
  }
  if (!['text_linear', 'page_images', 'hybrid_text_plus_images', 'ocr_text_plus_images'].includes(representation)) {
    throw new Error(`Unsupported controlled representation: ${representation}`)
  }
  const pagePaths = input.page_storage_paths
  if (representation !== 'text_linear' && (!Array.isArray(pagePaths) || pagePaths.length === 0)) {
    throw new Error(`The ${representation} input bundle has no page images.`)
  }
}

async function materializeControlledPages(job: WorkerJob, workspace: string): Promise<string[]> {
  const input = job.input_reference
  const representation = String(input.representation_id || '')
  if (representation === 'text_linear') return []
  const deckId = typeof input.deck_id === 'string' ? input.deck_id : ''
  const storagePrefix = typeof input.storage_prefix === 'string' ? input.storage_prefix : ''
  const pagePaths = Array.isArray(input.page_storage_paths)
    ? input.page_storage_paths.filter((value): value is string => typeof value === 'string')
    : []
  if (!deckId || !storagePrefix || pagePaths.length === 0) throw new Error('Controlled page inputs are incomplete.')
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const pageDirectory = path.join(workspace, 'pages')
  await fs.mkdir(pageDirectory, { recursive: true })
  const localPaths: string[] = []
  for (const [index, storagePath] of pagePaths.entries()) {
    if (storagePath.includes('..') || storagePath.includes('\\') || !storagePath.startsWith(`${storagePrefix}/pages/`) || !storagePath.startsWith(`decks/${deckId}/`)) {
      throw new Error('The controlled input bundle contains an unrecognized storage path.')
    }
    const { data, error } = await db.storage.from('evaluation-inputs').download(storagePath)
    if (error || !data) throw new Error(`Could not load controlled page ${index + 1}: ${error?.message || 'missing artifact'}`)
    const extension = path.extname(storagePath).toLowerCase() || '.png'
    const localPath = path.join(pageDirectory, `page-${String(index + 1).padStart(4, '0')}${extension}`)
    await fs.writeFile(localPath, new Uint8Array(await data.arrayBuffer()))
    localPaths.push(localPath)
  }
  return localPaths
}

export async function executeCodex(job: WorkerJob): Promise<WorkerResult> {
  const session = new CodexAppServer()
  const startedAt = Date.now()
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'trieval-codex-job-'))
  try {
    validateControlledInput(job)
    const pagePaths = await materializeControlledPages(job, workspace)
    await session.start()
    const account = await session.request('account/read', { refreshToken: false })
    if (!account.account) throw new Error('Codex is signed out')

    const model = job.model_requested || null
    const prompt = typeof job.input_reference.prompt === 'string'
      ? job.input_reference.prompt
      : 'Reply with exactly TRIEVAL_CONNECTED.'
    const turnInput: Json[] = [{ type: 'text', text: prompt }]
    pagePaths.forEach((pagePath, index) => {
      turnInput.push({ type: 'text', text: `CONTROLLED DOCUMENT — page ${index + 1} of ${pagePaths.length}. The next image is this page.` })
      turnInput.push({ type: 'localImage', path: pagePath })
    })
    const outputSchema = job.input_reference.output_schema && typeof job.input_reference.output_schema === 'object'
      ? job.input_reference.output_schema as Json
      : undefined
    const thread = await session.request('thread/start', {
      ...(model ? { model } : {}),
      cwd: workspace,
      approvalPolicy: 'never',
      sandbox: 'read-only',
      ephemeral: true,
      serviceName: 'trieval-agent-worker',
      developerInstructions: 'Do not use tools or access the network. Use only the selected controlled text and ordered page images supplied in this turn. Return only the requested response.',
    })
    const threadId = typeof (thread.thread as Json | undefined)?.id === 'string' ? (thread.thread as Json).id as string : null
    if (!threadId) throw new Error('Codex did not return a thread ID')
    const turn = await session.request('turn/start', {
      threadId,
      input: turnInput,
      ...(model ? { model } : {}),
      effort: CODEX_REASONING_EFFORT,
      summary: 'none',
      approvalPolicy: 'never',
      sandboxPolicy: { type: 'readOnly' },
      ...(outputSchema ? { outputSchema } : {}),
    })
    const turnId = typeof (turn.turn as Json | undefined)?.id === 'string' ? (turn.turn as Json).id as string : null
    if (!turnId) throw new Error('Codex did not return a turn ID')

    let finalText: string | null = null
    let tokenUsage: unknown = null
    let durationMs: number | null = null
    for (;;) {
      const message = await session.waitForMessage(() => true)
      const method = typeof message.method === 'string' ? message.method : null
      const params = message.params && typeof message.params === 'object' ? message.params as Json : {}
      if (method === 'item/completed' && params.turnId === turnId) {
        const item = params.item && typeof params.item === 'object' ? params.item as Json : {}
        if (item.type === 'agentMessage' && item.phase === 'final_answer' && typeof item.text === 'string') {
          finalText = item.text
        }
      } else if (method === 'thread/tokenUsage/updated' && params.turnId === turnId) {
        tokenUsage = params.tokenUsage || null
      } else if (method === 'error') {
        const providerError = params.error && typeof params.error === 'object' ? params.error as Json : {}
        throw new Error(typeof providerError.message === 'string' ? providerError.message : 'Codex reported an error')
      } else if (method === 'turn/completed') {
        const completedTurn = params.turn && typeof params.turn === 'object' ? params.turn as Json : {}
        if (completedTurn.id !== turnId) continue
        if (typeof completedTurn.durationMs === 'number') durationMs = completedTurn.durationMs
        if (completedTurn.status !== 'completed') {
          const turnError = completedTurn.error && typeof completedTurn.error === 'object' ? completedTurn.error as Json : {}
          throw new Error(typeof turnError.message === 'string' ? turnError.message : `Codex turn ended with status ${String(completedTurn.status || 'unknown')}`)
        }
        break
      }
    }

    return {
      model,
      usage: normalizedUsage(tokenUsage, durationMs ?? Date.now() - startedAt),
      result: { provider: 'codex', thread_id: threadId, turn_id: turnId, text: finalText },
    }
  } finally {
    session.stop()
    await fs.rm(workspace, { recursive: true, force: true }).catch(() => undefined)
  }
}
