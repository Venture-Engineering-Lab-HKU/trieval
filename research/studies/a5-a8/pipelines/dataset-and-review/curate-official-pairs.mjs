import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const DEFAULT_AUDIT = 'working_analysis/official-162-zip-audit'
const DEFAULT_DATASET = 'downloads/official-162-zip-v1'
const DEFAULT_OUTPUT = 'downloads/official-162-pairs-v1'

const explicitSelections = new Map([
  [
    '4:6:A8',
    {
      filename: 'C4_006_Bio ink Co.,Ltd._A8ppt.pdf',
      reason: 'selected_explicit_deck_only_export',
      note: 'Selected the 18-page file explicitly labelled A8ppt; the other candidate is a 24-page combined executive-summary/submission export.',
    },
  ],
  [
    '4:37:A8',
    {
      filename: 'C4_037_PairCare_A8 (2).pdf',
      reason: 'selected_without_video_export',
      note: 'Selected the 25-page deck whose PDF title says Without the video; the 26-page candidate adds a video-link page.',
    },
  ],
])

function parseArgs(argv) {
  const args = {
    audit: DEFAULT_AUDIT,
    dataset: DEFAULT_DATASET,
    output: DEFAULT_OUTPUT,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const next = argv[index + 1]
    if (argument === '--audit') {
      args.audit = next
      index += 1
    } else if (argument === '--dataset') {
      args.dataset = next
      index += 1
    } else if (argument === '--out') {
      args.output = next
      index += 1
    } else {
      throw new Error(`Unknown argument: ${argument}`)
    }
  }
  return args
}

function slug(value) {
  return String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'team'
}

function selectionKey(pair, wave) {
  return `${pair.cohort}:${Number(pair.teamId)}:${wave}`
}

function chooseCandidate(pair, wave, candidatePaths, manifestByPath) {
  const candidates = candidatePaths.map((candidatePath) => {
    const file = manifestByPath.get(candidatePath)
    if (!file) throw new Error(`Candidate missing from PDF manifest: ${candidatePath}`)
    return file
  })

  if (candidates.length === 1) {
    return {
      selected: candidates[0],
      rejected: [],
      reason: 'sole_valid_candidate',
      note: 'The official cohort folder contains one valid PDF candidate for this team and wave.',
    }
  }

  const explicit = explicitSelections.get(selectionKey(pair, wave))
  if (explicit) {
    const selected = candidates.find((candidate) => candidate.filename === explicit.filename)
    if (!selected) {
      throw new Error(`Explicit selection not found for ${selectionKey(pair, wave)}: ${explicit.filename}`)
    }
    return {
      selected,
      rejected: candidates.filter((candidate) => candidate !== selected),
      reason: explicit.reason,
      note: explicit.note,
    }
  }

  const deckCandidates = candidates.filter((candidate) => candidate.pageCount > 1)
  if (deckCandidates.length === 1) {
    return {
      selected: deckCandidates[0],
      rejected: candidates.filter((candidate) => candidate !== deckCandidates[0]),
      reason: 'excluded_one_page_supplement',
      note: 'Selected the multi-page deck and excluded a one-page video/link supplement.',
    }
  }

  const hashes = new Set(candidates.map((candidate) => candidate.sha256))
  if (hashes.size === 1) {
    const preferred = candidates.find((candidate) => {
      const name = candidate.filename.toLowerCase()
      return !name.includes('a98') && !/\(\d+\)\.pdf$/i.test(name)
    }) || candidates.find((candidate) => !candidate.filename.toLowerCase().includes('a98')) || candidates[0]
    return {
      selected: preferred,
      rejected: candidates.filter((candidate) => candidate !== preferred),
      reason: 'collapsed_byte_identical_duplicate',
      note: 'The files are byte-identical; selected the canonical filename.',
    }
  }

  throw new Error(
    `No safe selection rule for ${selectionKey(pair, wave)}: ${candidates.map((candidate) => candidate.filename).join(', ')}`,
  )
}

async function sha256(filePath) {
  const data = await fs.readFile(filePath)
  return crypto.createHash('sha256').update(data).digest('hex')
}

async function linkOrCopy(source, target) {
  try {
    await fs.link(source, target)
    return 'hardlink'
  } catch (error) {
    if (error?.code !== 'EXDEV' && error?.code !== 'EPERM' && error?.code !== 'EACCES') throw error
    await fs.copyFile(source, target)
    return 'copy'
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const cwd = process.cwd()
  const auditRoot = path.resolve(cwd, args.audit)
  const datasetRoot = path.resolve(cwd, args.dataset)
  const outputRoot = path.resolve(cwd, args.output)
  const buildRoot = `${outputRoot}.build-${process.pid}`

  try {
    await fs.access(outputRoot)
    throw new Error(`Output already exists; refusing to overwrite it: ${outputRoot}`)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }

  const pairAudit = JSON.parse(await fs.readFile(path.join(auditRoot, 'pair-audit.json'), 'utf8'))
  const pdfManifest = JSON.parse(await fs.readFile(path.join(auditRoot, 'pdf-manifest.json'), 'utf8'))
  const manifestByPath = new Map(pdfManifest.map((file) => [file.relativePath, file]))
  const cohortSequence = new Map()
  const selections = []
  const rejectedCandidatePaths = new Set()
  let hardlinks = 0
  let copies = 0

  if (pairAudit.pairs.length !== 162) {
    throw new Error(`Expected 162 roster pairs, found ${pairAudit.pairs.length}`)
  }

  await fs.mkdir(buildRoot, { recursive: false })

  for (const pair of pairAudit.pairs) {
    const sequence = (cohortSequence.get(pair.cohort) || 0) + 1
    cohortSequence.set(pair.cohort, sequence)
    const teamId = pair.teamId ? String(Number(pair.teamId)).padStart(3, '0') : 'no-id'
    const pairDirectoryName = `pair-${String(sequence).padStart(3, '0')}_${teamId}_${slug(pair.teamName)}`
    const pairDirectory = path.join(buildRoot, `cohort-${pair.cohort}`, pairDirectoryName)
    await fs.mkdir(pairDirectory, { recursive: true })

    const waveSelections = {}
    for (const [wave, candidatePaths, targetName] of [
      ['A5', pair.a5Candidates, 'source-week-5.pdf'],
      ['A8', pair.a8Candidates, 'source-week-8.pdf'],
    ]) {
      if (!candidatePaths.length) throw new Error(`Missing ${wave} candidate for ${pair.teamName}`)
      const decision = chooseCandidate(pair, wave, candidatePaths, manifestByPath)
      const source = path.resolve(datasetRoot, decision.selected.relativePath)
      const target = path.join(pairDirectory, targetName)
      const transferMethod = await linkOrCopy(source, target)
      if (transferMethod === 'hardlink') hardlinks += 1
      else copies += 1

      const targetHash = await sha256(target)
      if (targetHash !== decision.selected.sha256) {
        throw new Error(`Hash mismatch after preparing ${target}`)
      }
      for (const rejected of decision.rejected) rejectedCandidatePaths.add(rejected.relativePath)

      waveSelections[wave] = {
        target: path.relative(buildRoot, target),
        source: decision.selected.relativePath,
        sourceFilename: decision.selected.filename,
        pageCount: decision.selected.pageCount,
        byteSize: decision.selected.byteSize,
        sha256: decision.selected.sha256,
        transferMethod,
        decisionReason: decision.reason,
        decisionNote: decision.note,
        rejectedCandidates: decision.rejected.map((candidate) => ({
          source: candidate.relativePath,
          filename: candidate.filename,
          pageCount: candidate.pageCount,
          byteSize: candidate.byteSize,
          sha256: candidate.sha256,
        })),
      }
    }

    selections.push({
      rosterIndex: pair.rosterIndex,
      cohort: pair.cohort,
      cohortSequence: sequence,
      teamId: pair.teamId,
      teamName: pair.teamName,
      pairDirectory: path.relative(buildRoot, pairDirectory),
      waves: waveSelections,
    })
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    sourceDataset: path.relative(cwd, datasetRoot),
    curatedDataset: path.relative(cwd, outputRoot),
    teams: selections.length,
    pdfs: selections.length * 2,
    cohorts: Object.fromEntries([...cohortSequence.entries()].map(([cohort, count]) => [`cohort_${cohort}`, count])),
    transferMethods: { hardlink: hardlinks, copy: copies },
    rejectedDuplicateCandidates: rejectedCandidatePaths.size,
    unmatchedSourcePdfs: pairAudit.unmatchedFiles,
    blindReady: false,
    redactionReady: false,
  }

  const selectionManifest = { summary, selections }
  await fs.writeFile(
    path.join(buildRoot, 'selection-manifest.json'),
    `${JSON.stringify(selectionManifest, null, 2)}\n`,
    'utf8',
  )
  await fs.writeFile(
    path.join(buildRoot, 'README.md'),
    `# Official 162-pair source dataset\n\n` +
      `This working dataset contains exactly one Week 5 and one Week 8 PDF for each of the 162 official roster teams, organized by cohort.\n\n` +
      `- Teams: ${summary.teams}\n` +
      `- PDFs: ${summary.pdfs}\n` +
      `- Cohort counts: ${Object.values(summary.cohorts).join(', ')}\n` +
      `- Duplicate candidates excluded from the working set: ${summary.rejectedDuplicateCandidates}\n` +
      `- Unmatched one-wave source PDFs excluded: ${summary.unmatchedSourcePdfs.length}\n\n` +
      `The original extracted ZIP dataset is unchanged. This is a source-organized dataset, not a blind or redacted reviewer dataset. The full provenance, hashes, page counts, and duplicate-selection decisions are in selection-manifest.json.\n`,
    'utf8',
  )

  await fs.rename(buildRoot, outputRoot)
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error))
  process.exit(1)
})
