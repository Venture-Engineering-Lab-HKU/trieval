import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { loadWebSource } from './test-support/load-web-source.mjs'

const detail = loadWebSource('lib/workspace/submissions/team-submission-detail.ts')
const { createTeamSubmissionClient } = loadWebSource('lib/workspace/submissions/team-submission-client.ts')
const { submissionVersionCsv, submissionVersionCsvFileName } = loadWebSource('lib/workspace/submissions/submission-export.ts')
const standalone = { kind: 'standalone' }
const team = { kind: 'team', cohortId: 'cohort/a b', canManage: true }
const viewer = { ...team, canManage: false }
const report = { evaluation_id: 'report-1', overall_score: 8, pass_fail: true, created_at: '2026-01-01', judge_name: 'Fixture judge' }
function branch(overrides = {}) {
  return { branch_id: 'deck-1', branch_name: 'Revision 1', branch_order: 1, status: 'completed',
    cohort_id: 'selected-cohort', requested_evaluation_mode: 'ai', created_at: '2026-01-01',
    file_url: 'https://fixture.invalid/material.pdf', latest_report: report, reports: [report], ...overrides }
}

function fixtureClient(responses = [], storageError = null) {
  const requests = []
  const uploads = []
  const urls = []
  const client = createTeamSubmissionClient({
    now: () => 1234,
    request: async (url, init) => {
      requests.push({ url, init })
      const response = responses.shift()
      assert.ok(response, `Unexpected request: ${url}`)
      return response
    },
    storage: {
      upload: async (path, file) => { uploads.push({ path, file }); return { error: storageError } },
      getPublicUrl: (path) => { urls.push(path); return { data: { publicUrl: `https://fixture.invalid/${path}` } } },
    },
  })
  return { client, requests, uploads, urls }
}

test('back destinations keep collaboration cohort and standalone context distinct', () => {
  assert.equal(detail.teamSubmissionBackHref(standalone), '/user/team-submissions')
  assert.equal(detail.teamSubmissionBackHref(team), '/user/teams/cohort/a b/submissions')
})

test('standalone reviewers follow selected material context, with the existing unscoped fallback', () => {
  assert.equal(detail.teamSubmissionReviewerUrl(standalone, branch()), '/api/user/reviewers?cohort_id=selected-cohort')
  assert.equal(detail.teamSubmissionReviewerUrl(standalone, branch({ cohort_id: 'a/b c' })), '/api/user/reviewers?cohort_id=a%2Fb%20c')
  assert.equal(detail.teamSubmissionReviewerUrl(standalone, null), '/api/user/reviewers')
})

test('scoped reviewer lookup uses route cohort only for managers, never the branch cohort', () => {
  assert.equal(detail.teamSubmissionReviewerUrl(team, branch()), '/api/user/reviewers?cohort_id=cohort%2Fa%20b')
  assert.equal(detail.teamSubmissionReviewerUrl(viewer, branch()), null)
})

test('refresh selection preserves both existing route policies and empty-list behavior', () => {
  const branches = [branch(), branch({ branch_id: 'deck-2' })]
  assert.equal(detail.refreshedTeamBranchId(standalone, 'missing', branches), 'missing')
  assert.equal(detail.refreshedTeamBranchId(team, 'missing', branches), 'deck-2')
  assert.equal(detail.refreshedTeamBranchId(team, 'deck-1', branches), 'deck-1')
  assert.equal(detail.refreshedTeamBranchId(standalone, null, branches), 'deck-2')
  assert.equal(detail.refreshedTeamBranchId(team, 'removed', []), null)
})

test('report selection cannot select a report from another material version', () => {
  const first = branch()
  const second = branch({ branch_id: 'deck-2', reports: [{ ...report, evaluation_id: 'report-2' }] })
  assert.equal(detail.selectedTeamBranch([first, second], 'deck-2'), second)
  assert.equal(detail.selectedTeamBranch([first, second], 'missing'), first)
  assert.equal(detail.selectedTeamReport(second, 'report-1').evaluation_id, 'report-2')
  assert.equal(detail.selectedTeamReport(branch({ reports: [] }), 'report-1'), null)
  assert.equal(detail.selectedTeamBranch([], null), null)
})

test('summary arithmetic, ties, report counts and empty values match the scoped route', () => {
  const first = branch()
  const second = branch({ branch_id: 'deck-2', reports: [report, { ...report, pass_fail: false, overall_score: 6 }] })
  assert.deepEqual(detail.teamSubmissionSummary([first, second]), { fileCount: 2, totalReportCount: 3, best: first })
  assert.deepEqual(detail.teamVersionSummary(second), { reportCount: 2, averageScore: 7, passPercent: '50%' })
  assert.deepEqual(detail.teamVersionSummary(null), { reportCount: 0, averageScore: null, passPercent: '-' })
})

test('judge-owned category reports are counted but never averaged or ranked as versions', () => {
  const judgeOwned = {
    ...report,
    raw_response: {
      pipeline: 'judge_owned_shared_evidence',
      report_contract_version: 'judge-owned-pitch-report-v5',
      aggregation: 'none',
    },
  }
  const item = branch({ latest_report: judgeOwned, reports: [judgeOwned, { ...judgeOwned, evaluation_id: 'report-2' }] })
  assert.deepEqual(detail.teamSubmissionSummary([item]), { fileCount: 1, totalReportCount: 2, best: null })
  assert.deepEqual(detail.teamVersionSummary(item), { reportCount: 2, averageScore: null, passPercent: '-' })
})

test('completed, partial and failed jobs are terminal; accepted/running are not', () => {
  for (const status of ['completed', 'partial', 'failed']) assert.equal(detail.isTerminalTeamEvaluation({ status }), true)
  for (const status of ['queued', 'running']) assert.equal(detail.isTerminalTeamEvaluation({ status }), false)
  assert.equal(detail.isTerminalTeamEvaluation(null), false)
})

test('submission read preserves endpoint, original identities and payload defaults', async () => {
  const payload = { submission: { submission_id: 'legacy-group', title: 'Fixture' }, branches: [branch()] }
  const fixture = fixtureClient([Response.json(payload), Response.json({})])
  assert.deepEqual(await fixture.client.loadSubmission('deck-1'), payload)
  assert.deepEqual(await fixture.client.loadSubmission('deck-2'), { submission: null, branches: [] })
  assert.deepEqual(fixture.requests, [{ url: '/api/user/team-submissions/deck-1', init: undefined }, { url: '/api/user/team-submissions/deck-2', init: undefined }])
})

test('read failures are not converted into successful empty payloads by the transport', async () => {
  const fixture = fixtureClient([Response.json({}, { status: 403 }), Response.json({}, { status: 500 })])
  await assert.rejects(fixture.client.loadSubmission('deck-1'), /Failed to load/)
  await assert.rejects(fixture.client.loadJob('job-1'), /Failed to load evaluation progress/)
})

test('reviewer and job reads preserve default arrays and requested scope', async () => {
  const fixture = fixtureClient([Response.json({ data: [{ reviewer_id: 'judge-1' }] }), Response.json({})])
  assert.deepEqual(await fixture.client.loadReviewers('/api/user/reviewers?cohort_id=c'), [{ reviewer_id: 'judge-1' }])
  assert.deepEqual(await fixture.client.loadJob('job-1'), { job: null, events: [] })
  assert.equal(fixture.requests[1].url, '/api/user/evaluation-jobs/job-1')
})

test('PDF version creation preserves storage path, file bytes, field trimming and AI mode', async () => {
  const file = new File(['fixture bytes'], 'Pitch deck.pdf', { type: 'application/pdf' })
  const fixture = fixtureClient([Response.json({ version_id: 'created-version' })])
  assert.deepEqual(await fixture.client.createVersion('deck-1', { name: ' Revision ', notes: ' changed ', file }), { version_id: 'created-version' })
  assert.equal(fixture.uploads.length, 1)
  assert.equal(fixture.uploads[0].file, file)
  assert.match(fixture.uploads[0].path, /^user-team-versions\/deck-1\/pdfs\/1234-Pitch_deck-[0-9a-f-]{36}\.pdf$/)
  assert.equal(fixture.requests[0].url, '/api/user/team-submissions/deck-1/versions')
  assert.equal(fixture.requests[0].init.method, 'POST')
  assert.deepEqual(fixture.requests[0].init.headers, { 'Content-Type': 'application/json' })
  assert.deepEqual(JSON.parse(fixture.requests[0].init.body), {
    version_name: 'Revision', notes: 'changed', file_url: 'https://fixture.invalid/' + fixture.uploads[0].path,
    content_type: 'pdf', requested_evaluation_mode: 'ai',
  })
})

test('image versions use the image storage path and blank notes remain null', async () => {
  const fixture = fixtureClient([Response.json({ version_id: 'image-version' })])
  await fixture.client.createVersion('deck-1', { name: 'Image', notes: ' ', file: new File(['image'], 'Slide.png', { type: 'image/png' }) })
  assert.match(fixture.uploads[0].path, /^user-team-versions\/deck-1\/images\/1234-Slide-[0-9a-f-]{36}\.png$/)
  assert.equal(JSON.parse(fixture.requests[0].init.body).notes, null)
})

test('unsupported material is rejected without a storage upload or API request', async () => {
  const fixture = fixtureClient()
  await assert.rejects(fixture.client.createVersion('d', { name: 'Video', notes: '', file: new File(['video'], 'video.mp4', { type: 'video/mp4' }) }), /Choose a PDF, PowerPoint \(\.pptx\) or image file/)
  assert.equal(fixture.uploads.length, 0)
  assert.equal(fixture.requests.length, 0)
})

test('failed storage upload prevents public URL and metadata operations', async () => {
  const fixture = fixtureClient([], { message: 'Upload denied' })
  await assert.rejects(fixture.client.createVersion('d', { name: 'PDF', notes: '', file: new File(['pdf'], 'a.pdf') }), /Upload denied/)
  assert.equal(fixture.urls.length, 0)
  assert.equal(fixture.requests.length, 0)
})

test('metadata failure after upload is surfaced without automatic source deletion', async () => {
  const fixture = fixtureClient([Response.json({ error: 'Window closed' }, { status: 403 })])
  await assert.rejects(fixture.client.createVersion('d', { name: 'PDF', notes: '', file: new File(['pdf'], 'a.pdf') }), /Window closed/)
  assert.equal(fixture.uploads.length, 1)
  assert.equal(fixture.requests.length, 1)
})

test('manual evaluation retains all request fields and accepted-job response', async () => {
  const fixture = fixtureClient([Response.json({ job_id: 'job-1', status: 'queued' }, { status: 202 })])
  assert.deepEqual(await fixture.client.runEvaluation('version-1', {
    depth: 'detailed', selection: 'manual', judgeIds: ['j1', 'j2', 'j3'], differentJudges: true, notes: ' focus ',
  }), { job_id: 'job-1', status: 'queued' })
  assert.equal(fixture.requests[0].url, '/api/user/team-versions/version-1/evaluate')
  assert.deepEqual(JSON.parse(fixture.requests[0].init.body), {
    mode: 'standard', evaluation_depth: 'detailed', reviewer_selection: 'manual', judge_ids: ['j1', 'j2', 'j3'],
    avoid_previous_judges: true, user_notes: 'focus',
  })
})

test('automatic evaluation does not submit stale manual judge IDs or blank notes', async () => {
  const fixture = fixtureClient([Response.json({ job_id: 'job-1' })])
  await fixture.client.runEvaluation('v', { depth: 'fast', selection: 'random', judgeIds: ['stale'], differentJudges: false, notes: ' ' })
  const body = JSON.parse(fixture.requests[0].init.body)
  assert.deepEqual(body.judge_ids, [])
  assert.equal(body.user_notes, null)
})

test('same-job retry and version removal retain separate URLs/methods with no invented payload', async () => {
  const fixture = fixtureClient([Response.json({ message: 'Retry accepted' }), Response.json({})])
  assert.deepEqual(await fixture.client.retryEvaluation('job-1'), { message: 'Retry accepted' })
  await fixture.client.removeVersion('version-1')
  assert.deepEqual(fixture.requests, [
    { url: '/api/user/evaluation-jobs/job-1/retry', init: { method: 'POST' } },
    { url: '/api/user/team-versions/version-1', init: { method: 'DELETE' } },
  ])
})

test('command errors preserve server text and existing non-JSON fallback', async () => {
  const fixture = fixtureClient([Response.json({ error: 'Already evaluating' }, { status: 409 }), new Response('unavailable', { status: 503 })])
  await assert.rejects(fixture.client.runEvaluation('v', { depth: 'fast', selection: 'random', judgeIds: [], differentJudges: false, notes: '' }), /Already evaluating/)
  await assert.rejects(fixture.client.retryEvaluation('job-1'), /Could not retry evaluation/)
})

test('shared CSV preserves exact columns, quoting, zero score and historical missing-value fallbacks', () => {
  const csv = submissionVersionCsv(branch({ reports: [{ ...report, overall_score: 0, judge_name: 'A, "B"', judge_years_in_vc: 0,
    recommend_vote: 'N', pass_fail: false, comments: 'line 1\nline 2', criterion_scores: { evidence: 0 } }] }))
  assert.equal(csv, '"Judge ID","Judge Name","Title","Firm","Years in VC","Overall Score","Recommend Vote","Decision","Strengths","Concerns","Actions","Comment","Rubric Scores","Rubric Rows"\n' +
    '"","A, ""B""","","","","0","No","Not recommended","","","","line 1\nline 2","{""evidence"":0}","[]"')
  assert.equal(submissionVersionCsvFileName('My / pitch', 'Revision "1"', new Date('2026-01-02T12:00:00Z')), 'results-My___pitch-Revision__1_-2026-01-02.csv')
})

test('judge-owned CSV keeps category rows but withholds compatibility overall scores and votes', () => {
  const judgeOwned = {
    ...report,
    criterion_scores: { investor_readiness: 7.4 },
    visual_evidence: [{ rubric_id: 'investor_readiness', rubric_name: 'Investor Readiness', score: 7.4 }],
    raw_response: { pipeline: 'judge_owned_shared_evidence', report_contract_version: 'judge-owned-pitch-report-v5', aggregation: 'none' },
  }
  const row = submissionVersionCsv(branch({ reports: [judgeOwned] })).split('\n')[1]
  assert.ok(row.includes('"","",""'))
  assert.ok(row.includes('"{""investor_readiness"":7.4}"'))
  assert.ok(row.includes('""score"":7.4'))
})

function controllerFixture(overrides = {}) {
  const controller = {
    submission: { submission_id: 'group-1', title: 'Fixture submission', track: 'Fixture track', team_context: { name: 'Fixture team' } },
    branches: [branch()], selectedBranch: branch(), selectedReport: report, loading: false,
    summary: detail.teamSubmissionSummary([branch()]), versionSummary: detail.teamVersionSummary(branch()),
    inputRef: { current: null }, branchName: '', branchNotes: '', branchFile: null, addingBranch: false,
    showAddBranch: false, showDeckPanel: false, showBranchesPanel: false, showRawData: false, showExport: false, showEvaluationPanel: false,
    reviewers: [], reviewerSelection: 'random', selectedReviewerIds: [], useDifferentJudges: false,
    evaluationNotes: '', runningBranchId: null, removingBranchId: null, activeJob: null, jobEvents: [], retryingJob: false,
  }
  for (const key of ['setBranchName', 'setBranchNotes', 'setBranchFile', 'setSelectedBranchId', 'setSelectedReportId',
    'setShowAddBranch', 'setShowDeckPanel', 'setShowBranchesPanel', 'setShowRawData', 'setShowExport', 'setShowEvaluationPanel',
    'setReviewerSelection', 'setSelectedReviewerIds', 'setUseDifferentJudges', 'setEvaluationNotes', 'handleAddBranch',
    'handleRunEvaluation', 'handleRetryEvaluation', 'handleRemoveVersion', 'exportToCSV', 'closeProgress']) controller[key] = () => {}
  return { ...controller, ...overrides }
}

const headers = loadWebSource('components/submissions/team-submission-headers.tsx')
const panels = loadWebSource('components/submissions/team-submission-panels.tsx')
const { TeamSubmissionWorkspace } = loadWebSource('components/submissions/team-submission-workspace.tsx')
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props))

test('standalone header retains export/raw-data and never gains version removal', () => {
  const html = render(headers.StandaloneTeamSubmissionHeader, { controller: controllerFixture(), backHref: '/user/team-submissions' })
  for (const label of ['New version', 'Raw data', 'Export', 'Re-evaluate', 'Fixture team']) assert.ok(html.includes(label), label)
  assert.ok(html.includes('href="/user/team-submissions"'))
  assert.ok(!html.includes('Remove version'))
})

test('scoped non-manager header retains source/version viewing without management or standalone tools', () => {
  const html = render(headers.ScopedTeamSubmissionHeader, { controller: controllerFixture(), backHref: '/user/teams/c/submissions', canManageSubmission: false })
  for (const label of ['New version', 'Remove version', 'Run evaluation', 'Re-evaluate', 'Export', 'Raw data']) assert.ok(!html.includes(label), label)
  assert.ok(html.includes('Material'))
  assert.ok(html.includes('Versions'))
  assert.ok(html.includes('href="/user/teams/c/submissions"'))
})

test('scoped manager header offers export with removal and evaluation, without standalone raw data', () => {
  const html = render(headers.ScopedTeamSubmissionHeader, { controller: controllerFixture(), backHref: '/team', canManageSubmission: true })
  for (const label of ['New version', 'Remove version', 'Re-evaluate', 'Export']) assert.ok(html.includes(label), label)
  assert.ok(!html.includes('Raw data'))
  const unevaluated = controllerFixture({ selectedBranch: branch({ reports: [], latest_report: null }) })
  assert.ok(!render(headers.ScopedTeamSubmissionHeader, { controller: unevaluated, backHref: '/team', canManageSubmission: true }).includes('Export'))
})

test('export dialog opens for standalone and team managers, never for team viewers', () => {
  const controller = controllerFixture({ showExport: true })
  for (const context of [standalone, team]) assert.ok(render(TeamSubmissionWorkspace, { controller, context }).includes('PDF report'))
  assert.ok(!render(TeamSubmissionWorkspace, { controller, context: viewer }).includes('PDF report'))
})

test('human-only material exposes awaiting-human-review, not an AI run action', () => {
  const controller = controllerFixture({ selectedBranch: branch({ requested_evaluation_mode: 'human' }) })
  const html = render(headers.StandaloneTeamSubmissionHeader, { controller, backHref: '/back' })
  assert.ok(html.includes('Awaiting human review'))
  assert.ok(!html.includes('Re-evaluate'))
})

test('shared version drawer preserves existing route-specific removal wiring', () => {
  const controller = controllerFixture({ showBranchesPanel: true })
  const scopedHtml = render(TeamSubmissionWorkspace, { controller, context: viewer })
  const standaloneHtml = render(TeamSubmissionWorkspace, { controller, context: standalone })
  // This is legacy UI parity, not permission certification: server DELETE checks remain unchanged.
  assert.ok(scopedHtml.includes('aria-label="Remove Revision 1"'))
  assert.ok(!standaloneHtml.includes('aria-label="Remove Revision 1"'))
})

test('shared workspace keeps raw data exclusive to standalone even when panel state is true', () => {
  const controller = controllerFixture({ showRawData: true })
  assert.ok(render(TeamSubmissionWorkspace, { controller, context: standalone }).includes('Raw data'))
  assert.ok(!render(TeamSubmissionWorkspace, { controller, context: team }).includes('Raw data'))
})

test('evaluation setup disables incomplete manual panels without exposing depth choices', () => {
  const html = render(panels.EvaluationSetupPanel, { version: branch(), judges: [], judgeSelection: 'manual',
    selectedJudgeIds: ['j1'], useDifferentJudges: false, hasPreviousVersionsEvaluated: false, notes: '', starting: false,
    onJudgeSelectionChange() {}, onSelectedJudgeIdsChange() {}, onUseDifferentJudgesChange() {},
    onNotesChange() {}, onCancel() {}, onStart() {} })
  assert.ok(html.includes('1 selected · minimum 3'))
  assert.ok(!html.includes('Evaluation depth'))
  assert.match(html, /<button[^>]*disabled[^>]*>Start evaluation<\/button>/)
})

test('progress renders current running, failure/retry and partial-result close controls', () => {
  const props = { events: [], retrying: false, onRetry() {}, onClose() {} }
  const running = render(panels.EvaluationProgressPanel, { ...props, job: { status: 'running', current_step: 'reviewing' } })
  const failed = render(panels.EvaluationProgressPanel, { ...props, job: { status: 'failed', current_step: 'failed', error_message: 'Fixture failure' } })
  const partial = render(panels.EvaluationProgressPanel, { ...props, job: { status: 'partial', current_step: 'completed' } })
  assert.ok(!running.includes('Try again') && !running.includes('View report'))
  assert.ok(failed.includes('Try again') && failed.includes('Fixture failure'))
  assert.ok(partial.includes('View report') && !partial.includes('Try again'))
})

test('screen composition keeps authorization/loading/unavailable states and contextual back links', () => {
  let controller = controllerFixture()
  const { TeamSubmissionDetailScreen } = loadWebSource('components/submissions/team-submission-detail-screen.tsx', {
    '@/lib/workspace/submissions/client/use-team-submission-detail': { useTeamSubmissionDetail: () => controller },
  })
  const props = { deckId: 'deck-1', checking: false, authorized: false, context: standalone }
  assert.equal(render(TeamSubmissionDetailScreen, props), '')
  assert.ok(render(TeamSubmissionDetailScreen, { ...props, checking: true }).includes('Opening submission'))
  controller = controllerFixture({ loading: true })
  assert.ok(render(TeamSubmissionDetailScreen, { ...props, authorized: true, context: team }).includes('Loading submission'))
  controller = controllerFixture({ submission: null })
  assert.ok(render(TeamSubmissionDetailScreen, { ...props, authorized: true }).includes('href="/user/team-submissions"'))
  controller = controllerFixture()
  assert.ok(!render(TeamSubmissionDetailScreen, { ...props, authorized: true }).includes('<main'))
})

function source(relativePath) { return readFileSync(new URL(`../src/${relativePath}`, import.meta.url), 'utf8') }
function parse(relativePath) { return ts.createSourceFile(relativePath, source(relativePath), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) }

test('thin route adapters preserve exact role lists rather than introducing a shared broad gate', () => {
  for (const [path, expected] of [
    ['app/user/team-submissions/[deckId]/page.tsx', ['user', 'team_admin', 'admin', 'super_admin']],
    ['app/user/teams/[id]/submissions/[deckId]/page.tsx', ['user', 'entrepreneur', 'evaluator', 'team_admin', 'admin', 'super_admin']],
  ]) {
    const calls = []
    function visit(node) {
      if (ts.isCallExpression(node) && node.expression.getText() === 'useRequireRole') calls.push(node)
      ts.forEachChild(node, visit)
    }
    visit(parse(path))
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0].arguments[0].elements.map((element) => element.text), expected)
    assert.ok(source(path).includes('TeamSubmissionDetailScreen'))
    assert.ok(!source(path).includes('authFetch') && !source(path).includes('supabase'))
  }
})

test('owned domain modules never import UI, and shared presentation never imports transport or Supabase', () => {
  for (const file of ['contracts.ts', 'team-submission-client.ts', 'team-submission-detail.ts', 'submission-export.ts', 'client/use-team-submission-detail.ts']) {
    assert.ok(!source(`lib/workspace/submissions/${file}`).includes('@/components/'), file)
  }
  for (const file of ['team-submission-headers.tsx', 'team-submission-panels.tsx', 'team-submission-workspace.tsx']) {
    const text = source(`components/submissions/${file}`)
    assert.ok(!text.includes('@/lib/api-client') && !text.includes('@/lib/supabase'), file)
  }
  assert.ok(source('components/submissions/submission-report-workspace.tsx').includes("export type { BranchPayload, EvaluationReport } from '@/lib/workspace/submissions/contracts'"))
  assert.ok(source('app/user/submissions/[id]/page.tsx').includes('submissionVersionCsv(selectedBranch)'))
})
