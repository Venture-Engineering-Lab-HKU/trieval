#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const envPath = path.join(root, '.env.local')

function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const parsed = {}
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match) continue
    const [, key, rawValue] = match
    let value = rawValue.trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    parsed[key] = value
  }
  return parsed
}

function commandExists(command) {
  const result = spawnSync(command, ['--help'], {
    cwd: root,
    stdio: 'ignore',
    env: process.env,
  })
  return result.status === 0
}

const envFile = parseEnvFile(envPath)
const env = {
  ...process.env,
  OPIK_API_KEY: process.env.OPIK_API_KEY || envFile.OPIK_API_KEY,
  OPIK_WORKSPACE: process.env.OPIK_WORKSPACE || envFile.OPIK_WORKSPACE || 'hku',
}

if (!env.OPIK_API_KEY) {
  console.error('OPIK_API_KEY is missing. Add it to .env.local or export it before running this script.')
  process.exit(1)
}

const useGlobalOpik = commandExists('opik')
const command = useGlobalOpik ? 'opik' : 'uvx'
const args = useGlobalOpik
  ? ['endpoint', '--project', 'trieval-scout', '--', 'node', 'scripts/opik-scout-runner.cjs']
  : ['opik', 'endpoint', '--project', 'trieval-scout', '--', 'node', 'scripts/opik-scout-runner.cjs']

if (process.argv.includes('--dry-run')) {
  console.log(`${command} ${args.join(' ')}`)
  process.exit(0)
}

console.log(`Starting Opik Agent Playground endpoint for workspace "${env.OPIK_WORKSPACE}" and project "trieval-scout" using ${useGlobalOpik ? 'opik' : 'uvx opik'}.`)

const child = spawn(command, args, {
  cwd: root,
  stdio: 'inherit',
  env,
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
