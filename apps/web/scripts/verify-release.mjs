import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const webRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

export function loadReleaseEnvironment(load) {
  // Match Next's production dotenv precedence, including .env.production.local.
  // Resolve through Next itself so a pnpm-isolated transitive dependency works.
  if (!load) {
    const require = createRequire(import.meta.url)
    load = createRequire(require.resolve('next/package.json'))('@next/env').loadEnvConfig
  }
  load(webRoot, false, { info: () => {}, error: () => console.error('[release] Unable to load an environment file') })
  return process.env
}

// Presence/safety checks, not an assertion of valid credentials or live access.
// Never log values. The client key belongs in the browser; privileged keys do not.
export function releaseConfigurationErrors(environment) {
  const errors = []
  const url = environment.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = environment.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  if (!url) errors.push('Missing NEXT_PUBLIC_SUPABASE_URL')
  if (!key) errors.push('Missing NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (url) {
    try {
      const parsed = new URL(url)
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
      if ((parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) ||
          parsed.username || parsed.password || parsed.search || parsed.hash) errors.push('Invalid NEXT_PUBLIC_SUPABASE_URL configuration')
    } catch { errors.push('Invalid NEXT_PUBLIC_SUPABASE_URL configuration') }
  }
  if (key) {
    let role = null
    try { role = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8')).role } catch { /* opaque publishable keys are valid inputs too */ }
    if (key.startsWith('sb_secret_') || role === 'service_role') errors.push('NEXT_PUBLIC_SUPABASE_ANON_KEY must not contain a privileged server key')
  }
  return errors
}

export const releaseStages = [
  ['npm', ['run', 'test:phase5']],
  [process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--incremental', 'false']],
  [process.execPath, ['scripts/run-eslint.mjs']],
  ['npm', ['run', 'verify:phase3-source']],
  [process.execPath, ['../../tooling/validate-structure.mjs']],
  ['git', ['diff', '--check']],
  ['npm', ['run', 'build']],
]

export function verifyRelease({ environment = process.env, run = spawnSync, report = console.log } = {}) {
  const errors = releaseConfigurationErrors(environment)
  if (errors.length) {
    errors.forEach(message => report(`[release] ${message}`))
    report('[release] Supply these inputs securely in environment settings. No build, database, browser or provider request was started.')
    return 2
  }
  for (const [command, args] of releaseStages) {
    report(`[release] ${args.join(' ')}`)
    const result = run(command, args, { cwd: webRoot, env: { ...environment, NEXT_TELEMETRY_DISABLED: '1' }, stdio: 'inherit' })
    if (result.error || result.signal || result.status !== 0) {
      report('[release] Check failed; release acceptance is incomplete.')
      return Number.isInteger(result.status) && result.status > 0 ? result.status : 1
    }
  }
  report('[release] Offline release checks passed. This does not certify deployed auth, RLS, providers, browser UX or pending migrations.')
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = verifyRelease({ environment: loadReleaseEnvironment() })
