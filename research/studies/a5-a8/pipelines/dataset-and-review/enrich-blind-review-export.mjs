import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const defaultKeyPath = path.resolve(
  scriptDirectory,
  '..',
  'working_analysis',
  'blind-review-official-v1',
  'admin-pair-key.csv',
)

const truthDerivedColumns = [
  'actual_wave',
  'actual_a8_deck_slot',
  'prediction_correct',
]

export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        quoted = false
      } else {
        field += character
      }
    } else if (character === '"') {
      quoted = true
    } else if (character === ',') {
      row.push(field)
      field = ''
    } else if (character === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (character !== '\r') {
      field += character
    }
  }

  if (quoted) {
    throw new Error('CSV ended inside a quoted field')
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  if (rows.length === 0) {
    throw new Error('CSV is empty')
  }

  const headers = rows[0]
  if (new Set(headers).size !== headers.length) {
    throw new Error('CSV contains duplicate column names')
  }

  return rows.slice(1).filter((values) => values.some(Boolean)).map((values, rowIndex) => {
    if (values.length !== headers.length) {
      throw new Error(
        `CSV row ${rowIndex + 2} has ${values.length} fields; expected ${headers.length}`,
      )
    }
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]))
  })
}

function encodeCsvValue(value) {
  const text = value == null ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function serializeCsv(headers, rows) {
  return [
    headers.map(encodeCsvValue).join(','),
    ...rows.map((row) => headers.map((header) => encodeCsvValue(row[header])).join(',')),
  ].join('\r\n') + '\r\n'
}

function requireColumns(rows, columns, label) {
  if (rows.length === 0) {
    throw new Error(`${label} contains no data rows`)
  }
  const missing = columns.filter((column) => !(column in rows[0]))
  if (missing.length > 0) {
    throw new Error(`${label} is missing required columns: ${missing.join(', ')}`)
  }
}

export function buildTruthByPair(keyRows) {
  requireColumns(
    keyRows,
    ['pair_id', 'deck_x_actual_wave', 'deck_y_actual_wave'],
    'Admin key',
  )
  const truthByPair = new Map()

  for (const row of keyRows) {
    const pairId = row.pair_id.trim()
    if (!pairId) throw new Error('Admin key contains a blank pair_id')
    if (truthByPair.has(pairId)) {
      throw new Error(`Admin key contains duplicate pair_id ${pairId}`)
    }
    const truth = {
      X: row.deck_x_actual_wave.trim().toUpperCase(),
      Y: row.deck_y_actual_wave.trim().toUpperCase(),
    }
    const waves = new Set([truth.X, truth.Y])
    if (waves.size !== 2 || !waves.has('A5') || !waves.has('A8')) {
      throw new Error(
        `Admin key ${pairId} must contain one A5 and one A8; found X=${truth.X || '(blank)'}, Y=${truth.Y || '(blank)'}`,
      )
    }
    truthByPair.set(pairId, truth)
  }

  return truthByPair
}

function groupExportRows(rows) {
  requireColumns(
    rows,
    [
      'pair_id',
      'deck_slot',
      'actual_wave',
      'guessed_wave',
      'actual_a8_deck_slot',
      'guessed_a8_deck_slot',
      'prediction_correct',
    ],
    'Rater export',
  )
  const byPair = new Map()
  for (const row of rows) {
    const pairId = row.pair_id.trim()
    const slot = row.deck_slot.trim().toUpperCase()
    if (!pairId) throw new Error('Rater export contains a blank pair_id')
    if (!['X', 'Y'].includes(slot)) {
      throw new Error(`Rater export ${pairId} has invalid deck_slot ${slot || '(blank)'}`)
    }
    row.pair_id = pairId
    row.deck_slot = slot
    if (!byPair.has(pairId)) byPair.set(pairId, [])
    byPair.get(pairId).push(row)
  }

  for (const [pairId, pairRows] of byPair) {
    const slots = pairRows.map((row) => row.deck_slot).sort()
    if (pairRows.length !== 2 || slots.join(',') !== 'X,Y') {
      throw new Error(
        `Rater export ${pairId} must contain exactly one X row and one Y row; found ${slots.join(',') || '(none)'}`,
      )
    }
  }
  return byPair
}

export function validateEnrichedRows(rows) {
  const byPair = groupExportRows(rows)
  let guessedPairs = 0
  let correctPairs = 0

  for (const [pairId, pairRows] of byPair) {
    const actualWaves = new Set(pairRows.map((row) => row.actual_wave))
    if (
      actualWaves.size !== 2 ||
      !actualWaves.has('A5') ||
      !actualWaves.has('A8')
    ) {
      throw new Error(
        `Validation failed: actual_wave must vary within ${pairId} and contain one A5 and one A8`,
      )
    }

    const actualA8Row = pairRows.find((row) => row.actual_wave === 'A8')
    const actualA8Slots = new Set(pairRows.map((row) => row.actual_a8_deck_slot))
    if (
      actualA8Slots.size !== 1 ||
      !actualA8Slots.has(actualA8Row.deck_slot)
    ) {
      throw new Error(`Validation failed: actual_a8_deck_slot is inconsistent in ${pairId}`)
    }

    const guessedA8Slots = new Set(
      pairRows.map((row) => row.guessed_a8_deck_slot).filter(Boolean),
    )
    if (guessedA8Slots.size > 1) {
      throw new Error(`Validation failed: guessed_a8_deck_slot varies within ${pairId}`)
    }
    const guessedA8Slot = [...guessedA8Slots][0] || ''
    const expectedCorrect = guessedA8Slot
      ? guessedA8Slot === actualA8Row.deck_slot
        ? 'TRUE'
        : 'FALSE'
      : ''
    if (pairRows.some((row) => row.prediction_correct !== expectedCorrect)) {
      throw new Error(`Validation failed: prediction_correct is inconsistent in ${pairId}`)
    }
    if (guessedA8Slot) {
      guessedPairs += 1
      if (expectedCorrect === 'TRUE') correctPairs += 1
    }
  }

  return {
    rows: rows.length,
    pairs: byPair.size,
    guessedPairs,
    correctPairs,
    accuracy: guessedPairs > 0 ? correctPairs / guessedPairs : null,
  }
}

export function enrichRows(rows, truthByPair) {
  const byPair = groupExportRows(rows)
  let correctedActualWaveCells = 0
  let correctedPredictionCells = 0

  for (const [pairId, pairRows] of byPair) {
    const truth = truthByPair.get(pairId)
    if (!truth) throw new Error(`Admin key has no truth row for ${pairId}`)
    const actualA8Slot = truth.X === 'A8' ? 'X' : 'Y'
    const guessedSlots = new Set(
      pairRows.map((row) => row.guessed_a8_deck_slot.trim().toUpperCase()).filter(Boolean),
    )
    if (guessedSlots.size > 1) {
      throw new Error(`Rater export ${pairId} has conflicting guessed_a8_deck_slot values`)
    }
    const guessedA8Slot = [...guessedSlots][0] || ''
    if (guessedA8Slot && !['X', 'Y'].includes(guessedA8Slot)) {
      throw new Error(`Rater export ${pairId} has invalid guessed_a8_deck_slot ${guessedA8Slot}`)
    }
    const predictionCorrect = guessedA8Slot
      ? guessedA8Slot === actualA8Slot
        ? 'TRUE'
        : 'FALSE'
      : ''

    for (const row of pairRows) {
      const expectedActualWave = truth[row.deck_slot]
      if (row.actual_wave !== expectedActualWave) correctedActualWaveCells += 1
      if (row.prediction_correct !== predictionCorrect) correctedPredictionCells += 1
      row.actual_wave = expectedActualWave
      row.actual_a8_deck_slot = actualA8Slot
      row.prediction_correct = predictionCorrect

      if (guessedA8Slot) {
        const expectedGuessedWave = row.deck_slot === guessedA8Slot ? 'A8' : 'A5'
        if (row.guessed_wave && row.guessed_wave !== expectedGuessedWave) {
          throw new Error(
            `Rater export ${pairId} ${row.deck_slot} has guessed_wave=${row.guessed_wave}, inconsistent with guessed_a8_deck_slot=${guessedA8Slot}`,
          )
        }
        row.guessed_wave = expectedGuessedWave
      }
    }
  }

  const validation = validateEnrichedRows(rows)
  return {
    ...validation,
    correctedActualWaveCells,
    correctedPredictionCells,
  }
}

function parseArguments(argumentsList) {
  const options = {}
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index]
    if (!['--input', '--output', '--key'].includes(argument)) {
      throw new Error(`Unknown argument: ${argument}`)
    }
    const value = argumentsList[index + 1]
    if (!value) throw new Error(`${argument} requires a path`)
    options[argument.slice(2)] = path.resolve(value)
    index += 1
  }
  if (!options.input || !options.output) {
    throw new Error(
      'Usage: node scripts/enrich-blind-review-export.mjs --input INPUT.csv --output OUTPUT.csv [--key admin-pair-key.csv]',
    )
  }
  options.key ||= defaultKeyPath
  if (options.input === options.output) {
    throw new Error('Refusing to overwrite the source CSV; choose a different --output path')
  }
  return options
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  const [inputText, keyText] = await Promise.all([
    fs.readFile(options.input, 'utf8'),
    fs.readFile(options.key, 'utf8'),
  ])
  const inputHeaders = inputText.slice(0, inputText.indexOf('\n')).replace(/\r$/, '').split(',')
  const rows = parseCsv(inputText)
  const keyRows = parseCsv(keyText)
  const truthByPair = buildTruthByPair(keyRows)
  const summary = enrichRows(rows, truthByPair)
  await fs.mkdir(path.dirname(options.output), { recursive: true })
  await fs.writeFile(options.output, serializeCsv(inputHeaders, rows), 'utf8')
  console.log(JSON.stringify({ output: options.output, ...summary }, null, 2))
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}

export { truthDerivedColumns }
