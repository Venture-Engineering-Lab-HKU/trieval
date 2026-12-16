// Deploys Trieval to Cloudflare (run through `make deploy-cloudflare`).
//
// 1. Writes apps/web/.env.production.local with only the NEXT_PUBLIC_ lines of
//    apps/web/.env.local. Next.js builds those values into the browser code,
//    so the image build needs them. The file is ignored by Git.
// 2. Runs `wrangler deploy`, which builds the image (Docker must be running),
//    uploads it with the Worker, and uploads every value of .env.local as a
//    Cloudflare secret. The Worker passes the secrets to the app.
//
// Extra arguments go to wrangler, e.g. `node deploy.mjs --dry-run`.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

const here = fileURLToPath(new URL('.', import.meta.url))
const envFile = join(here, '../../apps/web/.env.local')
const publicEnvFile = join(here, '../../apps/web/.env.production.local')
const requiredPublic = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']
// Never taken from the local file: the container sets the first three, and
// EVALUATION_LAB_ENABLED turns on local lab routes, one of which runs paid
// models without sign-in (api/dev/calibrated-evaluation).
const notSecrets = new Set(['NODE_ENV', 'PORT', 'HOSTNAME', 'EVALUATION_LAB_ENABLED'])

function fail(message) {
  console.error(`[cloudflare] ${message}`)
  process.exit(1)
}

if (!existsSync(envFile)) fail(`${envFile} not found. It is the file the local app uses.`)
const text = readFileSync(envFile, 'utf8')
const values = parseEnv(text)

const missing = requiredPublic.filter(name => !values[name])
if (missing.length) fail(`apps/web/.env.local is missing ${missing.join(', ')}.`)

// Public build values: copy the original lines so quoting is kept as written.
const publicLines = text.split(/\r?\n/).filter(line => /^\s*(export\s+)?NEXT_PUBLIC_[A-Z0-9_]+\s*=/.test(line))
writeFileSync(publicEnvFile, `# Written by infra/cloudflare/deploy.mjs. Public values only.\n${publicLines.join('\n')}\n`)
console.log(`[cloudflare] public build values: ${publicLines.length}`)

// Secrets: sent as JSON so values are not expanded or changed on the way.
const secrets = Object.fromEntries(Object.entries(values).filter(([name, value]) => value !== '' && !notSecrets.has(name)))
console.log(`[cloudflare] secrets to upload: ${Object.keys(secrets).sort().join(', ')}`)
const secretsDir = mkdtempSync(join(tmpdir(), 'trieval-cloudflare-'))
const secretsFile = join(secretsDir, 'secrets.json')
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 })

try {
  const result = spawnSync('npx', ['--yes', 'wrangler@4', 'deploy', '--secrets-file', secretsFile, ...process.argv.slice(2)], {
    cwd: here,
    stdio: 'inherit',
  })
  process.exitCode = result.status ?? 1
} finally {
  rmSync(secretsDir, { recursive: true, force: true })
}
