import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const home = homedir()
const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const storeDir = process.env.VCDECK_PNPM_STORE || join(home, 'Library/pnpm/store/v10')
const virtualStoreDir = process.env.VCDECK_PNPM_VIRTUAL_STORE || join(home, 'Library/pnpm/vcdeck-virtual-store')

const args = [
  'install',
  '--frozen-lockfile',
  '--force',
  '--prefer-offline',
  '--reporter',
  'append-only',
  '--store-dir',
  storeDir,
  '--virtual-store-dir',
  virtualStoreDir,
  '--package-import-method',
  'copy',
]

console.log(`[repair-deps] rebuilding dependency links`)
console.log(`[repair-deps] store-dir: ${storeDir}`)
console.log(`[repair-deps] virtual-store-dir: ${virtualStoreDir}`)

const result = spawnSync(pnpmCommand, args, {
  cwd: process.cwd(),
  env: process.env,
  stdio: 'inherit',
  timeout: Number(process.env.VCDECK_REPAIR_DEPS_TIMEOUT_MS || 600000),
})

if (result.error) {
  console.error(`[repair-deps] ${result.error.message}`)
  process.exit(1)
}

process.exit(result.status ?? 1)
