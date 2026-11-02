// Operator-only provider check. Synthetic input; no database writes or browser.
// Run from apps/web with existing server configuration, never in offline suites.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { loadWebSource } from './test-support/load-web-source.mjs'

if (!process.argv.includes('--allow-provider-check')) throw new Error('Explicit --allow-provider-check authorization is required')
const { discoverCompetitors } = loadWebSource('lib/workspace/submissions/growth/research-provider.ts')
const { researchResultSchema } = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
const { researchFailure } = loadWebSource('lib/workspace/submissions/growth/research-errors.ts')
const requestId = randomUUID()
const context = {
  name: 'Synthetic Clinic Scheduler',
  description: 'Appointment scheduling software for small clinics that sends patient reminders and manages appointment queues.',
  customer: 'Small independent clinics', market: 'Healthcare scheduling software', geography: '',
}
const started = Date.now()
try {
  // discoverCompetitors makes at most two model calls and three searches, with
  // retries disabled. Do not add fixture accounts, uploads or saved records here.
  const result = researchResultSchema.parse(await discoverCompetitors(context, requestId))
  assert.ok(result.brief?.description, 'The business brief must be present')
  assert.ok(result.candidates.length, 'Expected source-backed competitors for the synthetic clinic-software pitch')
  console.log(JSON.stringify({ status: 'completed', elapsedMs: Date.now() - started,
    companies: result.candidates.map(item => item.companyName), programCount: result.opportunities.length,
    warnings: result.warnings }))
} catch (error) {
  const failure = researchFailure(error, 'discovery', requestId)
  console.error(JSON.stringify({ status: 'failed', elapsedMs: Date.now() - started, message: failure.message }))
  process.exitCode = 1
}
