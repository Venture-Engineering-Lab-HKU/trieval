import assert from 'node:assert/strict'

const argument = process.argv.find(value => value.startsWith('--origin='))
if (!argument) throw new Error('Usage: node scripts/crunchbase-connection-check.mjs --origin=https://your-deployment.example')
const origin = new URL(argument.slice('--origin='.length)).origin
if (!origin.startsWith('https://')) throw new Error('Use the HTTPS deployment origin.')
const read = async url => {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) })
  assert.match(response.headers.get('content-type') || '', /application\/json/, 'Expected JSON, not a hosting/login/HTML error page')
  return { response, body: await response.json() }
}
const metadata = await read(`${origin}/api/integrations/crunchbase/client`)
assert.equal(metadata.response.status, 200)
assert.equal(metadata.body.client_id, `${origin}/api/integrations/crunchbase/client`)
assert.deepEqual(metadata.body.redirect_uris, [`${origin}/api/user/integrations/crunchbase/callback`])
assert.equal(metadata.body.token_endpoint_auth_method, 'none')
const provider = await read('https://mcp.crunchbase.com/.well-known/oauth-authorization-server')
assert.equal(provider.response.status, 200)
assert.equal(provider.body.client_id_metadata_document_supported, true)
assert.ok(provider.body.code_challenge_methods_supported.includes('S256'))
for (const path of ['/api/user/integrations/crunchbase', '/api/user/versions/00000000-0000-4000-8000-000000000000/intelligence/companies', '/api/user/versions/00000000-0000-4000-8000-000000000000/intelligence/programs']) {
  const result = await read(`${origin}${path}`)
  assert.equal(result.response.status, 401, `Unauthenticated route must reject before any provider use: ${path}`)
}
console.log('PASS: public OAuth metadata, PKCE compatibility, and JSON authentication boundaries.')
console.log('No account login, charged data calls, saved-data writes, or browser session performed. Authenticated research is separate from these anonymous checks; Crunchbase is optional.')
