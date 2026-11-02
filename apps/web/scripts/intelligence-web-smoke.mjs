/** Opt-in only: synthetic input, at most two Groq calls and three Tavily searches. No database or browser. */
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadWebSource } from './test-support/load-web-source.mjs'

if (!process.argv.includes('--allow-provider-check')) {
  console.error('This check calls real providers. Obtain explicit approval, then pass --allow-provider-check.')
  process.exit(2)
}
assert.ok(process.env.TAVILY_API_KEY && process.env.GROQ_API_KEY, 'Existing Tavily and Groq server bindings are required.')
const calls = { model: 0, search: 0 }
const fixtures = []
const boundedFetch = async (url, init) => {
  const kind = url === 'https://api.tavily.com/search' ? 'search' : url === 'https://api.groq.com/openai/v1/chat/completions' ? 'model' : null
  assert.ok(kind, 'Unexpected provider endpoint')
  calls[kind]++
  assert.ok(calls[kind] <= (kind === 'model' ? 2 : 3), 'Approved provider-call bound exceeded')
  const response = await fetch(url, init)
  if (response.ok) {
    const copy = response.clone(), reader = copy.body.getReader(), chunks = []; let size = 0
    try {
      while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 1_500_000) throw Error('Response too large'); chunks.push(value) }
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      // Public synthetic test data only: never headers, credentials or model reasoning.
      fixtures.push({ kind, request: JSON.parse(init.body).query || JSON.parse(init.body).messages.map(message => ({ role: message.role, content: message.content })),
        result: kind === 'search' ? payload.results?.map(({ url, title, content }) => ({ url, title, content })) : payload.choices?.[0]?.message?.content })
    } catch { /* Diagnostics must not change the outcome of the tested request. */ }
    finally { void reader.cancel().catch(() => {}); reader.releaseLock() }
  }
  return response
}
const { findWebCompanies } = loadWebSource('lib/workspace/submissions/intelligence/web-companies.ts')
const { findPrograms } = loadWebSource('lib/workspace/submissions/intelligence/programs.ts')
const started = Date.now()
const checks = await Promise.allSettled([
  findWebCompanies('Clinic New is a synthetic business building appointment scheduling, patient reminders and practice management software for independent healthcare clinics.', boundedFetch),
  findPrograms('Early-stage healthcare software startups, Hong Kong or remote international accelerator programs', boundedFetch),
])
let failed = false
for (const [index, check] of checks.entries()) {
  const kind = index === 0 ? 'companies' : 'programs'
  if (check.status === 'rejected') {
    failed = true
    console.log(JSON.stringify({ kind, status: 'failed', message: typeof check.reason?.code === 'string' ? check.reason.message : 'The provider check did not complete.' }))
    continue
  }
  const items = check.value[kind]
  console.log(JSON.stringify({ kind, count: items.length,
    results: items.map(item => ({ name: item.name, url: item.sourceUrl, ...(kind === 'companies' ? { excerpt: item.description, overlap: item.relevance } : { applicationStatus: item.applicationStatus, deadline: item.deadlineDate }) })), notices: check.value.notices }))
  if (items.length < (kind === 'companies' ? 2 : 1)) failed = true
}
console.log(JSON.stringify({ passed: !failed, calls, elapsedMs: Date.now() - started,
  scope: 'Synthetic provider read only. No account login, database writes, stored submission data, browser, or dev server.' }))
const fixtureDirectory = await mkdtemp(join(tmpdir(), 'trieval-public-research-check-'))
const fixturePath = join(fixtureDirectory, 'responses.json')
await writeFile(fixturePath, JSON.stringify(fixtures), { mode: 0o600 })
console.log(JSON.stringify({ publicFixturePath: fixturePath }))
if (failed) process.exitCode = 1
