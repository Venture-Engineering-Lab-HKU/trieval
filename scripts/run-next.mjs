import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'

const nextBin = join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next')
const result = spawnSync(process.execPath, [nextBin, ...process.argv.slice(2)], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NODE_PATH: [join(process.cwd(), 'node_modules'), process.env.NODE_PATH]
      .filter(Boolean)
      .join(process.platform === 'win32' ? ';' : ':'),
  },
  stdio: 'inherit',
})

if (result.error) {
  console.error(`[next] ${result.error.message}`)
  process.exit(1)
}

process.exit(result.status ?? 1)
