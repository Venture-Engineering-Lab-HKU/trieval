import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const workspace = path.resolve(scriptDirectory, '..')
const reviewerDirectory = path.join(workspace, 'sample_blind_review')
const sourceDeckDirectory = path.join(reviewerDirectory, 'deck-files-official-v1')
const outputDirectory = path.join(workspace, 'deployments', 'blind-review-official-v1')
const outputDeckDirectory = path.join(outputDirectory, 'deck-files-official-v1')

async function ensureAbsent(target) {
  try {
    await fs.access(target)
    throw new Error(`Refusing to overwrite existing deployment bundle: ${target}`)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

await ensureAbsent(outputDirectory)
await fs.mkdir(outputDeckDirectory, { recursive: true })

const reviewDataSource = await fs.readFile(
  path.join(reviewerDirectory, 'review-data.js'),
  'utf8',
)
const reviewData = JSON.parse(
  reviewDataSource
    .replace(/^window\.REVIEW_APP_DATA\s*=\s*/, '')
    .replace(/;\s*$/, ''),
)

const publicReviewData = {
  ...reviewData,
  truthIncludedInPublicBundle: true,
}

const indexHtml = await fs.readFile(path.join(reviewerDirectory, 'index.html'), 'utf8')

await fs.writeFile(path.join(outputDirectory, 'index.html'), indexHtml, 'utf8')
await fs.writeFile(
  path.join(outputDirectory, 'review-data.js'),
  `window.REVIEW_APP_DATA = ${JSON.stringify(publicReviewData, null, 2)};\n`,
  'utf8',
)
await fs.writeFile(
  path.join(outputDirectory, 'Dockerfile'),
  'FROM nginx:alpine\nCOPY . /usr/share/nginx/html\nEXPOSE 80\n',
  'utf8',
)
await fs.writeFile(
  path.join(outputDirectory, '.railwayignore'),
  '.DS_Store\n*.csv\nadmin-pair-key*\n',
  'utf8',
)

const deckFiles = (await fs.readdir(sourceDeckDirectory))
  .filter((filename) => /^P\d{3}-[XY]\.pdf$/.test(filename))
  .sort()

if (deckFiles.length !== 324) {
  throw new Error(`Expected 324 official neutral PDFs, found ${deckFiles.length}`)
}

for (const filename of deckFiles) {
  await fs.link(
    path.join(sourceDeckDirectory, filename),
    path.join(outputDeckDirectory, filename),
  )
}

console.log(JSON.stringify({
  outputDirectory,
  pairs: publicReviewData.pairs.length,
  pdfs: deckFiles.length,
  truthIncludedInPublicBundle: true,
}, null, 2))
