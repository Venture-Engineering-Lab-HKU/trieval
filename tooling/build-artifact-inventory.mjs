#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname, '..')
const JSON_PATH = path.join(ROOT, 'data/manifests/artifact-inventory.json')
const CSV_PATH = path.join(ROOT, 'data/manifests/artifact-inventory.csv')
const CHECK = process.argv.includes('--check')

const COLLECTIONS = [
  ['research-protocols', 'research/protocols', 'research-protocol'],
  ['a5-a8-pipelines', 'research/studies/a5-a8/pipelines', 'research-code'],
  ['a5-a8-evidence', 'research/studies/a5-a8/evidence', 'curated-evidence'],
  ['a5-a8-reports', 'research/studies/a5-a8/reports', 'research-report'],
  ['model-reliability-pipelines', 'research/studies/model-reliability/pipelines', 'research-code'],
  ['model-reliability-evidence', 'research/studies/model-reliability/evidence', 'curated-evidence'],
  ['model-reliability-reports', 'research/studies/model-reliability/reports', 'research-report'],
  ['blind-review-pipelines', 'research/studies/blind-review/pipelines', 'research-code'],
  ['blind-review-evidence', 'research/studies/blind-review/evidence', 'curated-evidence'],
  ['blind-review-reports', 'research/studies/blind-review/reports', 'research-report'],
  ['literature-papers', 'research/literature/papers', 'literature'],
  ['raw-structured-data', 'data/raw', 'raw-data'],
  ['processed-data', 'data/processed', 'processed-data'],
  ['research-exports', 'data/exports', 'export'],
  ['legacy-documentation', 'docs/archive', 'documentation'],
]

async function listFiles(directory) {
  const files = []
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await listFiles(target))
    if (entry.isFile()) files.push(target)
  }
  return files
}

function checksum(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('error', reject)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

function escapeCsv(value) {
  const string = String(value ?? '')
  return /[",\n]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string
}

async function compareOrWrite(filePath, content) {
  if (CHECK) {
    const existing = await fs.readFile(filePath, 'utf8').catch(() => '')
    if (existing !== content) throw new Error(`Artifact inventory is stale: ${path.relative(ROOT, filePath)}`)
    return
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, content, 'utf8')
}

const artifacts = []
for (const [collection, relativeDirectory, classification] of COLLECTIONS) {
  const absoluteDirectory = path.join(ROOT, relativeDirectory)
  const files = await listFiles(absoluteDirectory).catch(() => [])
  for (const filePath of files.sort()) {
    const stats = await fs.stat(filePath)
    artifacts.push({
      collection,
      classification,
      path: path.relative(ROOT, filePath).split(path.sep).join('/'),
      bytes: stats.size,
      sha256: await checksum(filePath),
    })
  }
}

artifacts.sort((left, right) => left.path.localeCompare(right.path))
const collections = COLLECTIONS.map(([id, directory, classification]) => {
  const members = artifacts.filter((artifact) => artifact.collection === id)
  return {
    id,
    directory,
    classification,
    files: members.length,
    bytes: members.reduce((sum, artifact) => sum + artifact.bytes, 0),
  }
})

const inventory = {
  schema_version: 1,
  generated_at: '2026-08-05T00:00:00.000Z',
  scope: 'Tracked research code, evidence, full reports, literature, structured source data, processed datasets, exports, and recovered legacy documentation.',
  exclusions: [
    'Participant pitch-deck PDFs and duplicated PDF batches',
    'Rendered PDF page images and previews',
    'Provider credentials and private environment files',
    'Build products, dependency directories, deployment copies, and application caches',
  ],
  totals: {
    collections: collections.length,
    files: artifacts.length,
    bytes: artifacts.reduce((sum, artifact) => sum + artifact.bytes, 0),
  },
  collections,
  artifacts,
}

const fields = ['collection', 'classification', 'path', 'bytes', 'sha256']
const csv = `${fields.join(',')}\n${artifacts.map((artifact) => fields.map((field) => escapeCsv(artifact[field])).join(',')).join('\n')}\n`

await compareOrWrite(JSON_PATH, `${JSON.stringify(inventory, null, 2)}\n`)
await compareOrWrite(CSV_PATH, csv)

process.stdout.write(`${CHECK ? 'Validated' : 'Built'} ${artifacts.length} checksummed artifacts across ${collections.length} collections.\n`)
