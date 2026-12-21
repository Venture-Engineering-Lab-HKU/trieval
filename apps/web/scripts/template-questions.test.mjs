import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Templates on the Jev question panel: DeepSeek writes a template's questions
// once (here a scripted double), Jev answers them, code scores. No provider,
// network or database is used.

const templates = loadWebSource('lib/evaluation-agent/question-panel/template-bank.ts')
const bankModule = loadWebSource('lib/evaluation-agent/question-panel/bank.ts')
const scoring = loadWebSource('lib/evaluation-agent/question-panel/scoring.ts')
const job = loadWebSource('lib/evaluation-agent/question-panel/job.ts')
const rank = loadWebSource('lib/workspace/leaderboard/rank.ts')
const defaults = loadWebSource('lib/profiles/default-venture-profile.ts')

const DEFAULT = bankModule.DEFAULT_QUESTION_BANK

const metric = (id, name, weight, order) => ({ id, name, description: `${name} as the lecturers judge it`, weight, order, subcriteria: [] })
const CITYU = [
  metric('problem', 'Problem clarity', 30, 1),
  metric('value', 'Value proposition', 25, 2),
  metric('feasibility', 'Feasibility', 20, 3),
  metric('market', 'Market understanding', 15, 4),
  metric('pitch', 'Pitch delivery', 10, 5),
]
const judge = (id, name, patch = {}) => ({
  judge_id: id, name, role_label: 'Lecturer', title: 'Lecturer', firm: 'University', expertise: `${name} expertise`,
  personality: `${name} asks for evidence`, investment_strategy: `${name} backs clear problems`,
  traits: { strictness: 4, risk_tolerance: 3, industry_focus: ['General'], experience_level: 4 }, ...patch,
})
const levels = ['Nothing is shown', 'Named without detail', 'Described with one example', 'Shown with evidence']

/** A DeepSeek double that answers either prompt in the requested JSON, and counts calls. */
function scriptedWriter() {
  const calls = { criteria: 0, judge: 0 }
  const writer = async (prompt) => {
    if (prompt.includes('Shared questions every judge answers')) {
      calls.judge += 1
      const partIds = [...prompt.matchAll(/^- (c_[a-z0-9_]+|novelty|market|solution|team): /gm)].map((match) => match[1])
      const sharedIds = [...prompt.matchAll(/^- ([a-z0-9_]+) \(/gm)].map((match) => match[1])
      return {
        model: 'deepseek-flash',
        value: {
          lens: 'Evidence',
          profile: 'Looks for proof of each claim.',
          questions: partIds.flatMap((part, index) => [1, 2].map((n) => ({ criterion: part, label: `Check ${index}.${n}`, question: `Does the material show proof ${index}.${n}?`, levels }))),
          shared: Object.fromEntries(sharedIds.map((id, index) => [id, index === 0 ? 'critical' : index === 1 ? 'ignore' : 'important'])),
        },
      }
    }
    calls.criteria += 1
    const count = [...prompt.matchAll(/^- c(\d+): /gm)].length
    return {
      model: 'deepseek-flash',
      value: {
        subject: 'pitch deck',
        criteria: Array.from({ length: count }, (_, index) => ({
          id: `c${index + 1}`,
          questions: [1, 2, 3].map((n) => ({ label: `Criterion ${index + 1} q${n}`, question: `Does the material state point ${n} of criterion ${index + 1}?`, levels })),
        })),
      },
    }
  }
  return { calls, writer }
}

function memoryCache() {
  const store = new Map()
  return { store, cache: { get: async (key) => store.get(key) ?? null, put: async (key, _kind, payload) => { if (!store.has(key)) store.set(key, payload) } } }
}

const spec = (metrics, judges, purpose = 'CityU entrepreneurship course pitches') => ({
  purpose,
  criteria: templates.templateCriteriaFrom(metrics),
  judges: judges.map(templates.templateJudgeFrom),
})

test('criteria modes: the default rubrics keep the tested questions; other criteria get their own', () => {
  assert.equal(templates.criteriaMode(templates.templateCriteriaFrom(defaults.getVenturePitchReviewMetrics())), 'default')
  const parts = ['novelty', 'market', 'solution', 'team'].map((id, index) => metric(id, id, 25, index))
  assert.equal(templates.criteriaMode(templates.templateCriteriaFrom(parts)), 'default')
  assert.equal(templates.criteriaMode(templates.templateCriteriaFrom(parts.map((part, index) => ({ ...part, weight: index === 0 ? 40 : 20 })))), 'weighted')
  assert.equal(templates.criteriaMode(templates.templateCriteriaFrom(CITYU)), 'custom')
})

test('the default template with default judges scores on the tested bank, with no DeepSeek call', async () => {
  const { calls, writer } = scriptedWriter()
  const systemJudges = ['J101', 'J102', 'J103'].map((id) => judge(id, id))
  const built = await templates.buildTemplateBank(spec(defaults.getVenturePitchReviewMetrics(), systemJudges), { writer })
  assert.equal(built.version, DEFAULT.version)
  assert.ok(templates.usesDefaultBank(spec(defaults.getVenturePitchReviewMetrics(), systemJudges)))
  assert.deepEqual(calls, { criteria: 0, judge: 0 })
})

test('a custom template gets questions per criterion and per judge, weighted by its criteria', async () => {
  const { calls, writer } = scriptedWriter()
  const panel = [judge('custom:a', 'Dr Chan'), judge('custom:b', 'Prof Lee'), judge('custom:c', 'Ms Wong')]
  const built = await templates.buildTemplateBank(spec(CITYU, panel), { writer })
  assert.deepEqual(calls, { criteria: 1, judge: 3 })
  assert.ok(bankModule.readQuestionBank(built), 'the bank survives being saved on the job')
  assert.match(built.version, /^template-[0-9a-f]{12}$/)
  assert.deepEqual(built.parts.map((part) => part.name), CITYU.map((item) => item.name))
  assert.deepEqual(built.parts.map((part) => Math.round(part.weight * 100)), [30, 25, 20, 15, 10])
  assert.equal(built.sharedQuestionIds.length, 15)
  assert.deepEqual(built.judges.map((item) => item.judgeId), ['custom:a', 'custom:b', 'custom:c'])
  assert.deepEqual(built.judges.map((item) => item.key), ['Chan', 'Lee', 'Wong'])
  for (const item of built.judges) {
    assert.equal(item.ownQuestionIds.length, 8, 'at most ownPerJudge.max questions')
    // 'ignore' drops a shared question; 'critical' weighs 9.
    assert.equal(Object.keys(item.sharedWeights).length, 14)
    assert.equal(Math.max(...Object.values(item.sharedWeights)), 9)
  }
  assert.ok(!built.questions.some((question) => DEFAULT.questions.some((tested) => tested.id === question.id)), 'no tested question id is reused')
})

test('Jev answers score a template panel on its own criteria and weights', async () => {
  const { writer } = scriptedWriter()
  const panel = [judge('custom:a', 'Dr Chan'), judge('custom:b', 'Prof Lee'), judge('custom:c', 'Ms Wong')]
  const built = await templates.buildTemplateBank(spec(CITYU, panel), { writer })
  const ids = scoring.questionIdsFor(built.judges, scoring.PANEL_SCALE, built)
  assert.equal(ids.length, built.questions.length)
  const best = Object.fromEntries(ids.map((id) => [id, { value: 1, option: 3, confidence: 0.9 }]))
  const worst = Object.fromEntries(ids.map((id) => [id, { value: 0, option: 0, confidence: 0.9 }]))
  assert.equal(scoring.scorePanel(built.judges, best, scoring.PANEL_SCALE, built).judges[0].overall, 10)
  assert.equal(scoring.scorePanel(built.judges, worst, scoring.PANEL_SCALE, built).judges[0].overall, 1)
  // Only the first criterion (30%) at its best: the judge's score moves by its weight.
  const firstOnly = Object.fromEntries(ids.map((id) => [id, { value: built.questions.find((question) => question.id === id).part === built.parts[0].id ? 1 : 0, option: 0, confidence: 0.9 }]))
  const judgeScore = scoring.scoreJudge(built.judges[0], firstOnly, { curve: 1, leaveOut: [] }, built)
  assert.equal(Math.round(judgeScore.overall * 10) / 10, Math.round((1 + 9 * 0.3) * 10) / 10)
  assert.deepEqual(judgeScore.parts.map((part) => part.part), built.parts.map((part) => part.id))
})

test('questions are written once: a second build, or a second job of a batch, reads the cache', async () => {
  const { calls, writer } = scriptedWriter()
  const { cache, store } = memoryCache()
  const panel = [judge('custom:a', 'Dr Chan'), judge('custom:b', 'Prof Lee'), judge('custom:c', 'Ms Wong')]
  const first = await templates.buildTemplateBank(spec(CITYU, panel), { writer, cache })
  assert.equal(store.size, 4)
  const again = await templates.buildTemplateBank(spec(CITYU, panel), { writer, cache })
  assert.deepEqual(calls, { criteria: 1, judge: 3 })
  assert.equal(again.version, first.version)
  // A judge's questions do not depend on who else is on the panel.
  await templates.buildTemplateBank(spec(CITYU, [panel[0], panel[1], judge('custom:d', 'Mr Ho')]), { writer, cache })
  assert.deepEqual(calls, { criteria: 1, judge: 4 })
})

test('jobs that write the same questions at once all use the first one stored', async () => {
  const store = new Map()
  const cache = { get: async (key) => store.get(key) ?? null, put: async (key, _kind, payload) => { if (!store.has(key)) store.set(key, payload) } }
  let n = 0
  const writer = async (prompt) => {
    const reply = await scriptedWriter().writer(prompt)
    n += 1
    // Each job's reply differs, as two DeepSeek replies would.
    return { ...reply, value: JSON.parse(JSON.stringify(reply.value).replaceAll('Does the material', `Does deck ${n}`)) }
  }
  const panel = [judge('custom:a', 'Dr Chan'), judge('custom:b', 'Prof Lee'), judge('custom:c', 'Ms Wong')]
  const banks = await Promise.all([1, 2, 3].map(() => templates.buildTemplateBank(spec(CITYU, panel), { writer, cache })))
  assert.equal(new Set(banks.map((item) => item.version)).size, 1)
})

test('an unusable DeepSeek reply is asked again once, then the template fails with a clear error', async () => {
  let calls = 0
  const writer = async () => { calls += 1; return { model: 'deepseek-flash', value: { subject: 'pitch deck', criteria: [] } } }
  await assert.rejects(templates.buildTemplateBank(spec(CITYU, [judge('custom:a', 'Dr Chan')]), { writer }), /Could not write the template's questions/)
  assert.equal(calls, 2)
})

test('the job records the template, its question bank and its parts for reports and leaderboards', async () => {
  const { writer } = scriptedWriter()
  const built = await templates.buildTemplateBank(spec(CITYU, [judge('custom:a', 'Dr Chan'), judge('custom:b', 'Prof Lee'), judge('custom:c', 'Ms Wong')]), { writer })
  const snapshot = job.withTemplateBank(job.questionPanelModelSnapshot({ evaluationDepth: 'fast', template: { id: 'profile-1', name: 'Nascent idea' } }), built, { id: 'profile-1', name: 'Nascent idea' })
  assert.ok(job.isQuestionPanelSnapshot(snapshot))
  assert.equal(snapshot.question_bank_version, built.version)
  assert.equal(snapshot.evaluation_template.name, 'Nascent idea')
  const report = { report_id: 'r', deck_id: 'd', average_score: 7, pass_count: 2, reviewer_count: 3, criteria_averages: {}, created_at: '2026-12-21T00:00:00Z', evaluation_jobs: { template_parts: snapshot.evaluation_template.parts } }
  assert.deepEqual(rank.reportParts(report).map((part) => part.label), CITYU.map((item) => item.name))
  assert.deepEqual(rank.reportParts({ ...report, evaluation_jobs: {} }).map((part) => part.label), ['Novelty', 'Market', 'Solution', 'Team'])
})

test('the product calls no GPT or OpenAI model anywhere', () => {
  const root = path.resolve('src')
  const files = []
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const file = path.join(folder, name)
      if (statSync(file).isDirectory()) walk(file)
      else if (/\.(ts|tsx)$/.test(name)) files.push(file)
    }
  }
  walk(root)
  // Labels that read reports and transcripts saved before 21 Dec 2026 may name the old providers.
  const legacyLabels = /'openai-direct-pdf-lab'|'openai-whisper'|OpenAI Whisper \(whisper-1\)/g
  for (const file of files) {
    const source = readFileSync(file, 'utf8').replace(legacyLabels, '')
    assert.doesNotMatch(source, /openai|\bgpt\b|gpt-/i, path.relative(root, file))
    assert.doesNotMatch(source, /OPENAI_API_KEY|OPEN_API_KEY/, path.relative(root, file))
  }
  const manifest = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8'))
  assert.equal(manifest.dependencies.openai, undefined)
})

test('a spec read back from a job snapshot (keys reordered, as JSONB does) reuses the questions written on save', async () => {
  const { calls, writer } = scriptedWriter()
  const { store, cache } = memoryCache()
  const saved = spec(CITYU, [judge('custom:a', 'Ada Lovelace'), judge('custom:b', 'Ben Okafor'), judge('custom:c', 'Chen Wei')])
  const first = await templates.buildTemplateBank(saved, { cache, writer })
  const reorder = (value) => Array.isArray(value) ? value.map(reorder)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reorder(item)])) : value
  const fromJob = reorder(JSON.parse(JSON.stringify(saved)))
  assert.notEqual(JSON.stringify(fromJob), JSON.stringify(saved))
  const written = { ...calls }
  const second = await templates.buildTemplateBank(fromJob, { cache, writer })
  assert.deepEqual(calls, written, 'no question is written again')
  assert.equal(second.version, first.version)
  assert.equal(store.size, 4)
  assert.equal(templates.stableJson({ b: 1, a: { d: 2, c: [{ f: 1, e: 2 }] } }), '{"a":{"c":[{"e":2,"f":1}],"d":2},"b":1}')
})

test('question rules fit the stage, spread the field and read people from the material', () => {
  const criteriaPrompt = templates.buildCriteriaPrompt(spec(CITYU, [judge('custom:a', 'Ada')], 'Very early ideas with no prototype, team or traction.'))
  assert.match(criteriaPrompt, /Very early ideas with no prototype, team or traction\./)
  assert.match(criteriaPrompt, /Fit the stage and kind of submission/)
  assert.match(criteriaPrompt, /Never ask for what such submissions cannot have yet/)
  assert.match(criteriaPrompt, /a typical submission lands in the middle and only the strongest reach the best level/)
  assert.match(criteriaPrompt, /Never ask whether something is merely there when nearly every submission will have it/)
  assert.match(criteriaPrompt, /first-hand detail about the users or the problem/)
  assert.equal(templates.TEMPLATE_BANK_CONFIG.promptVersion, 'template-questions-v2')
})

test('a template purpose carries its rubric description, once', () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://project.example.invalid'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'template-questions-fixture'
  const { templatePurpose } = loadWebSource('lib/evaluation-agent/question-panel/template-job.ts')
  assert.equal(templatePurpose({ purpose: 'Judge ideas.', description: 'judge ideas.' }, ' Very early  ideas, no team. '), 'Judge ideas. Very early ideas, no team.')
  assert.equal(templatePurpose(null, 'Only the rubric'), 'Only the rubric')
  assert.equal(templatePurpose({ purpose: null, description: 'Described' }), 'Described')
  const runner = readFileSync(path.join(process.cwd(), 'src/lib/evaluation-agent/job-runner.ts'), 'utf8')
  assert.match(runner, /templatePurpose\(profileRuntime\?\.profile, profileRuntime \? settings\.rubric_description : null\)/)
  const profiles = readFileSync(path.join(process.cwd(), 'src/lib/profiles/evaluation-profiles.ts'), 'utf8')
  assert.match(profiles, /select\('metrics, rejection_reasons, description'\)/)
  assert.match(profiles, /rubricDescription: settings\.rubric_description \?\? null/)
})
