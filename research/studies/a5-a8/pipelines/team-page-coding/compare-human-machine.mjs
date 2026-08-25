#!/usr/bin/env node

import fsp from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const RESULTS = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08/vision_results.json')
const SUMMARY = path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08/vision_candidate_summary.json')
const OUTPUT = path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08')
const PRIVATE_OUTPUT = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08')

const esc = (value) => {
  const text = value == null ? '' : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
async function csv(file, rows) {
  const headers = Object.keys(rows[0] || {})
  await fsp.writeFile(file, `${[headers.join(','), ...rows.map((row) => headers.map((header) => esc(row[header])).join(','))].join('\n')}\n`, 'utf8')
}
function hash(deck) {
  let value = 2166136261
  for (const char of `${deck.team_name}|${deck.wave}`) value = Math.imul(value ^ char.charCodeAt(0), 16777619)
  return value >>> 0
}
const countLines = (value) => String(value || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).length
const int = (value) => {
  const text = String(value ?? '').trim()
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : null
}
const lineSet = (value) => new Set(String(value || '').split(/\r?\n/).map((line) => line.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()).filter(Boolean))
const setExact = (left, right) => left.size === right.size && [...left].every((value) => right.has(value))

async function main() {
  const input = process.argv[2]
  if (!input) throw new Error('Usage: node compare-human-machine.mjs <exported-review.json>')
  const [payload, results, candidateSummary] = await Promise.all([fsp.readFile(path.resolve(input), 'utf8').then(JSON.parse), fsp.readFile(RESULTS, 'utf8').then(JSON.parse), fsp.readFile(SUMMARY, 'utf8').then(JSON.parse)])
  if (candidateSummary.validity_status !== 'candidate_not_validated') throw new Error('Expected the quarantined visual candidate dataset before comparison.')
  const reviews = payload.reviews || payload
  const pilot = results.filter((result) => result.deck.wave === 'A8').sort((a, b) => hash(a.deck) - hash(b.deck)).slice(0, 10)
  const missing = pilot.filter((result) => {
    const review = reviews[result.deck.deck_id]
    if (!review?.status || review.status === 'uncertain' || !['yes', 'no'].includes(review.team_page)) return true
    if (int(review.advisors) == null || int(review.advisors) < 0 || countLines(review.advisor_titles) !== int(review.advisors)) return true
    if (review.team_page === 'yes' && (int(review.founders) == null || int(review.founders) < 1 || !String(review.pages || '').trim() || countLines(review.founder_titles) !== int(review.founders))) return true
    return false
  })
  if (missing.length) throw new Error(`Pilot is incomplete: ${missing.map((result) => result.deck.team_name).join(', ')}`)
  const rows = pilot.map((result) => {
    const manual = reviews[result.deck.deck_id]
    const manualFounders = int(manual.founders)
    const manualAdvisors = int(manual.advisors)
    const machinePresent = result.normalized.team_page_present == null ? 'unclear' : result.normalized.team_page_present ? 'yes' : 'no'
    const manualCsuite = countLines(manual.csuite)
    const machineFounders = result.normalized.people.filter((person) => person.category === 'founding_team').map((person) => `${person.name_as_printed} | ${person.title_as_printed}`).join('\n')
    const machineAdvisors = result.normalized.people.filter((person) => person.category === 'advisor').map((person) => `${person.name_as_printed} | ${person.title_as_printed}`).join('\n')
    const machineCsuite = result.normalized.c_suite_members.map((person) => `${person.name_as_printed} | ${person.title_as_printed}`).join('\n')
    return {
      deck_id: result.deck.deck_id, team_name: result.deck.team_name, cohort: result.deck.cohort, wave: result.deck.wave,
      manual_status: manual.status, manual_team_page: manual.team_page, machine_team_page: machinePresent,
      team_page_exact: Number(manual.team_page === machinePresent),
      manual_founders: manualFounders, machine_founders: result.normalized.n_founding_team,
      founder_exact: Number(manualFounders != null && result.normalized.n_founding_team != null && manualFounders === result.normalized.n_founding_team),
      founder_absolute_error: manualFounders == null || result.normalized.n_founding_team == null ? '' : Math.abs(manualFounders - result.normalized.n_founding_team),
      manual_advisors: manualAdvisors, machine_advisors: result.normalized.n_advisors,
      advisor_exact: Number(manualAdvisors != null && result.normalized.n_advisors != null && manualAdvisors === result.normalized.n_advisors),
      advisor_absolute_error: manualAdvisors == null || result.normalized.n_advisors == null ? '' : Math.abs(manualAdvisors - result.normalized.n_advisors),
      founder_people_title_exact: Number(setExact(lineSet(manual.founder_titles), lineSet(machineFounders))),
      advisor_people_title_exact: Number(setExact(lineSet(manual.advisor_titles), lineSet(machineAdvisors))),
      manual_c_suite: manualCsuite, machine_c_suite: result.normalized.c_suite_members.length,
      c_suite_count_exact: Number(manualCsuite === result.normalized.c_suite_members.length),
      c_suite_people_title_exact: Number(setExact(lineSet(manual.csuite), lineSet(machineCsuite))),
      manual_pages: manual.pages, machine_pages: result.normalized.team_page_numbers.join(','),
      manual_females: countLines(manual.females), machine_females: '',
      adjudication_reason: manual.notes || '',
    }
  })
  const rate = (field, selected = rows) => selected.length ? selected.reduce((sum, row) => sum + Number(row[field]), 0) / selected.length : null
  const mean = (field) => { const values = rows.map((row) => row[field]).filter((value) => value !== '').map(Number); return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null }
  const humanTeamPages = rows.filter((row) => row.manual_team_page === 'yes')
  const machineCountedTeamPages = humanTeamPages.filter((row) => row.machine_founders != null)
  const foundingExact = rate('founder_exact', humanTeamPages)
  const foundingCoverage = humanTeamPages.length ? machineCountedTeamPages.length / humanTeamPages.length : null
  const foundingGatePassed = humanTeamPages.length > 0 && foundingExact >= 0.85 && foundingCoverage >= 0.85
  const summary = {
    generated_at: new Date().toISOString(), pilot_decks: rows.length,
    team_page_exact_agreement: rate('team_page_exact'),
    founding_count_eligible_team_page_decks: humanTeamPages.length,
    founding_count_exact_agreement: foundingExact, founding_count_coverage: foundingCoverage, founding_count_mae: mean('founder_absolute_error'),
    advisor_count_exact_agreement: rate('advisor_exact'), advisor_count_mae: mean('advisor_absolute_error'),
    c_suite_count_exact_agreement: rate('c_suite_count_exact'),
    founder_people_title_exact_agreement: rate('founder_people_title_exact'),
    advisor_people_title_exact_agreement: rate('advisor_people_title_exact'),
    c_suite_people_title_exact_agreement: rate('c_suite_people_title_exact'),
    founding_gate_threshold: 0.85,
    founding_gate_status: foundingGatePassed ? 'passed' : 'failed_stop_and_adjudicate',
    disagreements: rows.filter((row) => !row.team_page_exact || !row.founder_exact || !row.advisor_exact || !row.c_suite_count_exact).length,
    machine_method: 'local_rendered_page_apple_vision_layout_v1',
    caveat: 'The machine deliberately abstains on female presentation. Human female/title fields are retained but are not included in machine agreement.',
  }
  await Promise.all([
    fsp.writeFile(path.join(OUTPUT, 'manual_vision_agreement.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8'),
    csv(path.join(PRIVATE_OUTPUT, 'manual_vision_disagreements.csv'), rows),
  ])
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

await main()
