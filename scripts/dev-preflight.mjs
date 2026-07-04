import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

const root = process.cwd()
const nextDir = join(root, '.next')
const clearNext = process.env.VCDECK_CLEAR_NEXT === '1'
const sourceMaterializeRoots = [
  'next.config.ts',
  'package.json',
  'src',
]
const runtimeMaterializeRoots = [
  'node_modules/next',
  'node_modules/react',
  'node_modules/react-dom',
]
const materializeRuntime = process.env.VCDECK_MATERIALIZE_RUNTIME !== '0'
const autoRepairDeps = process.env.VCDECK_AUTO_REPAIR_DEPS !== '0'

function run(command, args) {
  try {
    return execFileSync(command, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

function warn(message) {
  console.warn(`[dev-preflight] ${message}`)
}

function findDatalessFiles(roots) {
  const output = run('find', ['-L', ...roots, '-flags', '+dataless', '-type', 'f', '-not', '-name', '*.localizing-*', '-print'])
  return output ? output.split('\n').filter(Boolean) : []
}

function materializeByReading(files, label) {
  warn(`materializing ${files.length} macOS dataless/cloud-backed ${label} files`)

  for (const [index, file] of files.entries()) {
    if (index === 0 || (index + 1) % 100 === 0 || index + 1 === files.length) {
      console.log(`[dev-preflight] materialized ${index + 1}/${files.length}`)
    }
    try {
      execFileSync('cat', [file], {
        cwd: root,
        stdio: ['ignore', 'ignore', 'pipe'],
        timeout: 15000,
      })
    } catch (error) {
      throw new Error(`Failed to materialize ${file}: ${error?.message || String(error)}`)
    }
  }
}

function repairDeps() {
  if (!autoRepairDeps) {
    console.error('[dev-preflight] Next/React runtime files are cloud-backed. Run `pnpm run deps:repair`, or unset VCDECK_AUTO_REPAIR_DEPS=0.')
    process.exit(1)
  }

  warn('Next/React runtime files are cloud-backed; rebuilding dependency links outside this project folder')
  const result = spawnSync(process.execPath, ['scripts/repair-deps.mjs'], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
    timeout: Number(process.env.VCDECK_REPAIR_DEPS_TIMEOUT_MS || 600000),
  })

  if (result.error) {
    console.error(`[dev-preflight] dependency repair failed: ${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error(`[dev-preflight] dependency repair failed with exit code ${result.status}`)
    process.exit(result.status || 1)
  }
}

if (clearNext) {
  rmSync(nextDir, { recursive: true, force: true })
  console.log('[dev-preflight] cleared .next cache')
} else if (existsSync(nextDir)) {
  run('find', ['.next', '-name', '*.localizing-*', '-type', 'f', '-delete'])
}

const disk = run('df', ['-k', root]).split('\n').at(-1)?.trim().split(/\s+/)
const availableKb = Number(disk?.[3] || 0)
const availableGb = availableKb / 1024 / 1024
if (availableGb > 0 && availableGb < 8) {
  console.error(`[dev-preflight] only ${availableGb.toFixed(1)} GB free. Next dev/build is not reliable this low. Free disk space before starting the server.`)
  process.exit(1)
}
if (availableGb > 0 && availableGb < 25) {
  warn(`only ${availableGb.toFixed(1)} GB free. This repo has already hit macOS cloud/offload failures; keep at least 25 GB free for stable Next dev.`)
}

if (process.platform !== 'darwin') {
  process.exit(0)
}

run('find', ['src', '-name', '*.localizing-*', '-type', 'f', '-delete'])

const sourceDatalessFiles = findDatalessFiles(sourceMaterializeRoots)
if (sourceDatalessFiles.length > 0) {
  materializeByReading(sourceDatalessFiles, 'source')
} else {
  console.log('[dev-preflight] source files are local')
}

if (materializeRuntime) {
  const runtimeDatalessFiles = findDatalessFiles(runtimeMaterializeRoots)
  if (runtimeDatalessFiles.length > 0) {
    warn(`${runtimeDatalessFiles.length} Next/React runtime files are still cloud-backed`)
    repairDeps()
  }

  const remainingRuntime = findDatalessFiles(runtimeMaterializeRoots)
  if (remainingRuntime.length > 0) {
    console.error(`[dev-preflight] ${remainingRuntime.length} Next/React runtime files are still cloud-backed after repair. First files:\n${remainingRuntime.slice(0, 20).join('\n')}`)
    process.exit(1)
  }

  console.log('[dev-preflight] runtime files are local')
}
