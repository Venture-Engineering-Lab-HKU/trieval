#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createClient } from '@supabase/supabase-js'
import {
  COHORT_A5_A8_EVALUATION_METRICS,
  COHORT_A5_A8_PROFILE_NAME,
  COHORT_A5_A8_PROFILE_PAYLOAD,
  COHORT_A5_A8_SYSTEM_JUDGE_IDS,
} from '../../../../../apps/web/src/lib/profiles/cohort-a5-a8-profile.ts'

let createPromptVersion
let createRubricVersion
let updatePromptVersion
let updateRubricVersion
let runEvaluationJob
let startEvaluationJob

async function loadApplicationRuntime() {
  const [profileConfig, jobRunner] = await Promise.all([
    import('../../../../../apps/web/src/lib/profiles/user-evaluation-config.ts'),
    import('../../../../../apps/web/src/lib/evaluation-agent/job-runner.ts'),
  ])
  ;({ createPromptVersion, createRubricVersion, updatePromptVersion, updateRubricVersion } = profileConfig)
  ;({ runEvaluationJob, startEvaluationJob } = jobRunner)
}

const ROOT = process.cwd()
const MONOREPO_ROOT = path.resolve(import.meta.dirname, '../../../../..')
const DEFAULT_WORKSPACE = process.env.TRIEVAL_A5_A8_WORKSPACE
  ? path.resolve(process.env.TRIEVAL_A5_A8_WORKSPACE)
  : path.join(MONOREPO_ROOT, 'data', 'raw', 'a5-a8')
const DEFAULT_A5_DIR = path.join(DEFAULT_WORKSPACE, 'A5')
const DEFAULT_A8_DIR = path.join(DEFAULT_WORKSPACE, 'A8')
const DEFAULT_OUT_DIR = path.join(MONOREPO_ROOT, 'data', 'interim', 'a5-a8', 'cohort-evaluation')
const PAID_RUN_CONFIRMATION = 'COHORT-A5-A8'
const PDF_SIZE_LIMIT = 50 * 1024 * 1024

function printHelp() {
  console.log(`Usage:
  pnpm cohort:a5-a8
  pnpm cohort:a5-a8 -- --apply
  pnpm cohort:a5-a8 -- --apply --evaluate --confirm-paid-run ${PAID_RUN_CONFIRMATION} --team-name "Davoy Tech" --pilot-only

Default behavior is a local dry-run. It writes a validated batch plan but does not
create profiles, upload PDFs, or start paid model evaluations.

Options:
  --a5-dir <path>             A5 PDF directory
  --a8-dir <path>             A8 PDF directory
  --out-dir <path>            Plan and resumable state directory
  --owner-user-id <uuid>       Explicit application owner (default: unique active super-admin)
  --team-name <name>          Restrict the run to one exact matched team
  --limit-teams <count>       Restrict the run to the first N matched teams
  --pilot-only                Refuse to process anything other than one A5/A8 pair
  --team-concurrency <count>  Number of teams processed concurrently (default: 1)
  --depth <fast|detailed>      Website evaluation depth (default: detailed)
  --apply                     Create/update the profile and import PDFs
  --evaluate                  Run official evaluation jobs; requires --apply
  --confirm-paid-run <text>   Required paid-run safety confirmation
  --help                      Show this help

Required environment for --apply:
  NEXT_PUBLIC_SUPABASE_URL
  SUPABASE_SERVICE_ROLE_KEY

Required environment for --evaluate:
  OPENAI_API_KEY`)
}

function parsePositiveInteger(value, label) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer`)
  }
  return parsed
}

function parseArgs(argv) {
  const options = {
    a5Dir: DEFAULT_A5_DIR,
    a8Dir: DEFAULT_A8_DIR,
    outDir: DEFAULT_OUT_DIR,
    ownerUserId: process.env.VCDECK_BATCH_OWNER_USER_ID || null,
    teamName: null,
    limitTeams: null,
    pilotOnly: false,
    teamConcurrency: 1,
    depth: 'detailed',
    apply: false,
    evaluate: false,
    paidConfirmation: '',
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = () => {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value`)
      index += 1
      return value
    }

    if (arg === '--') continue
    if (arg === '--a5-dir') options.a5Dir = path.resolve(next())
    else if (arg === '--a8-dir') options.a8Dir = path.resolve(next())
    else if (arg === '--out-dir') options.outDir = path.resolve(next())
    else if (arg === '--owner-user-id') options.ownerUserId = next()
    else if (arg === '--team-name') options.teamName = next()
    else if (arg === '--limit-teams') options.limitTeams = parsePositiveInteger(next(), '--limit-teams')
    else if (arg === '--pilot-only') options.pilotOnly = true
    else if (arg === '--team-concurrency') options.teamConcurrency = parsePositiveInteger(next(), '--team-concurrency')
    else if (arg === '--depth') options.depth = next()
    else if (arg === '--confirm-paid-run') options.paidConfirmation = next()
    else if (arg === '--apply') options.apply = true
    else if (arg === '--evaluate') options.evaluate = true
    else if (arg === '--help' || arg === '-h') options.help = true
    else throw new Error(`Unknown option: ${arg}`)
  }

  if (!['fast', 'detailed'].includes(options.depth)) {
    throw new Error('--depth must be fast or detailed')
  }
  if (options.evaluate && !options.apply) {
    throw new Error('--evaluate requires --apply')
  }
  if (options.evaluate && options.paidConfirmation !== PAID_RUN_CONFIRMATION) {
    throw new Error(`Paid evaluations require --confirm-paid-run ${PAID_RUN_CONFIRMATION}`)
  }

  return options
}

function selectTeamPairs(pairs, options) {
  let selected = pairs
  if (options.teamName) {
    selected = pairs.filter(
      (pair) => pair.team_name.toLowerCase() === options.teamName.trim().toLowerCase()
    )
    if (selected.length !== 1) {
      throw new Error(`--team-name must match exactly one team; matched ${selected.length}`)
    }
  }
  if (options.limitTeams) selected = selected.slice(0, options.limitTeams)
  if (options.pilotOnly && selected.length !== 1) {
    throw new Error(`--pilot-only requires exactly one matched team; selected ${selected.length}`)
  }
  return selected
}

function parseEnvFile(contents) {
  const values = {}
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf('=')
    if (separator <= 0) continue
    const key = line.slice(0, separator).trim()
    let value = line.slice(separator + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

async function loadLocalEnvironment() {
  for (const fileName of ['.env.local', '.env']) {
    try {
      const values = parseEnvFile(await fs.readFile(path.join(ROOT, fileName), 'utf8'))
      for (const [key, value] of Object.entries(values)) {
        if (!process.env[key]) process.env[key] = value
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
}

function normalizeTeamName(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function teamNameFromA5File(fileName) {
  const match = fileName.match(/^Team\s+(.+?)-cohort\s*1-\s*A5\.pdf$/i)
  if (!match?.[1]) {
    throw new Error(`A5 filename does not match the expected team pattern: ${fileName}`)
  }
  return match[1].trim()
}

async function listPdfFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.pdf'))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right))
}

async function buildTeamPairs(a5Directory, a8Directory) {
  const [a5Files, a8Files] = await Promise.all([
    listPdfFiles(a5Directory),
    listPdfFiles(a8Directory),
  ])
  const usedA8Files = new Set()
  const seenTeamKeys = new Set()
  const pairs = []

  for (const a5File of a5Files) {
    const teamName = teamNameFromA5File(a5File)
    const teamKey = normalizeTeamName(teamName)
    if (seenTeamKeys.has(teamKey)) throw new Error(`Duplicate normalized A5 team name: ${teamName}`)
    seenTeamKeys.add(teamKey)

    const matches = a8Files.filter((fileName) => normalizeTeamName(fileName).includes(teamKey))
    if (matches.length !== 1) {
      throw new Error(
        `${teamName} must match exactly one A8 PDF, but matched ${matches.length}: ${matches.join(', ') || 'none'}`
      )
    }
    if (usedA8Files.has(matches[0])) throw new Error(`A8 PDF matched more than once: ${matches[0]}`)
    usedA8Files.add(matches[0])

    const [a5Stat, a8Stat] = await Promise.all([
      fs.stat(path.join(a5Directory, a5File)),
      fs.stat(path.join(a8Directory, matches[0])),
    ])
    for (const [version, stat, fileName] of [
      ['A5', a5Stat, a5File],
      ['A8', a8Stat, matches[0]],
    ]) {
      if (stat.size <= 0) throw new Error(`${version} PDF is empty: ${fileName}`)
      if (stat.size >= PDF_SIZE_LIMIT) {
        throw new Error(`${version} PDF exceeds the 50 MB model limit: ${fileName}`)
      }
    }

    pairs.push({
      team_key: teamKey,
      team_name: teamName,
      a5: {
        file_name: a5File,
        path: path.join(a5Directory, a5File),
        size_bytes: a5Stat.size,
      },
      a8: {
        file_name: matches[0],
        path: path.join(a8Directory, matches[0]),
        size_bytes: a8Stat.size,
      },
    })
  }

  const unusedA8Files = a8Files.filter((fileName) => !usedA8Files.has(fileName))
  if (unusedA8Files.length > 0) {
    throw new Error(`Unmatched A8 PDFs: ${unusedA8Files.join(', ')}`)
  }

  return pairs.sort((left, right) => left.team_name.localeCompare(right.team_name))
}

async function writeJsonAtomic(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${process.pid}.tmp`
  await fs.writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await fs.rename(temporaryPath, filePath)
}

async function readJsonIfPresent(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback
    throw error
  }
}

function createPlan(pairs, options) {
  const selectedPairs = selectTeamPairs(pairs, options)
  const pdfCount = selectedPairs.length * 2
  const judgeCount = 3
  const rubricCount = COHORT_A5_A8_EVALUATION_METRICS.length
  const estimatedApiCalls = options.depth === 'detailed'
    ? pdfCount * judgeCount * rubricCount
    : pdfCount * judgeCount

  return {
    generated_at: new Date().toISOString(),
    mode: options.apply ? options.evaluate ? 'apply-and-evaluate' : 'apply-without-evaluation' : 'dry-run',
    profile: {
      name: COHORT_A5_A8_PROFILE_NAME,
      model: 'gpt-5.6-terra',
      reasoning_effort: 'medium',
      evaluation_depth: options.depth,
      judge_selection: 'random',
      judge_pool: COHORT_A5_A8_SYSTEM_JUDGE_IDS,
      judges_per_version: judgeCount,
      avoid_previous_judges_for_a8: true,
      rubrics: COHORT_A5_A8_EVALUATION_METRICS.map((metric) => ({
        id: metric.id,
        name: metric.name,
        weight: metric.weight,
        subcriteria: metric.subcriteria?.map((subcriterion) => ({
          id: subcriterion.id,
          name: subcriterion.name,
          weight: subcriterion.weight,
        })) || [],
      })),
    },
    workload: {
      teams: selectedPairs.length,
      pdfs: pdfCount,
      reviewer_evaluations: pdfCount * judgeCount,
      estimated_openai_api_calls: estimatedApiCalls,
      retry_calls_excluded: true,
    },
    checks: {
      a5_count: pairs.length,
      a8_count: pairs.length,
      one_to_one_pairs: pairs.length,
      all_under_50_mb: true,
    },
    teams: selectedPairs,
  }
}

function requiredRuntimeValue(name) {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required for --apply`)
  return value
}

async function ensureEvaluationProfile(runtime) {
  const { data: existingRows, error: existingError } = await runtime.supabase
    .from('evaluation_profiles')
    .select('*')
    .eq('owner_user_id', runtime.ownerUserId)
    .eq('name', COHORT_A5_A8_PROFILE_NAME)
    .neq('status', 'archived')
    .limit(2)
  if (existingError) throw new Error(existingError.message)
  if ((existingRows || []).length > 1) {
    throw new Error(`More than one active profile is named ${COHORT_A5_A8_PROFILE_NAME}`)
  }

  const existing = existingRows?.[0] || null
  const payload = structuredClone(COHORT_A5_A8_PROFILE_PAYLOAD)
  let rubricVersionId = existing?.rubric_version_id || null
  let promptVersionId = existing?.prompt_version_id || null

  if (rubricVersionId) {
    await updateRubricVersion({
      db: runtime.supabase,
      ownerUserId: runtime.ownerUserId,
      id: rubricVersionId,
      name: payload.rubric.name,
      description: payload.rubric.description,
      metrics: payload.rubric.metrics,
      rejectionReasons: payload.rubric.rejection_reasons,
    })
  } else {
    const rubric = await createRubricVersion({
      db: runtime.supabase,
      ownerUserId: runtime.ownerUserId,
      name: payload.rubric.name,
      description: payload.rubric.description,
      metrics: payload.rubric.metrics,
      rejectionReasons: payload.rubric.rejection_reasons,
    })
    rubricVersionId = rubric.rubric_version_id
  }

  if (promptVersionId) {
    await updatePromptVersion({
      db: runtime.supabase,
      ownerUserId: runtime.ownerUserId,
      id: promptVersionId,
      name: payload.prompt.name,
      description: payload.prompt.description,
      promptTemplate: payload.prompt.prompt_template,
      visualPromptTemplate: payload.prompt.visual_prompt_template,
      guidancePrompt: payload.prompt.guidance_prompt,
    })
  } else {
    const prompt = await createPromptVersion({
      db: runtime.supabase,
      ownerUserId: runtime.ownerUserId,
      name: payload.prompt.name,
      description: payload.prompt.description,
      promptTemplate: payload.prompt.prompt_template,
      visualPromptTemplate: payload.prompt.visual_prompt_template,
      guidancePrompt: payload.prompt.guidance_prompt,
    })
    promptVersionId = prompt.prompt_version_id
  }

  const row = {
    owner_user_id: runtime.ownerUserId,
    name: payload.name,
    description: payload.description,
    purpose: payload.purpose,
    rubric_version_id: rubricVersionId,
    prompt_version_id: promptVersionId,
    judge_selection: 'random',
    default_system_judge_ids: payload.default_system_judge_ids,
    default_custom_judge_ids: [],
    status: 'active',
    is_default: false,
    source_profile_id: null,
  }
  const query = existing
    ? runtime.supabase
        .from('evaluation_profiles')
        .update(row)
        .eq('profile_id', existing.profile_id)
        .eq('owner_user_id', runtime.ownerUserId)
    : runtime.supabase.from('evaluation_profiles').insert(row)
  const { data: profile, error } = await query.select('*').single()
  if (error) throw new Error(error.message)
  if (!profile?.profile_id) throw new Error('Profile save returned no profile id')
  console.log(`${existing ? 'Updated' : 'Created'} evaluation profile: ${profile.profile_id}`)
  return profile
}

async function resolveOwnerUserId(runtime, explicitOwnerUserId) {
  const { data, error } = await runtime.supabase
    .from('profiles')
    .select('user_id, role, active_role, is_active')
  if (error) throw new Error(error.message)

  if (explicitOwnerUserId) {
    const exact = (data || []).filter(
      (profile) => profile.user_id === explicitOwnerUserId && profile.is_active !== false
    )
    if (exact.length !== 1) throw new Error('--owner-user-id did not match one active profile')
    return explicitOwnerUserId
  }

  const superAdmins = (data || []).filter(
    (profile) =>
      profile.is_active !== false &&
      (profile.role === 'super_admin' || profile.active_role === 'super_admin')
  )
  if (superAdmins.length !== 1) {
    throw new Error(
      `Expected one active super-admin profile but found ${superAdmins.length}; use --owner-user-id`
    )
  }
  return superAdmins[0].user_id
}

async function validateJudgePool(runtime) {
  const { data, error } = await runtime.supabase
    .from('judges')
    .select('judge_id, status, is_default_pool')
    .in('judge_id', COHORT_A5_A8_SYSTEM_JUDGE_IDS)
  if (error) throw new Error(error.message)
  const availableIds = new Set(
    (data || [])
      .filter((judge) => judge.status !== 'archived' && judge.is_default_pool)
      .map((judge) => judge.judge_id)
  )
  const missing = COHORT_A5_A8_SYSTEM_JUDGE_IDS.filter((judgeId) => !availableIds.has(judgeId))
  if (missing.length > 0) {
    throw new Error(`Profile judge pool is missing active judges: ${missing.join(', ')}`)
  }
}

function storageSlug(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'team'
}

async function uploadPdf(runtime, pair, version) {
  const source = version === 'A5' ? pair.a5 : pair.a8
  const bytes = await fs.readFile(source.path)
  const digest = crypto.createHash('sha256').update(bytes).digest('hex')
  const storagePath = [
    'batch-imports',
    'cohort-1-a5-a8',
    storageSlug(pair.team_name),
    `${version.toLowerCase()}-${digest.slice(0, 16)}.pdf`,
  ].join('/')

  const { error } = await runtime.supabase.storage
    .from('pitch-decks')
    .upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: true,
    })
  if (error) throw new Error(`Upload failed for ${pair.team_name} ${version}: ${error.message}`)

  const { data } = runtime.supabase.storage.from('pitch-decks').getPublicUrl(storagePath)
  if (!data?.publicUrl) throw new Error(`No public URL returned for ${pair.team_name} ${version}`)
  return {
    storage_path: storagePath,
    sha256: digest,
    public_url: data.publicUrl,
  }
}

async function ensureImportedVersions(runtime, pair) {
  const { data: teamRows, error: teamReadError } = await runtime.supabase
    .from('teams')
    .select('team_id, team_name')
    .eq('owner_user_id', runtime.ownerUserId)
    .eq('team_name', pair.team_name)
    .limit(2)
  if (teamReadError) throw new Error(teamReadError.message)
  if ((teamRows || []).length > 1) {
    throw new Error(`More than one ${pair.team_name} team exists for the selected owner`)
  }

  let teamId = teamRows?.[0]?.team_id || null
  if (!teamId) {
    const { data: createdTeam, error: teamCreateError } = await runtime.supabase
      .from('teams')
      .insert({
        team_name: pair.team_name,
        owner_user_id: runtime.ownerUserId,
      })
      .select('team_id')
      .single()
    if (teamCreateError || !createdTeam?.team_id) {
      throw new Error(teamCreateError?.message || `Failed to create team ${pair.team_name}`)
    }
    teamId = createdTeam.team_id
  }

  const { data: existingVersions, error: versionsError } = await runtime.supabase
    .from('decks')
    .select('deck_id, branch_name, branch_order, status, branch_notes, file_url')
    .eq('team_id', teamId)
    .eq('submitted_by_user_id', runtime.ownerUserId)
    .order('branch_order', { ascending: true })
  if (versionsError) throw new Error(versionsError.message)

  const a5Matches = (existingVersions || []).filter(
    (version) => String(version.branch_name || '').trim().toLowerCase() === 'a5'
  )
  const a8Matches = (existingVersions || []).filter(
    (version) => String(version.branch_name || '').trim().toLowerCase() === 'a8'
  )
  if (a5Matches.length > 1 || a8Matches.length > 1) {
    throw new Error(`Duplicate A5 or A8 versions already exist for ${pair.team_name}`)
  }

  let a5Version = a5Matches[0] || null
  let a8Version = a8Matches[0] || null
  let a5Upload = null
  let a8Upload = null

  if (!a5Version) {
    a5Upload = await uploadPdf(runtime, pair, 'A5')
    const branchOrder = Math.max(
      0,
      ...(existingVersions || []).map((version) => Number(version.branch_order) || 0)
    ) + 1
    const { data: createdA5, error: a5Error } = await runtime.supabase
      .from('decks')
      .insert({
        team_id: teamId,
        version: branchOrder === 1 ? 'before' : 'after',
        file_url: a5Upload.public_url,
        status: 'uploaded',
        submitted_by_user_id: runtime.ownerUserId,
        requested_evaluation_mode: 'ai',
        request_notes: 'Cohort 1 A5/A8 CLI pilot - A5',
        requested_at: new Date().toISOString(),
        branch_name: 'A5',
        branch_notes: 'Cohort 1 A5/A8 CLI pilot - A5',
        branch_order: branchOrder,
        content_type: 'pdf',
        source_type: 'upload',
        cohort_id: null,
      })
      .select('deck_id, branch_name, branch_order, status, file_url')
      .single()
    if (a5Error || !createdA5?.deck_id) {
      throw new Error(a5Error?.message || `Failed to import ${pair.team_name} A5`)
    }
    a5Version = createdA5
    console.log(`Imported ${pair.team_name} A5`)
  }

  if (!a8Version) {
    a8Upload = await uploadPdf(runtime, pair, 'A8')
    const versionRows = [...(existingVersions || []), a5Version].filter(Boolean)
    const branchOrder = Math.max(
      0,
      ...versionRows.map((version) => Number(version.branch_order) || 0)
    ) + 1
    const { data: createdA8, error: a8Error } = await runtime.supabase
      .from('decks')
      .insert({
        team_id: teamId,
        version: 'after',
        file_url: a8Upload.public_url,
        status: 'uploaded',
        submitted_by_user_id: runtime.ownerUserId,
        requested_evaluation_mode: 'ai',
        request_notes: 'Cohort 1 A5/A8 CLI pilot - A8',
        requested_at: new Date().toISOString(),
        branch_name: 'A8',
        branch_notes: 'Cohort 1 A5/A8 CLI pilot - A8',
        branch_order: branchOrder,
        branch_created_from_deck_id: a5Version.deck_id,
        content_type: 'pdf',
        source_type: 'upload',
        cohort_id: null,
      })
      .select('deck_id, branch_name, branch_order, status, file_url')
      .single()
    if (a8Error || !createdA8?.deck_id) {
      throw new Error(a8Error?.message || `Failed to import ${pair.team_name} A8`)
    }
    a8Version = createdA8
    console.log(`Imported ${pair.team_name} A8`)
  }

  if (!a5Version?.deck_id || !a8Version?.deck_id || !teamId) {
    throw new Error(`Could not resolve imported A5/A8 version ids for ${pair.team_name}`)
  }

  return {
    submission_id: teamId,
    a5: {
      version_id: a5Version.deck_id,
      status: a5Version.status,
      upload: a5Upload,
    },
    a8: {
      version_id: a8Version.deck_id,
      status: a8Version.status,
      upload: a8Upload,
    },
  }
}

async function getEvaluationJob(runtime, jobId) {
  const { data, error } = await runtime.supabase
    .from('evaluation_jobs')
    .select('job_id, status, current_step, error_message, selected_judge_ids')
    .eq('job_id', jobId)
    .single()
  if (error || !data) throw new Error(error?.message || `Evaluation job not found: ${jobId}`)
  return data
}

async function fetchVersionReport(runtime, versionId, jobId) {
  const { data: report, error: reportError } = await runtime.supabase
    .from('evaluation_reports')
    .select(`
      report_id,
      job_id,
      deck_id,
      team_id,
      average_score,
      pass_count,
      reviewer_count,
      pass_rate,
      decision,
      criteria_averages,
      strengths,
      concerns,
      recommendations,
      created_at
    `)
    .eq('deck_id', versionId)
    .eq('job_id', jobId)
    .single()
  if (reportError || !report) {
    throw new Error(reportError?.message || `No report found for version ${versionId}`)
  }

  const { data: reviewers, error: reviewersError } = await runtime.supabase
    .from('reviewer_evaluations')
    .select(`
      reviewer_evaluation_id,
      report_id,
      job_id,
      judge_id,
      custom_judge_id,
      judge_snapshot,
      overall_score,
      pass_fail,
      recommend_vote,
      criterion_scores,
      criterion_reasoning,
      comments,
      pros,
      cons,
      recommendations,
      rejection_reasons,
      reviewer_rubric_evaluations (
        reviewer_rubric_evaluation_id,
        rubric_id,
        rubric_name,
        run_mode,
        overall_score,
        recommendation,
        strengths,
        concerns,
        recommendations,
        judge_specific_take,
        visual_grounding,
        criterion_scores,
        criterion_reasoning,
        slide_references,
        repaired_json,
        error
      ),
      judges (
        judge_id,
        name,
        role_label
      ),
      created_at
    `)
    .eq('report_id', report.report_id)
    .order('created_at', { ascending: true })
  if (reviewersError) throw new Error(reviewersError.message)

  return {
    ...report,
    reviewer_evaluations: reviewers || [],
  }
}

function reportSummary(reportPayload) {
  const report = reportPayload?.data || reportPayload
  if (!report) return null
  return {
    report_id: report.report_id,
    job_id: report.job_id,
    average_score: report.average_score,
    pass_count: report.pass_count,
    reviewer_count: report.reviewer_count,
    pass_rate: report.pass_rate,
    decision: report.decision,
    criteria_averages: report.criteria_averages,
    strengths: report.strengths || [],
    concerns: report.concerns || [],
    recommendations: report.recommendations || [],
    created_at: report.created_at,
    judges: (report.reviewer_evaluations || []).map((reviewer) => {
      const judge = Array.isArray(reviewer.judges) ? reviewer.judges[0] : reviewer.judges
      return {
        reviewer_evaluation_id: reviewer.reviewer_evaluation_id,
        judge_id: reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : null),
        judge_name: judge?.name || reviewer.judge_snapshot?.name || 'Reviewer',
        judge_role: judge?.role_label || reviewer.judge_snapshot?.role_label || null,
        overall_score: reviewer.overall_score,
        pass_fail: reviewer.pass_fail,
        recommend_vote: reviewer.recommend_vote,
        criterion_scores: reviewer.criterion_scores || {},
        criterion_reasoning: reviewer.criterion_reasoning || {},
        comments: reviewer.comments || null,
        pros: reviewer.pros || [],
        cons: reviewer.cons || [],
        recommendations: reviewer.recommendations || [],
        rejection_reasons: reviewer.rejection_reasons || [],
        rubric_evaluations: (reviewer.reviewer_rubric_evaluations || []).map((rubric) => ({
          rubric_id: rubric.rubric_id,
          rubric_name: rubric.rubric_name,
          run_mode: rubric.run_mode,
          overall_score: rubric.overall_score,
          recommendation: rubric.recommendation,
          strengths: rubric.strengths || [],
          concerns: rubric.concerns || [],
          recommendations: rubric.recommendations || [],
          judge_specific_take: rubric.judge_specific_take || null,
          visual_grounding: rubric.visual_grounding || null,
          criterion_scores: rubric.criterion_scores || {},
          criterion_reasoning: rubric.criterion_reasoning || {},
          slide_references: rubric.slide_references || [],
          repaired_json: Boolean(rubric.repaired_json),
          error: rubric.error || null,
        })),
      }
    }),
  }
}

async function ensureVersionEvaluation(runtime, input) {
  let jobId = input.stateVersion.job_id || null
  let job = jobId ? await getEvaluationJob(runtime, jobId) : null

  if (job?.status === 'completed') {
    input.stateVersion.status = job.status
    input.stateVersion.error_message = null
    input.stateVersion.selected_judge_ids = job.selected_judge_ids || []
    input.stateVersion.report = reportSummary(
      await fetchVersionReport(runtime, input.versionId, jobId)
    )
    await input.saveState()
    return input.stateVersion
  }

  if (job?.status === 'failed' || job?.status === 'partial') {
    throw new Error(
      `Existing ${input.versionName} job did not complete for ${input.teamName}: ${job.error_message || jobId}`
    )
  }

  if (!jobId) {
    jobId = await startEvaluationJob({
      db: runtime.supabase,
      payload: {
        deckId: input.versionId,
        teamId: input.teamId,
        cohortId: null,
        createdByUserId: runtime.ownerUserId,
        mode: 'standard',
        evaluationDepth: input.options.depth,
        reviewerSelection: 'random',
        requestedJudgeIds: [],
        avoidPreviousJudges: input.avoidPreviousJudges,
        evaluationProfileId: input.profileId,
        userNotes: `Evaluate ${input.versionName} independently using the Cohort 1 A5/A8 profile.`,
      },
    })
    if (!jobId) {
      throw new Error(`Evaluation start returned no job id for ${input.teamName} ${input.versionName}`)
    }
    job = await getEvaluationJob(runtime, jobId)
    input.stateVersion.job_id = jobId
    input.stateVersion.status = job.status
    input.stateVersion.selected_judge_ids = job.selected_judge_ids || []
    await input.saveState()
    console.log(
      `Started ${input.teamName} ${input.versionName}: ${jobId} / judges ${input.stateVersion.selected_judge_ids.join(', ')}`
    )
  }

  await runEvaluationJob({
    db: runtime.supabase,
    jobId,
    resetArtifacts: job?.status === 'running',
  })
  const completed = await getEvaluationJob(runtime, jobId)
  input.stateVersion.status = completed.status
  input.stateVersion.error_message = completed.error_message || null
  input.stateVersion.selected_judge_ids = completed.selected_judge_ids || []
  if (completed.status !== 'completed') {
    await input.saveState()
    throw new Error(
      `${input.teamName} ${input.versionName} did not complete: ${completed.error_message || jobId}`
    )
  }
  input.stateVersion.report = reportSummary(
    await fetchVersionReport(runtime, input.versionId, jobId)
  )
  await input.saveState()
  return input.stateVersion
}

function judgeIdsFromResult(result) {
  return new Set(
    (result?.report?.judges || [])
      .map((judge) => judge.judge_id)
      .filter(Boolean)
  )
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function validatePilotResults(state, selectedPairs) {
  if (selectedPairs.length !== 1) {
    throw new Error(`Pilot validation expected one team but received ${selectedPairs.length}`)
  }
  const teamState = state.teams[selectedPairs[0].team_key]
  if (!teamState) throw new Error('Pilot state is missing the selected team')

  const versionChecks = {}
  const allJudgeIds = new Set()
  for (const versionName of ['a5', 'a8']) {
    const version = teamState[versionName]
    const judges = version?.report?.judges || []
    const judgeIds = judges.map((judge) => judge.judge_id).filter(Boolean)
    const rubricRows = judges.flatMap((judge) => judge.rubric_evaluations || [])
    const rubricErrors = rubricRows.filter((rubric) => rubric.error)
    const invalidScores = rubricRows.filter(
      (rubric) =>
        !Number.isFinite(Number(rubric.overall_score)) ||
        Number(rubric.overall_score) < 0 ||
        Number(rubric.overall_score) > 100
    )
    const expectedRubricRows = 3 * COHORT_A5_A8_EVALUATION_METRICS.length
    const check = {
      status_completed: version?.status === 'completed',
      reviewer_count: judges.length,
      unique_judge_count: new Set(judgeIds).size,
      rubric_evaluation_count: rubricRows.length,
      expected_rubric_evaluation_count: expectedRubricRows,
      rubric_error_count: rubricErrors.length,
      invalid_score_count: invalidScores.length,
      repaired_json_count: rubricRows.filter((rubric) => rubric.repaired_json).length,
      passed:
        version?.status === 'completed' &&
        judges.length === 3 &&
        new Set(judgeIds).size === 3 &&
        rubricRows.length === expectedRubricRows &&
        rubricErrors.length === 0 &&
        invalidScores.length === 0,
    }
    versionChecks[versionName] = check
    for (const judgeId of judgeIds) allJudgeIds.add(judgeId)
  }

  const a5Ids = judgeIdsFromResult(teamState.a5)
  const repeatedJudgeIds = [...judgeIdsFromResult(teamState.a8)].filter((judgeId) => a5Ids.has(judgeId))
  const validation = {
    team_name: teamState.team_name,
    pdf_count: 2,
    versions: versionChecks,
    total_unique_judges: allJudgeIds.size,
    repeated_judge_ids: repeatedJudgeIds,
    zero_judge_overlap: repeatedJudgeIds.length === 0,
    passed:
      versionChecks.a5.passed &&
      versionChecks.a8.passed &&
      allJudgeIds.size === 6 &&
      repeatedJudgeIds.length === 0,
  }
  if (!validation.passed) {
    throw new Error(`Pilot validation failed: ${JSON.stringify(validation)}`)
  }
  return validation
}

async function writePilotArtifacts(state, selectedPairs, options, validation) {
  const pair = selectedPairs[0]
  const teamState = state.teams[pair.team_key]
  const pilotResult = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    model: 'gpt-5.6-terra',
    reasoning_effort: 'medium',
    stored_score_scale: {
      minimum: 0,
      maximum: 100,
      ten_point_conversion: 'stored_score / 10',
    },
    evaluation_depth: options.depth,
    profile: state.profile,
    source_files: teamState.source_files,
    validation,
    team: teamState,
  }
  await writeJsonAtomic(path.join(options.outDir, 'pilot-results.json'), pilotResult)

  const audit = {
    generated_at: pilotResult.generated_at,
    team_name: teamState.team_name,
    a5_judges: teamState.a5.report.judges.map((judge) => ({
      judge_id: judge.judge_id,
      judge_name: judge.judge_name,
    })),
    a8_judges: teamState.a8.report.judges.map((judge) => ({
      judge_id: judge.judge_id,
      judge_name: judge.judge_name,
    })),
    repeated_judge_ids: validation.repeated_judge_ids,
    passed: validation.zero_judge_overlap,
  }
  await writeJsonAtomic(path.join(options.outDir, 'judge-overlap-audit.json'), audit)

  const rubricIds = COHORT_A5_A8_EVALUATION_METRICS.map((metric) => metric.id)
  const rows = [[
    'Team Name',
    'Version',
    'Judge ID',
    'Judge Name',
    'Overall Score (0-100)',
    ...COHORT_A5_A8_EVALUATION_METRICS.map((metric) => `${metric.name} (0-100)`),
    'Recommendation',
  ]]
  for (const [versionLabel, version] of [
    ['A5', teamState.a5],
    ['A8', teamState.a8],
  ]) {
    for (const judge of version.report.judges) {
      const rubricById = new Map(
        (judge.rubric_evaluations || []).map((rubric) => [rubric.rubric_id, rubric])
      )
      rows.push([
        teamState.team_name,
        versionLabel,
        judge.judge_id,
        judge.judge_name,
        judge.overall_score,
        ...rubricIds.map((rubricId) => rubricById.get(rubricId)?.overall_score ?? ''),
        judge.recommend_vote ? 'Yes' : 'No',
      ])
    }
  }
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n')
  await fs.writeFile(path.join(options.outDir, 'pilot-scores.csv'), `${csv}\n`, 'utf8')

  const rubricRows = ['a5', 'a8'].flatMap((versionName) =>
    teamState[versionName].report.judges.flatMap((judge) => judge.rubric_evaluations || [])
  )
  await writeJsonAtomic(path.join(options.outDir, 'failures-retries-audit.json'), {
    generated_at: pilotResult.generated_at,
    failed_rubric_evaluations: rubricRows
      .filter((rubric) => rubric.error)
      .map((rubric) => ({
        rubric_id: rubric.rubric_id,
        error: rubric.error,
      })),
    repaired_json_count: rubricRows.filter((rubric) => rubric.repaired_json).length,
    retry_policy: {
      maximum_attempts_per_call: 3,
      note: 'The official runner retries retryable API failures; individual successful retry attempts are not persisted.',
    },
    passed: rubricRows.every((rubric) => !rubric.error),
  })
}

async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await mapper(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

async function main() {
  await loadLocalEnvironment()
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    printHelp()
    return
  }

  const allPairs = await buildTeamPairs(options.a5Dir, options.a8Dir)
  const selectedPairs = selectTeamPairs(allPairs, options)
  const plan = createPlan(allPairs, options)
  const planPath = path.join(options.outDir, 'batch-plan.json')
  await writeJsonAtomic(planPath, plan)

  console.log(`Validated ${allPairs.length} one-to-one A5/A8 team pairs.`)
  console.log(`Selected teams: ${selectedPairs.length}`)
  console.log(`Evaluation depth: ${options.depth}`)
  console.log(`Estimated OpenAI calls: ${plan.workload.estimated_openai_api_calls} plus retries`)
  console.log(`Plan: ${planPath}`)

  if (!options.apply) {
    console.log('Dry-run complete. No profile, upload, database, or model changes were made.')
    return
  }

  await loadApplicationRuntime()
  const supabaseUrl = requiredRuntimeValue('NEXT_PUBLIC_SUPABASE_URL')
  const supabaseServiceRoleKey = requiredRuntimeValue('SUPABASE_SERVICE_ROLE_KEY')
  if (options.evaluate) requiredRuntimeValue('OPENAI_API_KEY')
  const runtime = {
    ownerUserId: null,
    supabase: createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  }
  runtime.ownerUserId = await resolveOwnerUserId(runtime, options.ownerUserId)
  await validateJudgePool(runtime)
  console.log(`Resolved service owner: ${runtime.ownerUserId}`)

  const profile = await ensureEvaluationProfile(runtime)
  const statePath = path.join(options.outDir, 'batch-state.json')
  const state = await readJsonIfPresent(statePath, {
    schema_version: 1,
    profile: null,
    teams: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })
  state.profile = {
    profile_id: profile.profile_id,
    name: profile.name,
    rubric_version_id: profile.rubric_version_id,
    prompt_version_id: profile.prompt_version_id,
  }

  let saveTail = Promise.resolve()
  const saveState = () => {
    state.updated_at = new Date().toISOString()
    saveTail = saveTail.then(() => writeJsonAtomic(statePath, state))
    return saveTail
  }
  await saveState()

  await mapWithConcurrency(selectedPairs, options.teamConcurrency, async (pair) => {
    const teamState = state.teams[pair.team_key] || {
      team_name: pair.team_name,
      source_files: {
        a5: pair.a5.file_name,
        a8: pair.a8.file_name,
      },
      import: null,
      a5: {},
      a8: {},
    }
    state.teams[pair.team_key] = teamState

    if (!teamState.import?.a5?.version_id || !teamState.import?.a8?.version_id) {
      teamState.import = await ensureImportedVersions(runtime, pair)
      await saveState()
    }

    if (!options.evaluate) return

    const a5Result = await ensureVersionEvaluation(runtime, {
      teamName: pair.team_name,
      teamId: teamState.import.submission_id,
      versionName: 'A5',
      versionId: teamState.import.a5.version_id,
      avoidPreviousJudges: false,
      profileId: profile.profile_id,
      stateVersion: teamState.a5,
      saveState,
      options,
    })
    const a8Result = await ensureVersionEvaluation(runtime, {
      teamName: pair.team_name,
      teamId: teamState.import.submission_id,
      versionName: 'A8',
      versionId: teamState.import.a8.version_id,
      avoidPreviousJudges: true,
      profileId: profile.profile_id,
      stateVersion: teamState.a8,
      saveState,
      options,
    })

    const a5JudgeIds = judgeIdsFromResult(a5Result)
    const repeatedJudges = [...judgeIdsFromResult(a8Result)].filter((judgeId) => a5JudgeIds.has(judgeId))
    teamState.fresh_judge_check = {
      passed: repeatedJudges.length === 0,
      repeated_judge_ids: repeatedJudges,
    }
    await saveState()
    if (repeatedJudges.length > 0) {
      throw new Error(`${pair.team_name} repeated judges across A5/A8: ${repeatedJudges.join(', ')}`)
    }
  })

  await saveTail
  if (options.evaluate && options.pilotOnly) {
    const validation = validatePilotResults(state, selectedPairs)
    await writePilotArtifacts(state, selectedPairs, options, validation)
    console.log(`Pilot validation passed. Results: ${path.join(options.outDir, 'pilot-results.json')}`)
  }
  console.log(options.evaluate
    ? `Batch processing complete. State: ${statePath}`
    : `Profile and PDF imports complete. No paid evaluations were started. State: ${statePath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
