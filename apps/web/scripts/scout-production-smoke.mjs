// Explicit operator-run check. Uses synthetic material and an ephemeral account;
// credentials remain in memory. Never included in the offline test commands.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { loadWebSource } from './test-support/load-web-source.mjs'

const origin = new URL(process.argv.find(arg => arg.startsWith('https://')) || 'https://trieval.vercel.app')
if (!process.argv.includes('--allow-production-writes')) throw new Error('Explicit --allow-production-writes authorization is required')
if (origin.protocol !== 'https:' || !(origin.hostname === 'trieval.vercel.app' || origin.hostname.endsWith('-harsimran1869gmailcoms-projects.vercel.app'))) throw new Error('Unexpected verification origin')
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !anonKey || !serviceKey) throw new Error('Existing Supabase configuration is required')
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey, options), user = createClient(url, anonKey, options), anonymous = createClient(url, anonKey, options)
const bucket = 'scout-private', sessionId = randomUUID(), probeFolder = `verification/${randomUUID()}`
const storage = admin.storage.from(bucket)
let userId, token, savedProfileId, stage = 'private storage provisioning'
const checks = []
const check = name => { checks.push(name); console.log(JSON.stringify({ passed: name })) }

async function app(path, body) {
  const headers = { Authorization: `Bearer ${token}` }
  if (!(body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const request = new Request(new URL(path, origin), { method: body === undefined ? 'GET' : 'POST', headers, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) })
  if (process.argv.includes('--via-vercel')) {
    // Vercel's authenticated CLI accesses the protected candidate. Pass request
    // credentials/body through stdin, never command arguments or a disk file.
    const config = [
      'silent', 'show-error', 'max-time = 180',
      `request = ${JSON.stringify(request.method)}`,
      ...Array.from(request.headers, ([key, value]) => `header = ${JSON.stringify(`${key}: ${value}`)}`),
      ...(request.method === 'POST' ? [`data-binary = ${JSON.stringify(await request.text())}`] : []),
      'write-out = "\\nSCOUT_HTTP_STATUS:%{http_code}"',
    ].join('\n')
    const output = await new Promise((resolve, reject) => {
      const child = spawn('pnpm', ['exec', 'vercel', 'curl', path, '--deployment', origin.origin, '--yes', '--', '--config', '-'], { cwd: fileURLToPath(new URL('../', import.meta.url)), stdio: ['pipe', 'pipe', 'pipe'] })
      let stdout = ''
      child.stdout.on('data', chunk => { stdout += chunk })
      child.stderr.resume()
      child.on('error', () => reject(new Error('Vercel verification transport could not start')))
      child.on('close', code => code === 0 ? resolve(stdout) : reject(new Error(`Vercel verification transport failed (${code})`)))
      child.stdin.on('error', () => {})
      child.stdin.end(config)
    })
    const marker = output.match(/\nSCOUT_HTTP_STATUS:(\d{3})\s*$/)
    if (!marker) throw new Error('Vercel verification response was incomplete')
    return { status: Number(marker[1]), data: JSON.parse(output.slice(0, marker.index)) }
  }
  const response = await fetch(request, { signal: AbortSignal.timeout(180000) })
  const data = await response.json().catch(() => ({}))
  return { status: response.status, data }
}

try {
  const existing = await admin.storage.getBucket(bucket)
  if (existing.error) {
    const created = await admin.storage.createBucket(bucket, { public: false, fileSizeLimit: 1048576, allowedMimeTypes: ['application/json'] })
    assert.equal(created.error, null, 'Private bucket must be created successfully')
  } else assert.equal(existing.data.public, false, 'Existing Scout bucket must be private')
  check('private bucket available')
  if (process.argv.includes('--provision-only')) {
    console.log(JSON.stringify({ result: 'provisioned', checks }))
  } else {
    stage = 'temporary account'
    const email = `scout-smoke-${randomUUID()}@example.invalid`, password = randomBytes(32).toString('base64url')
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: 'Scout verification fixture' } })
    assert.equal(created.error, null, 'Temporary account must be created successfully')
    userId = created.data.user.id
    const profile = await admin.from('profiles').update({ role: 'user', roles: ['user'], active_role: 'user', is_active: true }).eq('user_id', userId).select('user_id').single()
    assert.equal(profile.error, null, 'Only the fixture account must have ordinary user permissions')
    const signed = await user.auth.signInWithPassword({ email, password })
    assert.equal(signed.error, null, 'Temporary account must sign in')
    token = signed.data.session.access_token
    check('ordinary user authenticated')

    stage = 'storage access boundaries'
    const probe = `${probeFolder}/canonical.json`
    assert.equal((await storage.upload(probe, '{}', { contentType: 'application/json', upsert: false })).error, null)
    for (const [role, client] of [['anonymous', anonymous], ['authenticated', user]]) {
      const files = client.storage.from(bucket)
      assert.ok((await files.download(probe)).error, `${role} must not read server records`)
      assert.equal((await files.list(probeFolder)).data?.length || 0, 0, `${role} must not list server records`)
      assert.ok((await files.upload(`${probeFolder}/forged-${role}.json`, '{}', { contentType: 'application/json', upsert: false })).error, `${role} must not write proposals`)
      assert.ok((await files.update(probe, '{"forged":true}', { contentType: 'application/json' })).error, `${role} must not overwrite canonical records`)
      await files.remove([probe])
      const retained = await storage.download(probe)
      assert.equal(retained.error, null, `${role} must not delete canonical records`)
      assert.equal(await retained.data.text(), '{}', `${role} must not modify canonical records`)
      check(`${role} storage access denied`)
    }

    stage = 'deployed Scout proposal'
    const { newBlankDraft } = loadWebSource('lib/profiles/editor-draft.ts')
    const { applyApprovedScoutPatch } = loadWebSource('lib/profiles/editor-scout.ts')
    const { profileSaveError, profileSavePayload } = loadWebSource('lib/profiles/editor-save.ts')
    const draft = { ...newBlankDraft(), name: `Scout verification ${sessionId}`, description: 'Synthetic release verification only', purpose: 'Evaluate early-stage startup pitch decks' }
    const context = { surface: 'profile-editor', mode: 'create_profile', entityId: null, entityName: draft.name, allowedTools: ['read_profile', 'update_profile_details', 'add_rubric_metric', 'update_rubric', 'update_evaluator_prompt', 'add_judge', 'update_judges', 'validate_profile'], pendingApprovals: [], visibleState: draft }
    const history = []
    const request = async (message, decision) => {
      if (message) history.push({ role: 'user', content: message })
      const form = new FormData()
      form.set('session_id', sessionId); form.set('message', message); form.set('surface_context', JSON.stringify(context))
      form.set('history', JSON.stringify(history.slice(-12)))
      if (decision) form.set('approval_decision', JSON.stringify(decision))
      const response = await app('/api/user/evaluation-profile-assistant', form)
      for (const item of response.data.messages || []) history.push({ role: item.role, content: item.content })
      return response
    }
    let proposed = await request('Create a complete rubric now for evaluating early-stage startup pitches. Use four criteria: Problem, Solution, Market, and Team, each weighted 25 percent, scoring from 1 to 10. Include concrete evidence-based descriptions. Propose the rubric for my approval; do not ask clarifying questions or change profile details.')
    if (proposed.status === 200 && proposed.data.status === 'Discussing' && !proposed.data.approval_requests?.length) {
      check('conversation answered; requesting the actual rubric proposal')
      proposed = await request('Yes, create that rubric now. Prepare the four complete equally weighted criteria in an approval proposal so I can apply them to this draft.')
    }
    assert.equal(proposed.status, 200, `Scout proposal failed: ${proposed.data.error || proposed.status}`)
    const proposal = proposed.data.approval_requests?.find(item => item.status === 'pending' && item.toolCall?.name === 'update_rubric')
    assert.ok(proposal, `Expected a rubric approval: ${JSON.stringify({ status: proposed.data.status, messages: proposed.data.messages?.map(item => item.content), tools: proposed.data.tool_events })}`)
    check('deployed model generated a saved rubric proposal')

    stage = 'approval integrity and concurrency'
    const decision = { requestId: proposal.id, request: proposal, decision: 'approve' }
    const forged = structuredClone(decision); forged.request.toolCall.arguments.metrics = []
    assert.equal((await request('', forged)).status, 409, 'Client-modified proposals must be rejected')
    const approved = await Promise.all([request('', decision), request('', decision)])
    assert.deepEqual(approved.map(item => item.status).sort(), [200, 409], 'Only one simultaneous approval may succeed')
    const result = approved.find(item => item.status === 200).data
    assert.equal(result.status, 'Applied')
    assert.ok(result.applied_patch?.metrics?.length >= 4)
    assert.equal((await request('', decision)).status, 409, 'Completed approvals must not replay')
    check('tampering and duplicate approvals rejected; canonical patch applied')

    context.visibleState = applyApprovedScoutPatch(context.visibleState, result.applied_patch)
    stage = 'complete editor judge group'
    let judgeProposal = await request('Create a complete group of exactly three synthetic evaluator personas for this template now: a customer-problem reviewer, a market-and-business reviewer, and a product-and-technical reviewer. Give each a distinct name, detailed expertise, investment strategy, behavioral personality, and substantial advanced evaluation instructions. Propose the complete judge group for approval using update_judges. Keep the existing rubric and evaluator prompt unchanged; do not ask clarifying questions.')
    if (judgeProposal.status === 200 && judgeProposal.data.status === 'Discussing' && !judgeProposal.data.approval_requests?.length) {
      check('judge-group discussion answered; requesting the actual proposal')
      judgeProposal = await request('Yes, create that complete three-judge group now as an approval proposal. Use the roles and detailed instructions I requested so I can apply the group to this draft.')
    }
    assert.equal(judgeProposal.status, 200, `Judge proposal failed: ${judgeProposal.data.error || judgeProposal.status}`)
    const judges = judgeProposal.data.approval_requests?.find(item => item.status === 'pending' && item.toolCall?.name === 'update_judges')
    assert.ok(judges, `Expected a judge-group approval, received ${judgeProposal.data.status}`)
    const judgeApplied = await request('', { requestId: judges.id, request: judges, decision: 'approve' })
    assert.equal(judgeApplied.status, 200)
    assert.equal(judgeApplied.data.status, 'Applied', JSON.stringify({ proposedJudgeCount: judges.toolCall.arguments.judges?.length, messages: judgeApplied.data.messages?.map(item => item.content) }))
    context.visibleState = applyApprovedScoutPatch(context.visibleState, judgeApplied.data.applied_patch)
    assert.equal(context.visibleState.judges.length, 3)
    assert.equal(profileSaveError(context.visibleState), null, 'The real editor Save validation must accept the generated draft')
    check('generated judge group approved; actual editor Save validation passed')

    stage = 'template save and reload'
    const saved = await app('/api/user/evaluation-profiles', profileSavePayload(context.visibleState))
    assert.equal(saved.status, 200, `Template save failed: ${saved.data.error || saved.status}`)
    savedProfileId = saved.data.profile?.profile_id
    assert.ok(savedProfileId)
    assert.equal(saved.data.profile.owner_user_id, userId)
    assert.ok(saved.data.profile.rubric_version_id)
    assert.ok(saved.data.profile.prompt_version_id)
    assert.equal(saved.data.profile.default_custom_judge_ids.length, 3)
    const reloaded = await app('/api/user/evaluation-profiles')
    assert.equal(reloaded.status, 200)
    assert.ok(reloaded.data.profiles?.some(item => item.profile_id === savedProfileId))
    check('generated template saved and reloaded under its owner')

    stage = 'template approval audit'
    const audit = await app('/api/user/evaluation-profile-assistant/approval', { session_id: sessionId, action_type: 'create_profile', approval_text: 'Synthetic verification approval', result_ref: savedProfileId })
    assert.equal(audit.status, 200)
    assert.ok(audit.data.approval_id)
    check('template approval audit saved')
    console.log(JSON.stringify({ result: 'passed', origin: origin.origin, checks }))
  }
} catch (error) {
  console.error(JSON.stringify({ result: 'failed', stage, message: error.message }))
  process.exitCode = 1
} finally {
  const cleanupErrors = []
  if (savedProfileId && token) {
    const removed = await app('/api/user/evaluation-profiles', { action: 'delete', profile_id: savedProfileId }).catch(() => null)
    if (removed?.status !== 200) cleanupErrors.push('fixture template')
  }
  for (const prefix of [probeFolder, ...['proposals', 'claims', 'results', 'approvals', 'runs'].map(kind => `v1/${kind}/${sessionId}`)]) {
    const listed = await storage.list(prefix, { limit: 100 })
    if (listed.error) { cleanupErrors.push('fixture object listing'); continue }
    const paths = listed.data.filter(item => item.id).map(item => `${prefix}/${item.name}`)
    if (paths.length && (await storage.remove(paths)).error) cleanupErrors.push('fixture objects')
  }
  if ((await storage.remove([`v1/sessions/${sessionId}.json`])).error) cleanupErrors.push('fixture session')
  if (userId && (await admin.auth.admin.deleteUser(userId)).error) cleanupErrors.push(`fixture account ${userId}`)
  if (cleanupErrors.length) { console.error(JSON.stringify({ cleanupErrors })); process.exitCode = 1 }
  else console.log(JSON.stringify({ cleanup: 'complete', testCredentialsWrittenToDisk: false }))
}
