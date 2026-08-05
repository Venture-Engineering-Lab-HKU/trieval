import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const workspace = path.resolve(scriptDirectory, '..')
const sourcePath = path.join(workspace, 'sample_blind_review', 'review-data.js')
const destinationPath = path.join(
  workspace,
  'deployments',
  'blind-review-official-v1',
  'review-data.js',
)

const source = await fs.readFile(sourcePath, 'utf8')
const reviewData = JSON.parse(
  source
    .replace(/^window\.REVIEW_APP_DATA\s*=\s*/, '')
    .replace(/;\s*$/, ''),
)
if (reviewData.pairs.length !== 162) {
  throw new Error(`Expected 162 pairs, found ${reviewData.pairs.length}`)
}

for (const pair of reviewData.pairs) {
  const slots = pair.decks.map((deck) => deck.slot).sort()
  const waves = new Set(pair.decks.map((deck) => deck.actualWave))
  if (
    pair.decks.length !== 2 ||
    slots.join(',') !== 'X,Y' ||
    waves.size !== 2 ||
    !waves.has('A5') ||
    !waves.has('A8')
  ) {
    throw new Error(`${pair.pairId} has an invalid source truth mapping`)
  }
}

const publicReviewData = {
  ...reviewData,
  truthIncludedInPublicBundle: true,
}

await fs.writeFile(
  destinationPath,
  `window.REVIEW_APP_DATA = ${JSON.stringify(publicReviewData, null, 2)};\n`,
  'utf8',
)

console.log(JSON.stringify({
  destinationPath,
  pairs: publicReviewData.pairs.length,
  decks: publicReviewData.pairs.reduce((total, pair) => total + pair.decks.length, 0),
  truthIncludedInPublicBundle: publicReviewData.truthIncludedInPublicBundle,
}, null, 2))
