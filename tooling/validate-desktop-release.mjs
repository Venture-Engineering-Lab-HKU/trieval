import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const requestedTag = process.argv[2]
const manifest = JSON.parse(
  readFileSync(new URL('../apps/desktop/package.json', import.meta.url), 'utf8'),
)
const tauriConfig = JSON.parse(
  readFileSync(new URL('../apps/desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
)
const cargoManifest = readFileSync(
  new URL('../apps/desktop/src-tauri/Cargo.toml', import.meta.url),
  'utf8',
)
const cargoVersion = cargoManifest.match(/^version\s*=\s*"([^"]+)"/m)?.[1]
const expectedTag = `desktop-v${manifest.version}`

const problems = []
if (requestedTag !== expectedTag) {
  problems.push(`release tag must be ${expectedTag}; received ${requestedTag || '(empty)'}`)
}
if (tauriConfig.version !== manifest.version) {
  problems.push(
    `Tauri version ${tauriConfig.version} does not match package version ${manifest.version}`,
  )
}
if (cargoVersion !== manifest.version) {
  problems.push(
    `Cargo version ${cargoVersion || '(missing)'} does not match package version ${manifest.version}`,
  )
}

const status = execFileSync('git', ['status', '--porcelain'], {
  cwd: root,
  encoding: 'utf8',
}).trim()
if (status) problems.push('the worktree must be clean before creating a release tag')

const existingTags = execFileSync('git', ['tag', '--list', requestedTag || ''], {
  cwd: root,
  encoding: 'utf8',
}).trim()
if (existingTags) problems.push(`${requestedTag} already exists locally`)

if (problems.length) {
  for (const problem of problems) console.error(`- ${problem}`)
  process.exit(1)
}

console.log(`Desktop release is ready for ${requestedTag}.`)
