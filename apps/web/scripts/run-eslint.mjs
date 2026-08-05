import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import process from 'node:process'

const eslintBin = join(process.cwd(), 'node_modules', 'eslint', 'bin', 'eslint.js')
const result = spawnSync(process.execPath, [eslintBin, ...process.argv.slice(2)], {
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
  console.error(`[lint] ${result.error.message}`)
  process.exit(1)
}

process.exit(result.status ?? 1)
