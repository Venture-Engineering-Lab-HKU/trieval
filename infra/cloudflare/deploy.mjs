// Sends the app's keys to Cloudflare, and optionally deploys from this machine.
//
//   node deploy.mjs --secrets-only   (make cloudflare-secrets)
//     Uploads every value of apps/web/.env.local as a secret of the `trieval`
//     Worker. Light: no Docker, no build. Use it after Cloudflare's Workers
//     Builds has deployed the Worker, and again whenever a key changes.
//
//   node deploy.mjs                  (make deploy-cloudflare)
//     Builds the image with local Docker and deploys, uploading the same
//     secrets. Only needed when not deploying through Workers Builds.
//
// Other arguments go to wrangler, e.g. `node deploy.mjs --dry-run`.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

const here = fileURLToPath(new URL('.', import.meta.url))
const envFile = join(here, '../../apps/web/.env.local')
// Never uploaded: the container sets the first three; NEXT_PUBLIC_ values are
// built into the image from wrangler.jsonc; EVALUATION_LAB_ENABLED turns on
// local lab routes, one of which runs paid models without sign-in
// (api/dev/calibrated-evaluation).
const notSecrets = new Set(['NODE_ENV', 'PORT', 'HOSTNAME', 'EVALUATION_LAB_ENABLED'])

const args = process.argv.slice(2)
const secretsOnly = args.includes('--secrets-only')
const wranglerArgs = args.filter(arg => arg !== '--secrets-only')

if (!existsSync(envFile)) {
  console.error(`[cloudflare] ${envFile} not found. It is the file the local app uses.`)
  process.exit(1)
}
const secrets = Object.fromEntries(
  Object.entries(parseEnv(readFileSync(envFile, 'utf8')))
    .filter(([name, value]) => value !== '' && !notSecrets.has(name) && !name.startsWith('NEXT_PUBLIC_')),
)
console.log(`[cloudflare] secrets to upload: ${Object.keys(secrets).sort().join(', ')}`)

// Sent as JSON so values are not expanded or changed on the way.
const secretsDir = mkdtempSync(join(tmpdir(), 'trieval-cloudflare-'))
const secretsFile = join(secretsDir, 'secrets.json')
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 })

try {
  const command = secretsOnly
    ? ['secret', 'bulk', secretsFile, ...wranglerArgs]
    : ['deploy', '--secrets-file', secretsFile, ...wranglerArgs]
  const result = spawnSync('npx', ['--yes', 'wrangler@4', ...command], { cwd: here, stdio: 'inherit' })
  process.exitCode = result.status ?? 1
} finally {
  rmSync(secretsDir, { recursive: true, force: true })
}
