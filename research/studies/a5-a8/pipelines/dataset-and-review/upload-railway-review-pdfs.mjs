import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const workspace = path.resolve(scriptDirectory, '..')
const sourceDirectory = path.join(
  workspace,
  'deployments',
  'blind-review-official-v1',
  'deck-files-official-v1',
)
const deploymentDirectory = path.dirname(sourceDirectory)
const remoteDirectory = '/usr/share/nginx/html/deck-files-official-v1'
const identityFile = process.env.TRIEVAL_RAILWAY_IDENTITY_FILE
if (!identityFile) {
  throw new Error('Set TRIEVAL_RAILWAY_IDENTITY_FILE to the SSH identity file before uploading.')
}
const concurrency = 6
const maxAttempts = 8
const execFileAsync = promisify(execFile)

const allFiles = (await fsp.readdir(sourceDirectory))
  .filter((filename) => /^P\d{3}-[XY]\.pdf$/.test(filename))
  .sort()

if (allFiles.length !== 324) {
  throw new Error(`Expected 324 PDFs, found ${allFiles.length}`)
}

async function getRemoteSizes() {
  const remoteCommand =
    `stat -c '%n|%s' '${remoteDirectory}'/*.pdf`
  let lastError
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const { stdout } = await execFileAsync(
        'railway',
        [
          'ssh',
          '-s',
          'blind-pitch-review',
          '-e',
          'production',
          '-i',
          identityFile,
          remoteCommand,
        ],
        { cwd: deploymentDirectory, maxBuffer: 1024 * 1024 },
      )
      return new Map(
        stdout.trim().split('\n').filter(Boolean).map((line) => {
          const separator = line.lastIndexOf('|')
          const filename = line.slice(0, separator)
          const size = line.slice(separator + 1)
          return [path.basename(filename), Number(size)]
        }),
      )
    } catch (error) {
      lastError = error
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, attempt * 2000)))
      }
    }
  }
  throw lastError
}

const remoteSizes = await getRemoteSizes()
const localSizes = new Map(
  await Promise.all(
    allFiles.map(async (filename) => [
      filename,
      (await fsp.stat(path.join(sourceDirectory, filename))).size,
    ]),
  ),
)
const files = allFiles.filter((filename) => remoteSizes.get(filename) !== localSizes.get(filename))
const alreadyComplete = allFiles.length - files.length
console.log(`Resuming with ${alreadyComplete} already complete and ${files.length} remaining.`)

function uploadFile(filename) {
  return new Promise((resolve, reject) => {
    const source = path.join(sourceDirectory, filename)
    const remote = `${remoteDirectory}/${filename}`
    const child = spawn(
      'railway',
      [
        'ssh',
        '-s',
        'blind-pitch-review',
        '-e',
        'production',
        '-i',
        identityFile,
        `cat > '${remote}'`,
      ],
      {
        cwd: deploymentDirectory,
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    )
    let stdout = ''
    let stderr = ''
    let settled = false
    const input = fs.createReadStream(source)
    const finish = (error) => {
      if (settled) return
      settled = true
      input.destroy()
      if (error) reject(error)
      else resolve()
    }
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.stdin.on('error', () => {
      // The child close handler reports the useful Railway error and triggers retry.
    })
    child.on('error', finish)
    child.on('close', (code) => {
      if (code === 0) finish()
      else finish(new Error(`${filename} failed (${code}): ${stderr || stdout}`))
    })
    input.on('error', finish).pipe(child.stdin)
  })
}

async function uploadWithRetry(filename) {
  let lastError
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await uploadFile(filename)
      return
    } catch (error) {
      lastError = error
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(10_000, attempt * 2000)))
      }
    }
  }
  throw lastError
}

let nextIndex = 0
let completed = alreadyComplete

async function worker() {
  while (nextIndex < files.length) {
    const index = nextIndex
    nextIndex += 1
    const filename = files[index]
    await uploadWithRetry(filename)
    completed += 1
    console.log(`[${completed}/${allFiles.length}] ${filename}`)
  }
}

await Promise.all(
  Array.from({ length: Math.min(concurrency, files.length) }, () => worker()),
)

console.log(JSON.stringify({
  alreadyComplete,
  uploadedThisRun: files.length,
  totalComplete: completed,
  concurrency,
}, null, 2))
