import { spawn } from 'node:child_process'
import process from 'node:process'

const readyTimeoutMs = Number(process.env.VCDECK_DEV_READY_TIMEOUT_MS || 120000)
const nextBin = 'node_modules/next/dist/bin/next'
const forwardedArgs = process.argv.slice(2)
if (forwardedArgs[0] === '--') forwardedArgs.shift()
const args = [nextBin, 'dev', '--disable-source-maps', ...forwardedArgs]

const child = spawn(process.execPath, args, {
  cwd: process.cwd(),
  env: {
    ...process.env,
    NEXT_IGNORE_INCORRECT_LOCKFILE: '1',
    NEXT_TELEMETRY_DISABLED: process.env.NEXT_TELEMETRY_DISABLED || '1',
  },
  stdio: ['inherit', 'pipe', 'pipe'],
})

let ready = false
let outputTail = ''
let shuttingDown = false

function stopChild(signal = 'SIGTERM') {
  if (shuttingDown) return
  shuttingDown = true
  clearTimeout(timer)

  if (child.exitCode === null && !child.killed) {
    child.kill(signal)
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL')
    }, 5000).unref()
  }
}

function remember(chunk) {
  const text = chunk.toString()
  outputTail = `${outputTail}${text}`.slice(-8000)
  if (text.includes('Ready in') || text.includes('Local:')) {
    ready = true
    clearTimeout(timer)
  }
  return text
}

child.stdout.on('data', (chunk) => {
  process.stdout.write(remember(chunk))
})

child.stderr.on('data', (chunk) => {
  process.stderr.write(remember(chunk))
})

const timer = setTimeout(() => {
  if (ready || child.exitCode !== null) return

  process.stderr.write(`\n[dev-server] Next did not reach the ready state within ${Math.round(readyTimeoutMs / 1000)}s.\n`)
  process.stderr.write('[dev-server] This usually means macOS cloud/offload or low-disk I/O blocked Node while loading Next runtime files.\n')
  process.stderr.write('[dev-server] Last server output:\n')
  process.stderr.write(outputTail || '(no output from Next)\n')
  child.kill('SIGTERM')
  setTimeout(() => {
    if (child.exitCode === null) child.kill('SIGKILL')
  }, 5000).unref()
}, readyTimeoutMs)

child.on('exit', (code, signal) => {
  clearTimeout(timer)
  if (signal) {
    process.exit(signal === 'SIGTERM' && !ready ? 1 : 0)
  }
  process.exit(code ?? 0)
})

child.on('error', (error) => {
  clearTimeout(timer)
  process.stderr.write(`[dev-server] failed to start Next: ${error.message}\n`)
  process.exit(1)
})

process.on('SIGINT', () => {
  stopChild('SIGINT')
})

process.on('SIGTERM', () => {
  stopChild('SIGTERM')
})

process.on('SIGHUP', () => {
  stopChild('SIGHUP')
})
