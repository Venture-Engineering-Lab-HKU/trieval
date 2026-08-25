#!/usr/bin/env node

import { spawn } from 'node:child_process'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const PRIVATE = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08')
const PROCESSED = path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08')
const INVALID_RESULTS = path.join(PRIVATE, 'machine_results.json')
const PAGES_DIR = path.join(PRIVATE, 'review-assets/pages')
const CACHE_DIR = path.join(PRIVATE, 'vision-layout-cache')
const VISION_SOURCE = path.join(import.meta.dirname, 'vision-layout.m')
const VISION_BINARY = path.join(os.tmpdir(), 'a5-a8-vision-layout')
const LEGACY_ROOT = path.join(ROOT, 'data/processed/a5-a8/working-analysis/vcdeck_analysis')

const TEAM_HEADING = /\b(?:our\s+team|meet\s+(?:our\s+)?team|meet\s+the\s+founders?|founding\s+team|founder\s+team|core\s+team|management\s+team|leadership\s+team|team\s+member|co-?founders?)\b|(?:ทีมงาน|ทีมของเรา|ผู้ก่อตั้ง|ผู้ร่วมก่อตั้ง|คณะผู้บริหาร)/iu
const ADVISOR_HEADING = /\b(?:advisors?|advisers?|mentors?|consultants?|advisory\s+board|board\s+members?)\b|(?:ที่ปรึกษา|เมนเทอร์|กรรมการที่ปรึกษา)/iu
const C_SUITE = /\b(?:CEO|CTO|COO|CFO|CMO|CPO|CIO|CSO|CRO|CHRO|CLO|CDO|chief\s+[\p{L}& /-]{2,40}?\s+officer)\b/iu
const ROLE = /\b(?:co-?founder|founder|CEO|CTO|COO|CFO|CMO|CPO|CIO|CSO|CRO|CHRO|CLO|CDO|chief\s+[\p{L}& /-]{2,40}?\s+officer|president|managing\s+director|executive\s+director|general\s+manager|product\s+manager|project\s+manager|project\s+planner|head\s+of\s+[\p{L}& /-]{2,40}|(?:business|product|marketing|technology|technical|operations?|finance|sales|software|data|design|creative|growth|digital)\s+(?:lead|director|manager|head|development|marketer)|business\s*\/\s*marketing|data\s+product\s+manager|product\s+design|software\s+(?:engineer|developer)|application\s+developer|front[- ]?end(?:\s+developer)?|back[- ]?end(?:\s*,?\s*UX[- /]?UI)?|hardware|A[lI]\s+scientist|A[lI]\s+research(?:\s+group)?|UX\s*[/ ]\s*U[lI](?:\s+(?:design|designer))?|full[- ]?stack(?:\s+developer)?|health\s+informatician|informatician|tech\s+coordinator|engineer|developer|designer|scientist|academic|environmentalist|A[lI]\s+expert|advisor|adviser|mentor|consultant|board\s+member)\b|(?:ผู้ร่วมก่อตั้ง|ผู้ก่อตั้ง|ประธานเจ้าหน้าที่[^\n,;|]{0,35}|กรรมการผู้จัดการ|ผู้จัดการทั่วไป|หัวหน้า[^\n,;|]{0,30}|วิศวกร|นักพัฒนา|นักออกแบบ|นักวิทยาศาสตร์|ที่ปรึกษา)/iu
const NON_NAME = /\b(?:university|engineering|psychology|science|analytics|company|limited|co\.?\s*ltd|experience|education|director\s+of|formerly|previously|years?|team|advisor|founder|manager|owner|senior|system|software|platform|footprint|development|health|product|service|roles?)\b/iu
const STOP_NAME = /^(?:the|a|an|data|software|application|product|business|marketing|technology|technical|operations?|finance|sales|design|creative|growth|digital|AI|Al|UX|UI|invest|company)$/iu
const NUMBER_WORDS = new Map(Object.entries({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 }))

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.on('error', reject)
    child.on('close', (code) => code === 0 ? resolve({ stdout, stderr }) : reject(new Error(`${command} exited ${code}: ${stderr.trim()}`)))
  })
}

async function filesUnder(directory) {
  const output = []
  for (const entry of await fsp.readdir(directory, { withFileTypes: true }).catch(() => [])) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) output.push(...await filesUnder(target))
    else output.push(target)
  }
  return output
}

async function parallel(items, concurrency, mapper) {
  const output = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      output[index] = await mapper(items[index], index)
    }
  }))
  return output
}

const key = (deck) => `${Number(deck.cohort)}|${Number(deck.team_id ?? deck.official_team_id)}|${deck.version ?? deck.wave}`
const norm = (value) => String(value || '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const centerX = (observation) => observation.box.x + observation.box.width / 2
const topY = (observation) => observation.box.y + observation.box.height
function pilotHash(deck) {
  let value = 2166136261
  for (const char of `${deck.team_name}|${deck.wave}`) value = Math.imul(value ^ char.charCodeAt(0), 16777619)
  return value >>> 0
}

function explicitCount(text) {
  const source = String(text || '').toLowerCase()
  const numeric = source.match(/\b(\d{1,2})[- ](?:member|person|people|headshot|profile|photo)/)?.[1]
    || source.match(/\b(?:team|group|staff)(?:\s+(?:of|has|with|consists?\s+of))?\s+(\d{1,2})\b/)?.[1]
  if (numeric) return Number(numeric)
  const word = source.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)[- ](?:member|person|people|headshot|profile|photo)/)?.[1]
  return word ? NUMBER_WORDS.get(word) : null
}

function cleanName(text) {
  return String(text || '').trim().replace(/^name\s*:\s*/iu, '')
    .replace(/,\s*(?:M\.?D\.?|Pharm\.?D\.?|MSc\.?|Computer|Bachelor\s+of.*)$/iu, '')
    .replace(/^[•·\-–—|:;,\s]+|[•·\-–—|:;,\s]+$/g, '')
}

function likelyName(text) {
  const value = cleanName(text)
  if (value.length < 2 || value.length > 70 || STOP_NAME.test(value) || TEAM_HEADING.test(value) || ADVISOR_HEADING.test(value) || ROLE.test(value) || NON_NAME.test(value)) return false
  if (/^(?:M\.?D\.?|Pharm\.?D\.?|MSc\.?|BSc\.?|Ph\.?D\.?)$/iu.test(value) || /\bBY\b/u.test(value)) return false
  if (/^\([^)]{1,20}\)$/.test(value) || /\d{2,}|@|https?:|www\.|\s+[x×]\s+/iu.test(value)) return false
  const words = value.split(/\s+/)
  if (words.length > 6) return false
  if (/[\u0E00-\u0E7F]/u.test(value)) return true
  if (words.length === 1) return /^[A-Z][\p{L}.'’-]{1,30}$/u.test(value)
  return words.every((word) => /^(?:[A-Z][\p{L}.'’-]*|[A-Z]{2,}|&)$/u.test(word))
}

function splitSameLine(text) {
  const source = String(text || '').trim()
  const match = source.match(ROLE)
  if (!match || match.index === undefined || match.index === 0) return null
  const name = source.slice(0, match.index).replace(/[|,:;()\-–—]+$/g, '').trim()
  const title = source.slice(match.index).trim()
  if (!likelyName(name)) return null
  const singleWord = !/\s/u.test(name)
  if (singleWord && !(name === name.toUpperCase() && C_SUITE.test(title))) return null
  return { name, title }
}

function nearestName(role, observations) {
  const same = splitSameLine(role.text)
  if (same) return same.name
  const roleX = centerX(role)
  const candidates = observations.filter((candidate) => {
    if (candidate === role || !likelyName(candidate.text)) return false
    const aboveGap = candidate.box.y - topY(role)
    const belowGap = role.box.y - topY(candidate)
    const dx = Math.abs(centerX(candidate) - roleX)
    return ((aboveGap >= -0.02 && aboveGap <= 0.18) || (belowGap >= -0.02 && belowGap <= 0.14)) && dx <= Math.max(0.18, (candidate.box.width + role.box.width) / 2)
  })
  candidates.sort((left, right) => {
    const gap = (candidate) => Math.min(Math.abs(candidate.box.y - topY(role)), Math.abs(role.box.y - topY(candidate)))
    const leftScore = gap(left) * 4 + Math.abs(centerX(left) - roleX)
    const rightScore = gap(right) * 4 + Math.abs(centerX(right) - roleX)
    return leftScore - rightScore
  })
  const chosen = candidates[0]
  if (!chosen) return ''
  const chosenText = cleanName(chosen.text)
  if (!/\s/u.test(chosenText)) {
    const prefix = observations.filter((candidate) => candidate !== chosen && likelyName(candidate.text) && !/\s/u.test(candidate.text.trim())).filter((candidate) => {
      const gap = candidate.box.y - topY(chosen)
      return gap >= -0.01 && gap <= 0.07 && Math.abs(centerX(candidate) - centerX(chosen)) <= 0.08
    }).sort((left, right) => Math.abs(left.box.y - topY(chosen)) - Math.abs(right.box.y - topY(chosen)))[0]
    if (prefix) return `${cleanName(prefix.text)} ${chosenText}`
  }
  return chosenText
}

function pageContext(layout, legacy) {
  const observations = layout.text || []
  const top = observations.filter((item) => item.box.y >= 0.68 || item.box.height >= 0.045).map((item) => item.text).join(' ')
  const full = observations.map((item) => item.text).join('\n')
  const legacyText = [legacy?.visible_text_excerpt, legacy?.page_text_summary, legacy?.evidence].filter(Boolean).join(' ')
  const headingZone = (item) => item.box.y >= 0.65 || item.box.height >= 0.04
  const standaloneAdvisor = observations.some((item) => headingZone(item) && /^(?:our\s+)?(?:advisors?|advisers?|mentors?|advisory\s+board)$/iu.test(item.text.trim()))
  const standaloneTeam = observations.some((item) => headingZone(item) && /^(?:our\s+team|team|meet\s+(?:our\s+)?team|meet\s+the\s+founders?|founding\s+team|founder\s+team|team\s+members?)$/iu.test(item.text.trim().replace(/^[^\p{L}]+/u, '')))
  const legacyAdvisor = /introduces?[^.]{0,80}\b(?:advisors?|mentors?)\b|advisory\s+(?:board|team)/iu.test(legacyText)
  const legacyTeam = /introduces?[^.]{0,100}\b(?:core\s+team|team\s+members?|co-?founders?|founders?)\b|team\s+consists\s+of|full-page\s+repeat\s+of\s+the\s+['“]?our\s+team/iu.test(legacyText)
  const advisor = standaloneAdvisor || legacyAdvisor
  const team = !advisor && (standaloneTeam || TEAM_HEADING.test(top) || legacyTeam)
  return { category: advisor ? 'advisor' : team ? 'founding_team' : 'unclear', full, legacyText }
}

function peopleOnPage(layout, legacy, pageNumber) {
  const context = pageContext(layout, legacy)
  const observations = layout.text || []
  const people = []
  for (const observation of observations) {
    if (!ROLE.test(observation.text)) continue
    if (/^the\s+founder\s+and\b/iu.test(observation.text.trim()) || observation.text.length > 72) continue
    const same = splitSameLine(observation.text)
    const name = same?.name || nearestName(observation, observations)
    if (!name) continue
    const title = (same?.title || observation.text.trim()).replace(/^position\s*:\s*/iu, '').replace(/^\(|\)$/g, '')
    if (context.category === 'unclear') continue
    const explicitAdvisorTitle = /\b(?:advisor|adviser|mentor|board\s+member)\b/iu.test(title)
    const category = context.category === 'advisor' || explicitAdvisorTitle ? 'advisor' : context.category
    people.push({ name_as_printed: name, title_as_printed: title, category, page_number: pageNumber, confidence: observation.confidence })
  }
  const peopleByKey = new Map()
  for (const person of people) {
    const personKey = `${norm(person.name_as_printed)}|${person.category}`
    if (!peopleByKey.has(personKey)) peopleByKey.set(personKey, person)
  }
  const deduped = [...peopleByKey.values()]
  const legacyCount = explicitCount(context.legacyText)
  return {
    category: context.category,
    text: context.full,
    people: deduped,
    face_count: (layout.faces || []).length,
    legacy_count: legacyCount,
    legacy_photo_count: Number(legacy?.photo_count || 0) || null,
    legacy_summary: legacy?.page_text_summary || '',
  }
}

function aggregateDeck(result) {
  const pageEvidence = result.pages.map((page) => peopleOnPage(page.layout, page.legacy, page.page_number))
  const people = [...new Map(pageEvidence.flatMap((page) => page.people).map((person) => [`${norm(person.name_as_printed)}|${person.category}`, person])).values()]
  const founders = people.filter((person) => person.category === 'founding_team')
  const advisors = people.filter((person) => person.category === 'advisor')
  const teamPages = pageEvidence.filter((page) => page.category === 'founding_team')
  const advisorPages = pageEvidence.filter((page) => page.category === 'advisor')
  const inferred = (pageSet, parsed) => {
    if (!pageSet.length) return { count: null, confidence: 'abstain', reasons: ['no_visual_page_classified'] }
    const explicit = pageSet.map((page) => page.legacy_count).filter(Number.isFinite)
    const faces = pageSet.map((page) => page.face_count).filter((value) => value > 0)
    const photos = pageSet.map((page) => page.legacy_photo_count).filter(Number.isFinite)
    const parsedCount = parsed.length
    const maxExplicit = explicit.length ? Math.max(...explicit) : 0
    const maxFaces = faces.length ? Math.max(...faces) : 0
    const maxPhotos = photos.length ? Math.max(...photos) : 0
    const candidates = [parsedCount, maxExplicit, maxFaces, maxPhotos].filter((value) => value > 0)
    if (!candidates.length) return { count: null, confidence: 'abstain', reasons: ['page_found_but_no_reliable_person_count'] }
    if (maxPhotos > parsedCount && maxFaces > parsedCount && Math.abs(maxPhotos - maxFaces) <= 1) {
      return { count: Math.max(maxPhotos, maxFaces), confidence: 'high', reasons: ['legacy_headshot_count_and_local_face_lower_bound_agree_within_one'] }
    }
    const frequencies = new Map()
    for (const value of candidates) frequencies.set(value, (frequencies.get(value) || 0) + 1)
    const consensus = [...frequencies.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
    if (consensus[1] >= 2) return { count: consensus[0], confidence: 'high', reasons: [`${consensus[1]}_independent_visual_signals_agree`] }
    if (parsedCount > 0) return { count: parsedCount, confidence: 'medium', reasons: ['names_bound_to_role_text'] }
    return { count: null, confidence: 'abstain', reasons: ['single_unconfirmed_visual_count'] }
  }
  const founderCount = inferred(teamPages, founders)
  const advisorCount = inferred(advisorPages, advisors)
  return {
    team_page_present: teamPages.length ? true : result.pages.length === Number(result.deck.page_count) ? false : null,
    team_page_numbers: result.pages.filter((page, index) => pageEvidence[index].category === 'founding_team').map((page) => page.page_number),
    advisor_page_numbers: result.pages.filter((page, index) => pageEvidence[index].category === 'advisor').map((page) => page.page_number),
    n_founding_team: founderCount.count,
    n_advisors: advisorCount.count,
    people,
    c_suite_members: founders.filter((person) => C_SUITE.test(person.title_as_printed)).map((person) => ({ name_as_printed: person.name_as_printed, title_as_printed: person.title_as_printed, c_suite_title: person.title_as_printed.match(C_SUITE)?.[0] || '' })),
    female_founders: null,
    female_titles: null,
    confidence: founderCount.confidence,
    evidence: { pages: pageEvidence, founder_count_reasons: founderCount.reasons, advisor_count_reasons: advisorCount.reasons },
    review_required: founderCount.confidence !== 'high' || advisors.some((person) => !person.name_as_printed) || true,
    notes: 'Local Apple Vision text boxes and face rectangles over rendered pages. Female presentation is not inferred by machine. Null means abstention, never zero.',
  }
}

function csvEscape(value) {
  const text = value == null ? '' : Array.isArray(value) ? value.join('; ') : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

async function writeCsv(file, rows) {
  const headers = Object.keys(rows[0] || {})
  await fsp.writeFile(file, `${[headers.join(','), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))].join('\n')}\n`, 'utf8')
}

async function main() {
  await Promise.all([fsp.mkdir(PAGES_DIR, { recursive: true }), fsp.mkdir(CACHE_DIR, { recursive: true })])
  await run('xcrun', ['clang', '-fobjc-arc', '-framework', 'Foundation', '-framework', 'AppKit', '-framework', 'Vision', VISION_SOURCE, '-o', VISION_BINARY])
  const machine = await fsp.readFile(INVALID_RESULTS, 'utf8').then(JSON.parse)
  const pilotIds = new Set(machine.filter((result) => result.deck.wave === 'A8').sort((left, right) => pilotHash(left.deck) - pilotHash(right.deck)).slice(0, 10).map((result) => result.deck.deck_id))
  const legacyFiles = (await filesUnder(LEGACY_ROOT)).filter((file) => /final-pitch-deck-report(?:-gemini-2\.5-flash)?\/deck-cache\/[^/]+\.json$/.test(file))
  const legacyByKey = new Map()
  for (const file of legacyFiles) {
    const value = await fsp.readFile(file, 'utf8').then(JSON.parse).catch(() => null)
    if (value?.status !== 'ok') continue
    const deckKey = key(value.deck)
    const pages = (value.analysis?.pages || []).filter((page) => page.likely_section === 'team')
    const prior = legacyByKey.get(deckKey) || new Map()
    for (const page of pages) {
      const existing = prior.get(Number(page.page_number))
      if (!existing || (page.confidence === 'high' && existing.confidence !== 'high')) prior.set(Number(page.page_number), page)
    }
    legacyByKey.set(deckKey, prior)
  }
  const jobs = machine.map((result) => {
    const legacyPages = legacyByKey.get(key(result.deck)) || new Map()
    const fallback = (result.normalized.candidate_pages || []).slice(0, 5).map((page) => Number(page.page_number))
    const pageNumbers = pilotIds.has(result.deck.deck_id)
      ? Array.from({ length: result.deck.page_count }, (_, index) => index + 1)
      : [...new Set([...legacyPages.keys(), ...fallback])].filter((page) => page >= 1 && page <= result.deck.page_count).slice(0, 7)
    return { result, legacyPages, pageNumbers }
  })
  const { PDFParse } = await import(pathToFileURL(path.join(ROOT, 'apps/web/node_modules/pdf-parse/dist/pdf-parse/esm/index.js')).href)
  let completed = 0
  const visionDecks = await parallel(jobs, 4, async ({ result, legacyPages, pageNumbers }) => {
    const pdfPath = path.join(PRIVATE, 'review-assets/pdfs', `${result.deck.deck_id}.pdf`)
    const parser = new PDFParse({ data: await fsp.readFile(pdfPath) })
    const pages = []
    try {
      for (const pageNumber of pageNumbers) {
        const pngPath = path.join(PAGES_DIR, `${result.deck.deck_id}-p${String(pageNumber).padStart(3, '0')}.png`)
        const cachePath = path.join(CACHE_DIR, `${result.deck.deck_id}-p${String(pageNumber).padStart(3, '0')}.json`)
        let layout = await fsp.readFile(cachePath, 'utf8').then(JSON.parse).catch(() => null)
        if (!layout) {
          const screenshot = await parser.getScreenshot({ partial: [pageNumber], desiredWidth: 1800, imageBuffer: true, imageDataUrl: false })
          const rendered = screenshot.pages[0]
          if (!rendered?.data?.length) throw new Error(`No rendered page ${pageNumber} for ${result.deck.deck_id}`)
          await fsp.writeFile(pngPath, rendered.data)
          const vision = await run(VISION_BINARY, [pngPath])
          layout = JSON.parse(vision.stdout)
          await fsp.writeFile(cachePath, `${JSON.stringify(layout, null, 2)}\n`, 'utf8')
        }
        pages.push({ page_number: pageNumber, image_path: path.relative(PRIVATE, pngPath), legacy: legacyPages.get(pageNumber) || null, layout })
      }
    } finally {
      await parser.destroy().catch(() => undefined)
    }
    completed += 1
    if (completed % 10 === 0) process.stdout.write(`Vision decks ${completed}/${jobs.length}\n`)
    return { deck: result.deck, pages }
  })
  const results = visionDecks.map((result) => ({ deck: result.deck, normalized: aggregateDeck(result), candidate_pages: result.pages.map((page) => ({ page_number: page.page_number, image_path: page.image_path })) }))
  const codes = results.map((result) => ({
    deck_id: result.deck.deck_id, team_name: result.deck.team_name, cohort: result.deck.cohort, wave: result.deck.wave,
    team_page_present: result.normalized.team_page_present == null ? '' : Number(result.normalized.team_page_present),
    team_page_numbers: result.normalized.team_page_numbers.join(','), advisor_page_numbers: result.normalized.advisor_page_numbers.join(','),
    n_founding_team: result.normalized.n_founding_team ?? '', n_advisors: result.normalized.n_advisors ?? '',
    founder_people_and_titles: result.normalized.people.filter((person) => person.category === 'founding_team').map((person) => `${person.name_as_printed} | ${person.title_as_printed}`).join('; '),
    advisor_people_and_titles: result.normalized.people.filter((person) => person.category === 'advisor').map((person) => `${person.name_as_printed} | ${person.title_as_printed}`).join('; '),
    c_suite_people_and_titles: result.normalized.c_suite_members.map((person) => `${person.name_as_printed} | ${person.c_suite_title}`).join('; '),
    females_and_titles: '', female_status: 'manual_visual_review_required', confidence: result.normalized.confidence,
    publication_status: 'candidate_not_validated', review_required: 1, notes: result.normalized.notes,
  }))
  const people = results.flatMap((result) => result.normalized.people.map((person) => ({ deck_id: result.deck.deck_id, team_name: result.deck.team_name, cohort: result.deck.cohort, wave: result.deck.wave, ...person })))
  await Promise.all([
    fsp.writeFile(path.join(PRIVATE, 'vision_results.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8'),
    writeCsv(path.join(PRIVATE, 'team_page_codes_vision_candidate.csv'), codes),
    writeCsv(path.join(PRIVATE, 'team_people_vision_candidate.csv'), people),
  ])
  const summary = {
    generated_at: new Date().toISOString(), method: 'local_rendered_page_apple_vision_layout_v1', validity_status: 'candidate_not_validated',
    privacy: 'All rendering, OCR, face rectangle detection, and parsing ran locally. No deck content was uploaded.',
    decks: results.length, pages_rendered_and_inspected: results.reduce((sum, result) => sum + result.candidate_pages.length, 0),
    legacy_visual_page_hints_available: jobs.filter((job) => job.legacyPages.size).length,
    high_confidence_founding_counts: results.filter((result) => result.normalized.confidence === 'high').length,
    medium_confidence_founding_counts: results.filter((result) => result.normalized.confidence === 'medium').length,
    abstained_founding_counts: results.filter((result) => result.normalized.n_founding_team == null).length,
    zero_counts_emitted: results.filter((result) => result.normalized.n_founding_team === 0).length,
    female_fields_machine_coded: 0,
    publication_gate: 'pending direct manual semantic review; do not aggregate candidate counts',
  }
  await fsp.writeFile(path.join(PROCESSED, 'vision_candidate_summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

await main()
