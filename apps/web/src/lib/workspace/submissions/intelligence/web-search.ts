import { z } from 'zod'
import { DEEPSEEK_CONFIG, deepSeekKey } from '@/lib/llm/deepseek'
import { IntelligenceError } from './errors'

/** Fixed provider endpoints only. Never fetch a URL supplied by a model or a search result. */
export async function researchJson(endpoint: 'search' | 'model', body: unknown, fetcher: typeof fetch = fetch): Promise<unknown> {
  const search = endpoint === 'search', name = search ? 'Web search' : 'Company research'
  const key = search ? process.env.TAVILY_API_KEY : deepSeekKey()
  if (!key) throw new IntelligenceError(`${name} is not configured on this deployment.`, 503, 'configuration')
  const signal = AbortSignal.timeout(search ? 30_000 : 60_000)
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    const response = await fetcher(search ? 'https://api.tavily.com/search' : `${DEEPSEEK_CONFIG.baseUrl}/chat/completions`, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(body),
    })
    if (!response.ok) {
      await response.body?.cancel()
      if ([401, 403].includes(response.status)) throw new IntelligenceError(`${name} is unavailable because its server credentials were rejected. Please contact your workspace administrator.`, 503, 'configuration')
      if ([429, 432, 433].includes(response.status)) throw new IntelligenceError(`${name} has reached its current usage limit. Your saved results are still available.`, 429, 'quota')
      throw new IntelligenceError(`${name} could not complete the request. Your saved results are still available.`, 502, 'provider')
    }
    reader = response.body?.getReader()
    if (!reader) throw new IntelligenceError(`${name} returned an unreadable response.`, 502)
    const chunks: Uint8Array[] = []; let size = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 1_500_000) throw new IntelligenceError(`${name} returned too much data. Try a narrower brief.`, 502)
      chunks.push(value)
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    catch { throw new IntelligenceError(`${name} returned an unreadable response. Your saved results are still available.`, 502) }
  } catch (error) {
    if (error instanceof IntelligenceError) throw error
    throw new IntelligenceError(`${name} was interrupted or took too long. Your saved results are still available.`, signal.aborted ? 504 : 502)
  } finally { if (reader) { await reader.cancel().catch(() => {}); reader.releaseLock() } }
}

const searchResponse = z.object({ results: z.array(z.unknown()).max(30) })
export async function searchWeb(query: string, options: { domains?: readonly string[]; limit: number }, fetcher: typeof fetch = fetch) {
  const result = searchResponse.safeParse(await researchJson('search', {
    query, topic: 'general', search_depth: 'basic', max_results: options.limit,
    include_answer: false, include_raw_content: false, include_images: false, auto_parameters: false,
    ...(options.domains ? { include_domains: options.domains } : {}),
  }, fetcher))
  if (!result.success) throw new IntelligenceError('Web search returned incomplete results. Your saved results are still available.', 502)
  return result.data
}

export async function researchModel(instructions: string, input: unknown, fetcher: typeof fetch = fetch) {
  const result = z.object({ choices: z.array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string().nullable() }) })).min(1) })
    .safeParse(await researchJson('model', {
      model: DEEPSEEK_CONFIG.model, thinking: { type: 'disabled' },
      temperature: 0.2, max_tokens: 5000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: instructions }, { role: 'user', content: JSON.stringify(input) }],
    }, fetcher))
  if (!result.success || result.data.choices[0].finish_reason !== 'stop' || !result.data.choices[0].message.content) {
    throw new IntelligenceError('Company research did not return a complete answer. Your saved results are still available.', 502)
  }
  try { return JSON.parse(result.data.choices[0].message.content) as unknown }
  catch { throw new IntelligenceError('Company research returned an unreadable answer. Your saved results are still available.', 502) }
}
