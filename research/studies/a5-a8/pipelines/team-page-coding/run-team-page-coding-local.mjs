#!/usr/bin/env node

import fsp from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const defaults = {
  coverage: path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08/source_coverage.json'),
  slides: path.join(ROOT, 'data/interim/a5-a8/slide-text-ocr-2026-08/slide_text_long.jsonl'),
  output: path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08'),
  private: path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08'),
}

const TEAM_HEADING = /\b(?:our\s+team|meet\s+(?:our\s+)?team|founding\s+team|the\s+team|management\s+team|leadership\s+team|core\s+team|co-?founders?)\b|(?:ทีมงาน|ทีมของเรา|ผู้ก่อตั้ง|ผู้ร่วมก่อตั้ง|คณะผู้บริหาร)/iu
const GENERIC_TEAM = /\b(?:team|founder|co-?founder|advisor|mentor|leadership|management)\b|(?:ทีม|ผู้ก่อตั้ง|ที่ปรึกษา|ผู้บริหาร)/iu
const ADVISOR = /\b(?:advisor|adviser|mentor|consultant|board\s+member|investor|angel)\b|(?:ที่ปรึกษา|เมนเทอร์|กรรมการที่ปรึกษา)/iu
const ROLE = /\b(?:co-?founder|founder|chief\s+[a-z& -]{2,40}?\s+officer|CEO|CTO|COO|CFO|CMO|CPO|CIO|CSO|CRO|CHRO|CLO|CDO|managing\s+director|general\s+manager|product\s+manager|project\s+manager|head\s+of\s+[a-z& -]{2,40}|(?:business|product|marketing|technology|technical|operations?|finance|sales|software|data|design|creative)\s+(?:lead|director|manager|head)|engineer|developer|designer|scientist|advisor|adviser|mentor|consultant|board\s+member)\b|(?:ผู้ร่วมก่อตั้ง|ผู้ก่อตั้ง|ประธานเจ้าหน้าที่[^\n,;|]{0,35}|กรรมการผู้จัดการ|ผู้จัดการทั่วไป|หัวหน้า[^\n,;|]{0,30}|วิศวกร|นักพัฒนา|นักออกแบบ|นักวิทยาศาสตร์|ที่ปรึกษา)/giu
const CHIEF = /\b(?:chief\s+[a-z& -]{2,40}?\s+officer|CEO|CTO|COO|CFO|CMO|CPO|CIO|CSO|CRO|CHRO|CLO|CDO)\b|(?:ประธานเจ้าหน้าที่[^\n,;|]{0,35})/iu
const NEGATIVE = /\b(?:problem|solution|market|traction|roadmap|financial|revenue|business\s+model|competitor|competition|thank\s+you|contact\s+us)\b|(?:ปัญหา|โซลูชัน|ตลาด|แผนธุรกิจ|คู่แข่ง|ขอบคุณ)/iu
const FEMALE_HONORIFIC = /(?:\b(?:ms|mrs|miss)\.?\s+|(?:นางสาว|นาง)\s*)/iu
const STOP_NAME = /^(?:team|our team|founder|cofounder|advisor|management|leadership|experience|education|contact|email|linkedin|company|problem|solution|market|thank you|data|software|application|technology|technical|product|marketing|operations?|finance|design|sales|business|creative)$/iu

function argsFrom(argv) {
  const args = { ...defaults }
  for (let i = 0; i < argv.length; i += 1) {
    if (['--coverage', '--slides', '--output', '--private'].includes(argv[i])) args[argv[i].slice(2)] = path.resolve(argv[++i])
    else if (['--help', '-h'].includes(argv[i])) {
      process.stdout.write('Local-only team-page extraction from bilingual page OCR.\n')
      process.exit(0)
    } else throw new Error(`Unknown argument: ${argv[i]}`)
  }
  return args
}

const esc = (value) => {
  const text = value == null ? '' : Array.isArray(value) ? value.join('; ') : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}
async function writeCsv(file, rows) {
  if (!rows.length) return fsp.writeFile(file, '', 'utf8')
  const headers = Object.keys(rows[0])
  const text = [headers.join(','), ...rows.map((row) => headers.map((header) => esc(row[header])).join(','))].join('\n')
  await fsp.writeFile(file, `${text}\n`, 'utf8')
}
const norm = (value) => String(value || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const uniq = (values) => [...new Set(values)]
const roles = (text) => uniq([...String(text || '').matchAll(ROLE)].map((match) => match[0].trim()))
const chief = (title) => String(title || '').match(CHIEF)?.[0]?.trim() || ''

function pageLines(page) {
  const native = String(page.slide_text_native || '').trim()
  const ocr = String(page.slide_text_ocr || '').trim()
  const selected = Number(page.native_chars) >= 100 ? native : ocr || native
  return selected.split(/\r?\n/).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

function signal(page) {
  const lines = pageLines(page)
  const text = lines.join('\n')
  const foundRoles = roles(text)
  const heading = TEAM_HEADING.test(text)
  const generic = GENERIC_TEAM.test(text)
  const negative = NEGATIVE.test(lines.slice(0, 4).join(' '))
  const emails = (text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g) || []).length
  const score = (heading ? 7 : 0) + (generic ? 2 : 0) + Math.min(8, foundRoles.length * 2) + (foundRoles.length >= 2 ? 2 : 0) + (emails >= 2 ? 1 : 0) - (negative && !heading ? 4 : 0)
  return { page, lines, roles: foundRoles, heading, score }
}

function plausibleName(line) {
  const value = String(line || '').replace(/^[•·\-–—|:;\s]+|[•·\-–—|:;\s]+$/g, '').trim()
  if (!value || value.length < 3 || value.length > 80 || /\d{2,}/.test(value)) return false
  if (STOP_NAME.test(value) || TEAM_HEADING.test(value) || roles(value).length) return false
  if (/^the\b.*\bof\b/iu.test(value)) return false
  if (/@|https?:|www\.|linkedin/i.test(value)) return false
  const words = value.split(/\s+/)
  if (words.length > 5 || /\b(?:and|of|for|with|startup|companies|architect|engineering|lead|manager|research|users?)\b/iu.test(value)) return false
  const letters = (value.match(/\p{L}/gu) || []).length
  if (letters < 3) return false
  if (/[\u0E00-\u0E7F]/u.test(value)) return words.length <= 4
  if (words.length === 1) return /^[A-Z][A-Z.'’-]{1,30}$/u.test(value)
  return words.every((word) => /^(?:[A-Z][\p{L}.'’-]*|[A-Z]{2,})$/u.test(word))
}

function stripRole(line) {
  return String(line || '').replace(ROLE, ' ').replace(/\b(?:and|&|at)\b/giu, ' ')
    .replace(/[•·|,:;()\[\]–—-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function nameNear(lines, index, role) {
  const same = stripRole(lines[index])
  if (plausibleName(same)) return same
  for (const offset of [-1, 1, -2, 2]) if (plausibleName(lines[index + offset])) return lines[index + offset].trim()
  return ''
}

function affiliation(line) {
  return String(line || '').match(/\b(?:ex[- ]|formerly\s+(?:at|with)\s+|at\s+)([A-Z][^,;|]{2,50})/u)?.[1]?.trim() || ''
}

function peopleFrom(pageSignal) {
  const people = []
  for (let index = 0; index < pageSignal.lines.length; index += 1) {
    const line = pageSignal.lines[index]
    for (const title of roles(line)) {
      const name = nameNear(pageSignal.lines, index, title)
      if (!name) continue
      const female = FEMALE_HONORIFIC.test(`${name} ${line}`)
      people.push({
        name_as_printed: name, title_as_printed: title,
        category: ADVISOR.test(title) ? 'advisor' : 'founding_team',
        page_number: Number(pageSignal.page.slide_no), with_photo: null,
        prior_affiliation: affiliation(line), gender_code: female ? 'female' : 'unclear',
        gender_construct: female ? 'explicit_textual_honorific_not_self_identified' : 'not_inferred_from_name_or_image',
        gender_evidence: female ? `Explicit honorific in text: ${(`${name} ${line}`.match(FEMALE_HONORIFIC) || [''])[0].trim()}` : '',
        confidence: name.startsWith('Unnamed person') ? 1 : pageSignal.heading ? 3 : 2,
        notes: 'Local OCR/title heuristic; human confirmation required.',
      })
    }
  }
  return people
}

function selectPages(pages) {
  const ranked = pages.map(signal).sort((a, b) => b.score - a.score || Number(a.page.slide_no) - Number(b.page.slide_no))
  if (!ranked[0] || ranked[0].score < 5) return { present: false, selected: [], candidates: ranked.slice(0, 5) }
  const selected = ranked.filter((item) => item.score >= Math.max(5, ranked[0].score - 4)).slice(0, 3)
    .sort((a, b) => Number(a.page.slide_no) - Number(b.page.slide_no))
  return { present: true, selected, candidates: ranked.slice(0, 5) }
}

function analyze(deck, pages) {
  const choice = selectPages(pages)
  const peopleMap = new Map()
  for (const person of choice.selected.flatMap(peopleFrom)) {
    const key = norm(person.name_as_printed.startsWith('Unnamed person') ? `${person.name_as_printed}_${person.title_as_printed}_${person.page_number}` : person.name_as_printed)
    const prior = peopleMap.get(key)
    if (!prior || person.confidence > prior.confidence) peopleMap.set(key, person)
  }
  const people = [...peopleMap.values()]
  const founders = people.filter((person) => person.category === 'founding_team')
  const advisors = people.filter((person) => person.category === 'advisor')
  const imageOnly = choice.selected.length > 0 && choice.selected.every((item) => Number(item.page.native_chars) < 80 && Number(item.page.ocr_chars) >= 40)
  const flags = ['local_heuristic_requires_human_validation', 'photo_presence_requires_visual_review']
  if (!choice.present) flags.push('no_team_page_detected')
  if (choice.present && founders.length === 0) flags.push('team_page_detected_without_parsed_founders')
  const roleSignals = choice.selected.reduce((sum, item) => sum + item.roles.length, 0)
  if (roleSignals > people.length) flags.push('unpaired_role_terms')
  if (imageOnly) flags.push('image_only_team_page')
  if (!founders.some((person) => person.gender_code === 'female')) flags.push('female_composition_requires_visual_review')
  const confidence = !choice.present || !founders.length ? 1 : choice.selected.some((item) => item.heading) && !flags.includes('unpaired_role_terms') ? 3 : 2
  return {
    status: 'ok', deck, method: 'local_bilingual_ocr_title_heuristic_v1', timestamp: new Date().toISOString(),
    normalized: {
      team_page_present: choice.present, team_page_numbers: choice.selected.map((item) => Number(item.page.slide_no)),
      team_page_is_image_only: imageOnly,
      team_page_evidence: choice.selected.map((item) => `p${item.page.slide_no}: score ${item.score}; ${item.roles.join(', ')}`).join(' | '),
      candidate_pages: choice.candidates.map((item) => ({ page_number: Number(item.page.slide_no), score: item.score, roles: item.roles, heading: item.heading })),
      people, n_founding_team: founders.length, n_advisors: advisors.length, n_unclear: 0,
      n_with_photo: null, n_with_title: founders.filter((person) => person.title_as_printed).length,
      n_with_prior_employer: founders.filter((person) => person.prior_affiliation).length,
      founder_titles: founders.map((person) => person.title_as_printed).filter(Boolean),
      advisor_titles: advisors.map((person) => person.title_as_printed).filter(Boolean),
      perceived_female_founders: founders.filter((person) => person.gender_code === 'female').map((person) => person.name_as_printed),
      perceived_female_founder_titles: founders.filter((person) => person.gender_code === 'female').map((person) => person.title_as_printed),
      c_suite_members: founders.map((person) => ({ ...person, c_suite_title: chief(person.title_as_printed) })).filter((person) => person.c_suite_title),
      confidence, review_required: true, manual_review_flags: flags, validation_flags: [],
      notes: 'Local bilingual OCR plus explicit printed-role parsing. Gender is not inferred from names or photographs.',
    },
  }
}

function pilotHash(deck) {
  let value = 2166136261
  for (const char of `${deck.team_name}|${deck.wave}`) value = Math.imul(value ^ char.charCodeAt(0), 16777619)
  return value >>> 0
}

async function main() {
  const args = argsFrom(process.argv.slice(2))
  const [coverageData, jsonl] = await Promise.all([fsp.readFile(args.coverage, 'utf8').then(JSON.parse), fsp.readFile(args.slides, 'utf8')])
  const coverage = coverageData.rows || []
  if (coverage.length !== 313 || coverage.some((row) => row.coverage_status !== 'ready')) throw new Error(`Expected 313 ready decks; found ${coverage.length}`)
  const pagesBySha = new Map()
  for (const line of jsonl.split(/\r?\n/)) {
    if (!line.trim()) continue
    const page = JSON.parse(line)
    if (!pagesBySha.has(page.source_pdf_sha256)) pagesBySha.set(page.source_pdf_sha256, [])
    pagesBySha.get(page.source_pdf_sha256).push(page)
  }
  const missing = coverage.filter((deck) => !pagesBySha.has(deck.source_pdf_sha256))
  if (missing.length) throw new Error(`${missing.length} target decks are missing OCR pages; finish slide OCR first`)
  const results = coverage.map((deck) => analyze(deck, pagesBySha.get(deck.source_pdf_sha256)))
  const pilot = results.filter((result) => result.deck.wave === 'A8').sort((a, b) => pilotHash(a.deck) - pilotHash(b.deck)).slice(0, 10)
  const pilotIds = new Set(pilot.map((result) => result.deck.deck_id))
  const codes = results.map((result) => ({
    deck_id: result.deck.deck_id, canonical_key: result.deck.canonical_key, team_name: result.deck.team_name,
    cohort: result.deck.cohort, wave: result.deck.wave, source_pdf_filename: result.deck.source_pdf_filename,
    team_page_present: Number(result.normalized.team_page_present), team_page_numbers: result.normalized.team_page_numbers.join(','),
    team_page_is_image_only: Number(result.normalized.team_page_is_image_only), n_founding_team: result.normalized.n_founding_team,
    n_advisors: result.normalized.n_advisors, n_unclear: 0, n_with_photo: '', n_with_title: result.normalized.n_with_title,
    n_with_prior_employer: result.normalized.n_with_prior_employer, founder_titles: result.normalized.founder_titles.join('; '),
    advisor_titles: result.normalized.advisor_titles.join('; '),
    c_suite_members: result.normalized.c_suite_members.map((person) => `${person.name_as_printed}: ${person.c_suite_title}`).join('; '),
    female_founders_text_evidence_only: result.normalized.perceived_female_founders.join('; '),
    female_founder_titles_text_evidence_only: result.normalized.perceived_female_founder_titles.join('; '),
    confidence: result.normalized.confidence, review_required: 1, pilot_10_a8: Number(pilotIds.has(result.deck.deck_id)),
    manual_review_flags: result.normalized.manual_review_flags.join('; '), notes: result.normalized.notes,
  }))
  const people = results.flatMap((result) => result.normalized.people.map((person, index) => ({
    deck_id: result.deck.deck_id, team_name: result.deck.team_name, cohort: result.deck.cohort, wave: result.deck.wave,
    source_pdf_filename: result.deck.source_pdf_filename, team_page_number: person.page_number, person_index: index + 1,
    person_name_as_printed: person.name_as_printed, person_category: person.category, title_as_printed: person.title_as_printed,
    title_normalized: person.title_as_printed.toLowerCase(), is_c_suite: Number(Boolean(chief(person.title_as_printed))),
    c_suite_title: chief(person.title_as_printed), gender_code: person.gender_code, gender_construct: person.gender_construct,
    gender_evidence: person.gender_evidence, with_photo: '', prior_affiliation: person.prior_affiliation,
    coder_type: 'machine_local', model_family: 'deterministic_heuristic', model_version: 'local_bilingual_ocr_title_heuristic_v1',
    confidence: person.confidence, notes: person.notes,
  })))
  const audit = results.map((result) => ({
    deck_id: result.deck.deck_id, canonical_key: result.deck.canonical_key, team_name: result.deck.team_name,
    cohort: result.deck.cohort, wave: result.deck.wave, source_pdf_filename: result.deck.source_pdf_filename,
    source_pdf_sha256: result.deck.source_pdf_sha256, page_count: result.deck.page_count, status: result.status, method: result.method,
    team_page_present: Number(result.normalized.team_page_present), team_page_numbers: result.normalized.team_page_numbers.join(','),
    candidate_pages: result.normalized.candidate_pages.map((page) => `${page.page_number}:${page.score}`).join('; '),
    n_founding_team: result.normalized.n_founding_team, n_advisors: result.normalized.n_advisors,
    c_suite_members: result.normalized.c_suite_members.map((person) => `${person.name_as_printed}: ${person.c_suite_title}`).join('; '),
    female_founders_text_evidence_only: result.normalized.perceived_female_founders.join('; '), confidence: result.normalized.confidence,
    review_required: 1, pilot_10_a8: Number(pilotIds.has(result.deck.deck_id)), manual_review_flags: result.normalized.manual_review_flags.join('; '),
  }))
  await Promise.all([fsp.mkdir(args.output, { recursive: true }), fsp.mkdir(args.private, { recursive: true })])
  await Promise.all([
    writeCsv(path.join(args.private, 'team_page_codes_machine.csv'), codes), writeCsv(path.join(args.private, 'team_people_machine.csv'), people),
    writeCsv(path.join(args.private, 'team_page_machine_audit.csv'), audit),
    writeCsv(path.join(args.private, 'manual_comparison_pilot_10_a8.csv'), codes.filter((row) => row.pilot_10_a8 === 1)),
    fsp.writeFile(path.join(args.private, 'machine_results.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8'),
  ])
  const summary = {
    generated_at: new Date().toISOString(), method: 'local_bilingual_ocr_title_heuristic_v1',
    privacy: 'No deck or derived deck content was sent to an external provider.', source_frame: coverageData.counts,
    generating_command: 'pnpm research:a5-a8:team-pages',
    attempted: results.length, successful: results.length, failed: 0,
    team_page_present: results.filter((result) => result.normalized.team_page_present).length,
    team_page_absent: results.filter((result) => !result.normalized.team_page_present).length,
    image_only: results.filter((result) => result.normalized.team_page_is_image_only).length, review_required: results.length,
    confidence_counts: Object.fromEntries([1, 2, 3].map((score) => [score, results.filter((result) => result.normalized.confidence === score).length])),
    founding_people_parsed: people.filter((person) => person.person_category === 'founding_team').length,
    advisors_parsed: people.filter((person) => person.person_category === 'advisor').length,
    c_suite_people_parsed: people.filter((person) => person.is_c_suite === 1).length,
    pilot_10_a8_decks: pilot.map((result) => result.deck.deck_id),
    gender_caveat: 'Female-coded output is populated only for explicit female honorifics in slide text. Names and photographs are not used to infer gender; human visual confirmation is required.',
  }
  await fsp.writeFile(path.join(args.output, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

await main()
