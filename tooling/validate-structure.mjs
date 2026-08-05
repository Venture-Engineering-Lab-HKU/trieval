import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const errors = []

const requiredPaths = [
  'apps/web/package.json',
  'apps/desktop/package.json',
  'apps/desktop/src-tauri/Cargo.toml',
  'services/ocr/pyproject.toml',
  'infra/supabase/migrations',
  'infra/supabase/manual',
  'packages/evaluation-contracts/package.json',
  'research/studies/a5-a8/README.md',
  'research/studies/model-reliability/README.md',
  'research/studies/blind-review/README.md',
  'research/EXPERIMENT_REGISTER.md',
  'research/catalog/experiments.json',
  'research/catalog/experiments.csv',
  'research/reports/experiment-history/artifact.json',
  'research/reports/experiment-history/report.html',
  'research/literature/manifest.json',
  'research/literature/papers',
  'data/README.md',
  'data/manifests/artifact-inventory.json',
  'data/manifests/artifact-inventory.csv',
  'data/manifests/source-workspace-coverage.json',
  'research/protocols/ai-evaluator-rescoring-pilot.md',
  'docs/README.md',
  'docs/product/web-application.md',
  'docs/product/desktop-application.md',
  'docs/research/README.md',
  'docs/architecture/monorepo.md',
  'docs/decisions/0001-trieval-monorepo.md',
]

for (const path of requiredPaths) {
  if (!existsSync(join(root, path))) errors.push(`Missing required path: ${path}`)
}

const forbiddenPaths = [
  'apps/web/.git.bak',
  'apps/desktop/src-tauri/private/TriEval.shared.env',
]

for (const path of forbiddenPaths) {
  if (existsSync(join(root, path))) errors.push(`Forbidden imported artifact: ${path}`)
}

const expectedPackages = new Map([
  ['apps/web/package.json', '@trieval/web'],
  ['apps/desktop/package.json', '@trieval/desktop'],
  ['packages/evaluation-contracts/package.json', '@trieval/evaluation-contracts'],
])

for (const [path, expectedName] of expectedPackages) {
  const absolutePath = join(root, path)
  if (!existsSync(absolutePath)) continue
  const manifest = JSON.parse(readFileSync(absolutePath, 'utf8'))
  if (manifest.name !== expectedName) {
    errors.push(`${path} must be named ${expectedName}; found ${String(manifest.name)}`)
  }
}

const ignoredDirectoryNames = new Set([
  '.next',
  '.venv',
  'dist',
  'node_modules',
  'target',
])
const numberedCodeCopy = / [0-9]+\.(?:[cm]?[jt]sx?)$/i

function inspect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = join(directory, entry.name)
    const repositoryPath = relative(root, absolutePath)

    if (entry.isDirectory()) {
      if (entry.name === '.git') {
        errors.push(`Nested Git repository: ${repositoryPath}`)
        continue
      }
      if (ignoredDirectoryNames.has(entry.name)) continue
      inspect(absolutePath)
      continue
    }

    const name = basename(entry.name)
    if (numberedCodeCopy.test(name)) {
      errors.push(`Numbered code copy must be resolved: ${repositoryPath}`)
    }
  }
}

const trackedFiles = execFileSync('git', ['ls-files'], {
  cwd: root,
  encoding: 'utf8',
}).trim().split('\n').filter(Boolean)
const forbiddenTrackedPatterns = [
  /(^|\/)node_modules\//,
  /(^|\/)target\//,
  /(^|\/)\.next\//,
  /(^|\/)dist\//,
  /(^|\/)\.env(?:$|\.(?!example$))/,
  /TriEval\.shared\.env$/,
]

for (const path of trackedFiles) {
  if (forbiddenTrackedPatterns.some((pattern) => pattern.test(path))) {
    errors.push(`Generated or sensitive path is tracked: ${path}`)
  }
}

for (const area of ['apps', 'packages', 'services', 'research', 'tooling']) {
  const path = join(root, area)
  if (existsSync(path)) inspect(path)
}

if (errors.length > 0) {
  console.error('Trieval structure validation failed:')
  for (const error of errors) console.error(`- ${error}`)
  process.exitCode = 1
} else {
  console.log('Trieval structure validation passed.')
}
