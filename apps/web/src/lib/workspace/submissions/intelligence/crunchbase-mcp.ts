import { IntelligenceError, providerFailure } from './errors'
import { MCP_URL } from './crunchbase-oauth'

const MAX_RESPONSE = 1_500_000
type ObjectValue = Record<string, unknown>
export const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {}

/** Streamable HTTP may return JSON or SSE. Stop at our response, not at EOF of a live stream. */
export async function readRpcResponse(response: Response, id: string) {
  const type = response.headers.get('content-type') || ''
  if (!response.body || !/application\/json|text\/event-stream/i.test(type)) throw new IntelligenceError('Crunchbase returned an unreadable response. Try again.', 502)
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let buffer = '', size = 0
  const parse = (raw: string) => {
    try {
      const message = object(JSON.parse(raw))
      return message.id === id ? message : null
    } catch { throw new IntelligenceError('Crunchbase returned an incomplete response. Try again.', 502) }
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (value) { size += value.byteLength; buffer += decoder.decode(value, { stream: !done }) }
      if (size > MAX_RESPONSE) throw new IntelligenceError('Crunchbase returned too much data. Narrow your search.', 422)
      if (type.includes('text/event-stream')) {
        buffer = buffer.replace(/\r\n/g, '\n')
        let boundary: number
        while ((boundary = buffer.indexOf('\n\n')) !== -1) {
          const event = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2)
          const payload = event.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
          if (payload && payload !== '[DONE]') { const message = parse(payload); if (message) return message }
        }
      }
      if (done) break
    }
    if (type.includes('application/json')) { const message = parse(buffer); if (message) return message }
    throw new IntelligenceError('Crunchbase did not finish its response. Your saved results are retained.', 502)
  } finally { await reader.cancel().catch(() => undefined) }
}

export class CrunchbaseMcp {
  private session: string | null = null
  private protocol = '2025-06-18'
  private schemas = new Map<string, ObjectValue>()
  private deadline = AbortSignal.timeout(135_000)
  consumedTokens: number | null = 0
  exhausted = false
  constructor(private readonly accessToken: string, private readonly fetcher: typeof fetch = fetch) {}
  private headers() {
    return { Authorization: `Bearer ${this.accessToken}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': this.protocol, ...(this.session ? { 'Mcp-Session-Id': this.session } : {}) }
  }
  private async rpc(method: string, params?: unknown, notification = false) {
    const id = crypto.randomUUID()
    let response: Response
    try {
      response = await this.fetcher(MCP_URL, { method: 'POST', headers: this.headers(), redirect: 'error', cache: 'no-store',
        body: JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, ...(params ? { params } : {}) }), signal: AbortSignal.any([this.deadline, AbortSignal.timeout(55_000)]) })
    } catch { throw new IntelligenceError('Crunchbase took too long to respond. Try again; your saved results are retained.', 504) }
    if (!response.ok) providerFailure(response.status, 'Crunchbase')
    const session = response.headers.get('mcp-session-id')
    if (session) this.session = session
    if (notification) { await response.body?.cancel(); return {} }
    const message = await readRpcResponse(response, id)
    if (message.error) throw new IntelligenceError('Crunchbase could not process this search. Try a more specific description.', 502)
    if (!message.result || typeof message.result !== 'object') throw new IntelligenceError('Crunchbase returned no readable result.', 502)
    return object(message.result)
  }
  async connect() {
    const initialized = await this.rpc('initialize', { protocolVersion: this.protocol, capabilities: {}, clientInfo: { name: 'trieval', version: '1.0.0' } })
    if (typeof initialized.protocolVersion !== 'string') throw new IntelligenceError('Crunchbase could not establish a compatible connection.', 502)
    this.protocol = initialized.protocolVersion
    await this.rpc('notifications/initialized', undefined, true)
    let cursor: unknown
    for (let page = 0; page < 3; page++) {
      const result = await this.rpc('tools/list', cursor ? { cursor } : {})
      if (!Array.isArray(result.tools)) throw new IntelligenceError('Crunchbase did not provide its search tools.', 502)
      for (const item of result.tools) { const tool = object(item); if (typeof tool.name === 'string') this.schemas.set(tool.name, object(tool.inputSchema)) }
      if (!result.nextCursor) return
      if (result.nextCursor === cursor) break
      cursor = result.nextCursor
    }
  }
  async call(name: 'cb_metering_get_state' | 'cb_expert_build_search' | 'cb_search_query', args: ObjectValue) {
    if (this.exhausted && name !== 'cb_metering_get_state') throw new IntelligenceError('Your Crunchbase data allowance is exhausted. Saved results remain available.', 429, 'quota')
    const schema = this.schemas.get(name)
    if (!schema) throw new IntelligenceError('This Crunchbase connection does not offer the required search tool.', 409, 'capability')
    const required = Array.isArray(schema.required) ? schema.required : []
    if (required.some(key => typeof key === 'string' && !(key in args))) throw new IntelligenceError('Crunchbase changed its search requirements. The integration needs an update.', 502)
    const result = await this.rpc('tools/call', { name, arguments: args })
    const usage = object(object(result._meta)['cb/data_tokens'])
    if (name !== 'cb_metering_get_state') this.consumedTokens = this.consumedTokens !== null && typeof usage.consumed === 'number' && usage.consumed >= 0 ? this.consumedTokens + usage.consumed : null
    this.exhausted ||= usage.exhausted === true
    const payload = object(result.structuredContent), error = object(payload.error)
    if (result.isError || payload.error) {
      if (/DATA_TOKENS_(EXHAUSTED|DENIED|REFUSED)/.test(String(error.code || '')) || this.exhausted) throw new IntelligenceError('Your Crunchbase data allowance is unavailable. Saved results remain available.', 429, 'quota')
      throw new IntelligenceError('Crunchbase could not complete this search. Refine the description and try again.', 502)
    }
    if (!result.structuredContent) throw new IntelligenceError('Crunchbase returned a summary without structured company data.', 502)
    return payload
  }
  async close() {
    if (!this.session) return
    await this.fetcher(MCP_URL, { method: 'DELETE', headers: this.headers(), redirect: 'error', signal: AbortSignal.timeout(2000) }).then(response => response.body?.cancel()).catch(() => undefined)
  }
}
