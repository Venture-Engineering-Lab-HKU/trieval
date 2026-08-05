import assert from 'node:assert/strict'
import {
  buildTruthByPair,
  enrichRows,
  parseCsv,
  serializeCsv,
  validateEnrichedRows,
} from './enrich-blind-review-export.mjs'

const headers = [
  'pair_id',
  'deck_slot',
  'note_optional',
  'actual_wave',
  'guessed_wave',
  'actual_a8_deck_slot',
  'guessed_a8_deck_slot',
  'prediction_correct',
]

const input = [
  headers,
  ['P001', 'X', 'quoted, note', 'A8', 'A5', 'X', 'Y', 'TRUE'],
  ['P001', 'Y', 'line 1\nline 2', 'A8', 'A8', 'X', 'Y', 'TRUE'],
  ['P002', 'X', '', 'A5', 'A5', 'Y', 'Y', 'FALSE'],
  ['P002', 'Y', '', 'A5', 'A8', 'Y', 'Y', 'FALSE'],
]
const csv = serializeCsv(headers, input.slice(1).map((values) =>
  Object.fromEntries(headers.map((header, index) => [header, values[index]])),
))
const rows = parseCsv(csv)
assert.equal(rows[0].note_optional, 'quoted, note')
assert.equal(rows[1].note_optional, 'line 1\nline 2')

const truthRows = [
  { pair_id: 'P001', deck_x_actual_wave: 'A8', deck_y_actual_wave: 'A5' },
  { pair_id: 'P002', deck_x_actual_wave: 'A5', deck_y_actual_wave: 'A8' },
]
const summary = enrichRows(rows, buildTruthByPair(truthRows))
assert.deepEqual(
  rows.map((row) => [row.pair_id, row.deck_slot, row.actual_wave]),
  [
    ['P001', 'X', 'A8'],
    ['P001', 'Y', 'A5'],
    ['P002', 'X', 'A5'],
    ['P002', 'Y', 'A8'],
  ],
)
assert.deepEqual(
  rows.map((row) => row.prediction_correct),
  ['FALSE', 'FALSE', 'TRUE', 'TRUE'],
)
assert.equal(summary.pairs, 2)
assert.equal(summary.accuracy, 0.5)
assert.equal(validateEnrichedRows(rows).pairs, 2)

assert.throws(
  () => buildTruthByPair([
    { pair_id: 'P999', deck_x_actual_wave: 'A8', deck_y_actual_wave: 'A8' },
  ]),
  /must contain one A5 and one A8/,
)

const invalidRows = rows.map((row) => ({ ...row }))
invalidRows[1].actual_wave = 'A8'
assert.throws(
  () => validateEnrichedRows(invalidRows),
  /actual_wave must vary within P001/,
)

console.log('enrich-blind-review-export tests passed')
