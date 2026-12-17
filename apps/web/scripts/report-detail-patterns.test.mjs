import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Offline source/SSR and deterministic command fixtures. Not a browser, React
// concurrency test, service/permission certification or embedded-media check.
const webRoot = path.resolve(import.meta.dirname, '..')
const source = file => readFileSync(path.join(webRoot, 'src', file), 'utf8')
const noop = () => {}
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const report = (patch = {}) => ({
  evaluation_id: 'r1', overall_score: 8, pass_fail: true, created_at: '2026-01-01',
  judge_name: 'First judge', judge_id: 'j1', evaluation_depth: 'detailed',
  visual_evidence: [{ rubric_id: 'proof', rubric_name: 'Proof', score: 8, judge_specific_take: 'Traceable proof', criterion_scores: { sources: 0 } }],
  ...patch,
})
const branch = (patch = {}) => ({
  branch_id: 'v1', branch_name: 'Revision one', branch_order: 1, created_at: '2026-01-01',
  status: 'completed', file_url: 'https://fixture.invalid/pitch.pdf', content_type: 'pdf',
  requested_evaluation_mode: 'ai', latest_report: report(), reports: [report()], ...patch,
})
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'actions', 'metadata', 'action', 'eyebrow'].flatMap(key => nodes(value.props[key]))]
}
function text(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(text).join('')
  if (React.isValidElement(value)) return text(value.props.children)
  return String(value)
}
const click = (value, label) => {
  const node = nodes(value).find(node => typeof node.props.onClick === 'function' && text(node) === label)
  assert.ok(node, 'Missing action: ' + label)
  node.props.onClick()
  return node
}
const reading = loadWebSource('components/submissions/submission-reading-header.tsx')
const heading = loadWebSource('components/submissions/report-page-header.tsx')
const detail = loadWebSource('components/submissions/submission-detail.tsx')
const shared = loadWebSource('components/submissions/submission-report-workspace.tsx')
const evaluation = loadWebSource('components/evaluation/evaluation-results-view.tsx')
const profile = loadWebSource('components/evaluation/judge-profile-dialog.tsx')
const teamHeaders = loadWebSource('components/submissions/team-submission-headers.tsx')
const adminHeader = loadWebSource('components/admin/results/admin-results-header.tsx')
const headerProps = (patch = {}) => ({
  title: 'A precise submission', backHref: '/user/submissions', backLabel: 'Submissions',
  branch: branch(), reportModeLabel: 'Detailed', teamLabel: 'Independent', runningBranchId: null,
  onNewVersion: noop, onMaterial: noop, onVersions: noop, onRawData: noop, onExport: noop, onEvaluation: noop, ...patch,
})
function teamController(patch = {}) {
  return {
    submission: { title: 'Team pitch', track: 'Research', team_context: { name: 'Team' } },
    selectedBranch: branch(), selectedReport: report(), summary: { fileCount: 1, totalReportCount: 1, best: branch() },
    versionSummary: { averageScore: 8, passPercent: '100%', reportCount: 1 },
    runningBranchId: null, removingBranchId: null, setShowAddBranch: noop, setShowDeckPanel: noop,
    setShowBranchesPanel: noop, setShowRawData: noop, setShowEvaluationPanel: noop, setShowExport: noop, handleRemoveVersion: noop,
    ...patch,
  }
}
const adminProps = (patch = {}) => ({
  deck: { status: 'completed' }, selectedBranch: branch(), evaluations: [report()], reEvaluating: false,
  deckTitle: 'Admin pitch', teamName: 'Team', selectedVersionName: 'Revision one', selectedReportModeLabel: 'Detailed',
  openAddVersionModal: noop, setShowDeckPanel: noop, setShowVersionsPanel: noop, setShowRawData: noop,
  setShowExport: noop, openReEvaluationModal: noop, ...patch,
})

test('reading heading owns one h1, semantic back link and no nested main/button links', () => {
  const html = render(heading.ReportPageHeader, { title: 'Pitch <title>', backHref: '/back', backLabel: 'Back', description: 'Context' })
  assert.equal((html.match(/<h1 /g) || []).length, 1)
  assert.match(html, /Pitch &lt;title&gt;/)
  assert.match(html, /<a[^>]*href="\/back"/)
  assert.match(html, /trieval-page-header/)
  assert.doesNotMatch(html, /<main|<a[^>]*><button|<button[^>]*><a/)
})

for (const [status, token] of [['completed', 'success-surface'], ['failed', 'danger-surface'], ['evaluating', 'warning'], ['assigned', 'warning'], ['uploaded', 'muted']]) {
  test('submission status uses semantic tone without changing raw label: ' + status, () => {
    const html = render(heading.SubmissionStateBadge, { status })
    assert.ok(html.includes('bg-' + token))
    assert.ok(html.endsWith('>' + status + '</span>'))
  })
}
test('personal formatted status remains distinct from standalone raw status', () => {
  const html = render(reading.SubmissionReadingHeader, headerProps({ branch: branch({ status: 'waiting_for_review' }), statusLabel: 'Waiting for review' }))
  assert.match(html, /Waiting for review/)
  assert.doesNotMatch(html, />waiting_for_review</)
})
test('reading actions are single, common controls with no mobile-only hidden copy', () => {
  const value = reading.SubmissionReadingHeader(headerProps())
  const html = render(reading.SubmissionReadingHeader, headerProps())
  for (const label of ['New version', 'Material', 'Revision one', 'Raw data', 'Export', 'Re-evaluate']) {
    assert.equal(nodes(value).filter(node => typeof node.props.onClick === 'function' && text(node) === label).length, 1, label)
  }
  assert.doesNotMatch(html, /md:hidden|hidden[^"]*md:flex|<details|More/)
  assert.equal((html.match(/data-slot="button"/g) || []).length, 7)
})
test('reading callbacks remain view-only and call each owner exactly once', () => {
  const calls = []
  const props = headerProps(Object.fromEntries(['onNewVersion', 'onMaterial', 'onVersions', 'onRawData', 'onExport', 'onEvaluation'].map(key => [key, () => calls.push(key)])))
  const value = reading.SubmissionReadingHeader(props)
  for (const label of ['New version', 'Material', 'Revision one', 'Raw data', 'Export', 'Re-evaluate']) click(value, label)
  assert.deepEqual(calls, ['onNewVersion', 'onMaterial', 'onVersions', 'onRawData', 'onExport', 'onEvaluation'])
})
test('no selected version disables material and does not invent report or evaluation actions', () => {
  const value = reading.SubmissionReadingHeader(headerProps({ branch: null }))
  const material = nodes(value).find(node => text(node) === 'Material' && node.props.onClick)
  assert.equal(material.props.disabled, true)
  const html = render(reading.SubmissionReadingHeader, headerProps({ branch: null }))
  assert.doesNotMatch(html, /Raw data|>Export<|Re-evaluate|Run evaluation/)
})
test('no reports hides raw/export but keeps initial evaluation action', () => {
  const html = render(reading.SubmissionReadingHeader, headerProps({ branch: branch({ reports: [], latest_report: null }) }))
  assert.match(html, /Run evaluation/)
  assert.doesNotMatch(html, /Raw data|>Export</)
})
test('human-only version keeps disabled awaiting state and never acquires an AI command', () => {
  const html = render(reading.SubmissionReadingHeader, headerProps({ branch: branch({ requested_evaluation_mode: 'human' }) }))
  assert.match(html, /<button[^>]*disabled=""[^>]*>Awaiting human review<\/button>/)
  assert.doesNotMatch(html, /Run evaluation|Re-evaluate/)
})
for (const [name, patch, running] of [['starting', {}, 'v1'], ['evaluating', { status: 'evaluating' }, null]]) {
  test('reading evaluation is disabled while ' + name, () => {
    const value = reading.SubmissionReadingHeader(headerProps({ branch: branch(patch), runningBranchId: running }))
    const action = nodes(value).find(node => typeof node.props.onClick === 'function' && text(node) === (name === 'starting' ? 'Starting' : 'Re-evaluate'))
    assert.ok(action)
    assert.equal(action.props.disabled, true)
  })
}
test('video source label follows existing hosted-video detection', () => {
  const html = render(reading.SubmissionReadingHeader, headerProps({ branch: branch({ file_url: 'https://youtu.be/abcdefghijk' }) }))
  assert.match(html, />Video<\/button>/)
})
for (const canManageSubmission of [false, true]) {
  test('scoped actions retain manager boundary with one responsive view: ' + canManageSubmission, () => {
    const html = render(teamHeaders.ScopedTeamSubmissionHeader, { controller: teamController(), backHref: '/user/teams/c/submissions', canManageSubmission })
    for (const label of ['New version', 'Remove version', 'Re-evaluate', 'Export']) assert.equal(html.includes(label), canManageSubmission, label)
    assert.match(html, />Versions<\/button>/)
    assert.doesNotMatch(html, /Raw data|md:hidden|hidden md:flex/)
    assert.equal((html.match(/<h1 /g) || []).length, 1)
  })
}
test('scoped removal stays disabled while removing/evaluating, without a new permission grant', () => {
  for (const patch of [{ removingBranchId: 'v1' }, { selectedBranch: branch({ status: 'evaluating' }) }]) {
    const value = teamHeaders.ScopedTeamSubmissionHeader({ controller: teamController(patch), backHref: '/back', canManageSubmission: true })
    const removal = nodes(value).find(node => node.props.variant === 'destructive')
    assert.equal(removal.props.disabled, true)
  }
})
test('standalone adapter keeps trimmed team fallback and exact flag/export callbacks', () => {
  const calls = []
  const controller = teamController({
    submission: { title: 'Standalone', team_context: { name: '   ' } },
    setShowDeckPanel: value => calls.push(['material', value]), setShowExport: value => calls.push(['export', value]),
  })
  const value = teamHeaders.StandaloneTeamSubmissionHeader({ controller, backHref: '/user/team-submissions' })
  assert.equal(value.props.teamLabel, 'Team: Independent')
  value.props.onMaterial(); value.props.onExport()
  assert.deepEqual(calls, [['material', true], ['export', true]])
})
for (const [status, count, expected] of [['completed', 1, true], ['evaluating', 1, false], ['uploaded', 0, false]]) {
  test('admin re-evaluation visibility retains count/status policy: ' + status, () => {
    const html = render(adminHeader.AdminResultsHeader, adminProps({ deck: { status }, evaluations: count ? [report()] : [] }))
    assert.equal(html.includes('Re-evaluate'), expected)
    assert.equal(html.includes('Raw data'), count > 0)
    assert.equal((html.match(/<h1 /g) || []).length, 1)
  })
}
test('admin export/open/re-evaluation commands remain at their owner with busy state', () => {
  const calls = []
  const value = adminHeader.AdminResultsHeader(adminProps({ reEvaluating: true, setShowExport: value => calls.push(['export', value]), setShowRawData: value => calls.push(value) }))
  click(value, 'Export'); click(value, 'Raw data')
  const rerun = nodes(value).find(node => text(node) === 'Re-evaluating' && node.props.onClick)
  assert.equal(rerun.props.disabled, true)
  assert.deepEqual(calls, [['export', true], true])
})

test('report and rubric selectors expose ordinary pressed buttons, not incomplete ARIA tabs', () => {
  const html = render(evaluation.EvaluationResultsView, { reports: [report(), report({ evaluation_id: 'r2', judge_name: 'Second judge' })], selectedReportId: 'r2' })
  assert.match(html, /role="group" aria-label="Judge reports"/)
  assert.match(html, /role="group" aria-label="Report rubrics"/)
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 2)
  assert.match(html, /aria-pressed="false"/)
  assert.doesNotMatch(html, /role="tab|76vw|calc\(\(100%|snap-x/)
  assert.match(html, /@container/)
  assert.match(html, /@xl:grid-cols-2 @4xl:grid-cols-3/)
})
test('report selection delegates identity, updates internal choice and falls back on removal', async () => {
  const calls = []
  const first = report(), second = report({ evaluation_id: 'r2', judge_name: 'Second judge', visual_evidence: [{ rubric_id: 'risk', rubric_name: 'Risk', score: 0 }] })
  const fixture = hookCommandFixture('components/evaluation/evaluation-results-view.tsx', 'EvaluationResultsView', { reports: [first, second], onReportSelect: id => calls.push(id) })
  let value = await fixture.settle()
  let pills = nodes(value).filter(node => node.type.name === 'ResultPill')
  pills[1].props.onClick()
  value = await fixture.settle()
  assert.deepEqual(calls, ['r2'])
  assert.equal(nodes(value).find(node => node.type.name === 'RubricDetail').props.rubric.id, 'risk')
  value = await fixture.settle({ reports: [first], onReportSelect: id => calls.push(id) })
  pills = nodes(value).filter(node => node.type.name === 'ResultPill')
  assert.equal(pills[0].props.active, true)
  assert.equal(nodes(value).find(node => node.type.name === 'RubricDetail').props.rubric.id, 'proof')
  fixture.unmount()
})
test('rubric selection changes only local rubric, without a report/job callback', async () => {
  const calls = []
  const valueReport = report({ visual_evidence: [{ rubric_id: 'proof', rubric_name: 'Proof', score: 8 }, { rubric_id: 'risk', rubric_name: 'Risk', score: 0 }] })
  const fixture = hookCommandFixture('components/evaluation/evaluation-results-view.tsx', 'EvaluationResultsView', { reports: [valueReport], onReportSelect: id => calls.push(id) })
  let value = await fixture.settle()
  nodes(value).find(node => node.type.name === 'RubricCard' && node.props.rubric.id === 'risk').props.onClick()
  value = await fixture.settle()
  assert.equal(nodes(value).find(node => node.type.name === 'RubricDetail').props.rubric.id, 'risk')
  assert.deepEqual(calls, [])
  fixture.unmount()
})
test('controlled report identity overrides internal choice and invalid identity falls back', () => {
  const reports = [report(), report({ evaluation_id: 'r2', judge_name: 'Second judge' })]
  const fixture = hookCommandFixture('components/evaluation/evaluation-results-view.tsx', 'EvaluationResultsView', { reports, selectedReportId: 'r2' })
  let value = fixture.render()
  assert.equal(nodes(value).find(node => node.type.name === 'CompactJudgeSummary').props.report.evaluation_id, 'r2')
  value = fixture.render({ reports, selectedReportId: 'missing' })
  assert.equal(nodes(value).find(node => node.type.name === 'CompactJudgeSummary').props.report.evaluation_id, 'r1')
  fixture.unmount()
})
test('comparison uses a native all-width disclosure and a named keyboard-scrollable semantic matrix', () => {
  const html = render(evaluation.EvaluationResultsView, { reports: [report()] })
  assert.match(html, /<details[^>]*><summary[^>]*>Compare all judges<\/summary>/)
  assert.doesNotMatch(html, /class="hidden 2xl:block"><section/)
  assert.match(html, /role="region" aria-label="Judge score matrix" tabindex="0"/)
  assert.match(html, /<caption[^>]*>Rubric scores by judge, with raw averages and spread<\/caption>/)
  assert.match(html, /<th scope="col"/)
  assert.match(html, /<th scope="row"/)
})
test('matrix retains first rubric identity, missing-score display and raw mixed-scale average/spread', () => {
  const html = render(evaluation.EvaluationResultsView, { reports: [
    report({ overall_score: 0, visual_evidence: [{ rubric_id: 'proof', rubric_name: 'First proof name', score: 0 }] }),
    report({ evaluation_id: 'r2', overall_score: 80, visual_evidence: [{ rubric_id: 'proof', rubric_name: 'Ignored later name', score: 80 }, { rubric_id: 'risk', rubric_name: 'Risk', score: null }] }),
  ] })
  const table = html.match(/<table[\s\S]*?<\/table>/)[0]
  assert.match(table, /First proof name/)
  assert.doesNotMatch(table, /Ignored later name/)
  assert.match(table, /0\.0\/10/)
  assert.match(table, /40\.0/)
  assert.match(table, /80\.0/)
  assert.match(table, /No recommendation/)
  assert.match(table, />-<\//)
})
test('all five report summary metrics remain visible in the base markup', () => {
  const html = render(evaluation.EvaluationResultsView, { reports: [report()] })
  for (const label of ['Report', 'Judges', 'Avg', 'Pass', 'Rubrics']) assert.ok(html.includes('>' + label + '</div>'))
  const src = source('components/evaluation/evaluation-results-view.tsx')
  assert.doesNotMatch(src, /index === 0.*hidden sm:block/)
})
test('genuinely empty reports and absent rubric breakdown have explicit interior states', () => {
  const empty = render(evaluation.EvaluationResultsView, { reports: [] })
  assert.match(empty, /data-state="empty"/)
  assert.match(empty, /No evaluations have been generated yet/)
  const noRubrics = render(evaluation.EvaluationResultsView, { reports: [report({ visual_evidence: [], criterion_scores: {} })] })
  assert.match(noRubrics, /No rubric breakdown was returned for this report/)
  assert.doesNotMatch(noRubrics, /Compare all judges/)
  assert.doesNotMatch(empty + noRubrics, /<h1|<main/)
})
test('version without reports retains version/status context and original empty report message', () => {
  const html = render(shared.ReportWorkspace, { branch: branch({ reports: [], latest_report: null }), selectedReport: null, selectedReportId: null, onReportSelect: noop })
  for (const value of ['Revision one', 'Report ready', 'No evaluations have been run for this version']) assert.ok(html.includes(value), value)
  assert.match(html, /data-state="empty"/)
})
test('score ring keeps dynamic scales and clamped arcs while making zero/unknown explicit', () => {
  const html = render(evaluation.EvaluationResultsView, { reports: [report({ overall_score: 0, visual_evidence: [{ rubric_id: 'proof', rubric_name: 'Proof', score: null }] })] })
  const src = source('components/evaluation/evaluation-results-view.tsx')
  assert.match(html, /aria-label="Score 0.0 out of 10"/)
  assert.match(html, /aria-label="Score unavailable"/)
  assert.match(html, /conic-gradient\(var\(--primary\) 0deg 0deg/)
  assert.match(src, /size="size-\[42px\]"/)
  assert.match(src, /const showCaption = size === 'size-32' \|\| size === 'size-36'/)
  assert.doesNotMatch(src, /size="size-10"/)
  assert.doesNotMatch(src, /size="size-\[42px\]" caption/)
})
test('judge-owned sub-score bars remain visible and expand at wide breakpoints', () => {
  const src = source('components/evaluation/evaluation-results-view.tsx')
  assert.match(src, /grid-cols-\[minmax\(0,1fr\)_5rem_2rem\]/)
  assert.match(src, /xl:grid-cols-\[minmax\(0,1fr\)_7rem_2rem\]/)
  assert.match(src, /h-1\.5 overflow-hidden rounded-full bg-border/)
  assert.doesNotMatch(src, /grid-cols-\[minmax\(0,1fr\)_4rem_2rem\]/)
})
test('judge profile uses common native dialog and retains existing omitted-zero experience and vote fallback', () => {
  const html = render(profile.JudgeProfileDialog, { report: report({ judge_title: null, assignment_type: 'human', judge_years_in_vc: 0, recommend_vote: null, pass_fail: false }), index: 0, onClose: noop })
  assert.match(html, /<dialog[^>]*aria-modal="true"[^>]*aria-label="Judge profile"/)
  assert.doesNotMatch(html, /<div[^>]*role="dialog"| open=|Experience/)
  for (const value of ['Human reviewer', 'Not recommended', 'Vote', '>No</dd>', 'Close judge profile']) assert.ok(html.includes(value))
  assert.match(html, /<dl/)
})
test('profile open/close is local and does not select or rerun a report', async () => {
  const calls = []
  const fixture = hookCommandFixture('components/evaluation/evaluation-results-view.tsx', 'EvaluationResultsView', { reports: [report()], onReportSelect: id => calls.push(id) })
  let value = await fixture.settle()
  nodes(value).find(node => node.type.name === 'CompactJudgeSummary').props.onOpenProfile()
  value = await fixture.settle()
  const dialog = nodes(value).find(node => node.type.name === 'JudgeProfileDialog')
  assert.equal(dialog.props.report.evaluation_id, 'r1')
  dialog.props.onClose()
  assert.ok(!nodes(await fixture.settle()).some(node => node.type.name === 'JudgeProfileDialog'))
  assert.deepEqual(calls, [])
  fixture.unmount()
})
test('Jev panel judge lines open a judge profile and the comparison without selecting a report', async () => {
  const calls = []
  const raw = { report_contract_version: 'judge-owned-pitch-report-jev-questions-v1', aggregation: 'none', lens: 'Vision', points: { strengths: [], concerns: [] } }
  const reports = [report({ raw_response: raw }), report({ evaluation_id: 'r2', judge_name: 'Second judge', raw_response: raw })]
  const panelSummary = { verdict: 'Promising', panelScore: 6.8, backers: 1, judges: 2, headline: 'A clear deck.', strengths: [], concerns: [], moreFixes: [] }
  const fixture = hookCommandFixture('components/evaluation/evaluation-results-view.tsx', 'EvaluationResultsView', { reports, panelSummary, onReportSelect: id => calls.push(id) })
  let value = await fixture.settle()
  const view = nodes(value).find(node => node.type.name === 'PanelReport')
  assert.equal(view.props.summary, panelSummary)
  view.props.onOpenProfile('r2')
  value = await fixture.settle()
  assert.equal(nodes(value).find(node => node.type.name === 'JudgeProfileDialog').props.report.evaluation_id, 'r2')
  nodes(value).find(node => node.type.name === 'JudgeProfileDialog').props.onClose()
  value = await fixture.settle()
  assert.ok(!nodes(value).some(node => node.type.name === 'JudgeProfileDialog'))
  nodes(value).find(node => node.type.name === 'PanelReport').props.onCompare()
  value = await fixture.settle()
  assert.match(nodes(value).find(node => node.type.name === 'JudgeComparisonDialog').props.note, /panel score is the mean/)
  assert.deepEqual(calls, [])
  fixture.unmount()
})
test('version rail selects identities with independent removal controls and busy guards', () => {
  const calls = [], versions = [branch(), branch({ branch_id: 'v2', status: 'evaluating', latest_report: null, reports: [] })]
  const value = shared.BranchRail({ branches: versions, selectedBranchId: 'v1', onSelect: id => calls.push(['select', id]), onRemove: value => calls.push(['remove', value.branch_id]), removingBranchId: 'v1' })
  const buttons = nodes(value).filter(node => typeof node.props.onClick === 'function')
  buttons[0].props.onClick(); buttons[2].props.onClick()
  assert.deepEqual(calls, [['select', 'v1'], ['select', 'v2']])
  assert.equal(buttons[0].props['aria-pressed'], true)
  assert.equal(buttons[2].props['aria-pressed'], false)
  assert.equal(buttons[1].props.disabled, true)
  assert.equal(buttons[3].props.disabled, true)
  const html = render(shared.BranchRail, { branches: versions, selectedBranchId: 'v1', onSelect: noop, onRemove: noop })
  assert.match(html, /aria-label="Submission versions"/)
  let depth = 0
  for (const tag of html.match(/<\/?button\b[^>]*>/g) || []) {
    depth += tag.startsWith('</') ? -1 : 1
    assert.ok(depth === 0 || depth === 1, 'Nested button')
  }
  assert.equal(depth, 0)
})
test('version removal callback receives the original branch, not just an identity', () => {
  const selected = branch(), calls = []
  const value = shared.BranchRail({ branches: [selected], selectedBranchId: null, onSelect: noop, onRemove: b => calls.push(b) })
  nodes(value).find(node => node.props['aria-label'] === 'Remove Revision one').props.onClick()
  assert.equal(calls[0], selected)
})
test('empty version rail and locked progress modal use explicit states and retain dismissal policy', () => {
  assert.match(render(shared.BranchRail, { branches: [], selectedBranchId: null, onSelect: noop }), /data-state="empty"/)
  const html = render(detail.SubmissionDetailModal, { title: 'Evaluation progress', onClose: noop, dismissible: false, children: 'Running' })
  assert.match(html, /aria-label="Evaluation progress"/)
  assert.doesNotMatch(html, /aria-label="Close"/)
  assert.match(render(detail.SubmissionDetailDrawer, { title: 'Versions', onClose: noop, children: 'Rows' }), /aria-label="Close Versions"/)
})
test('compatibility pill selector exposes its group and calls its owner without a fake tab role', () => {
  const calls = [], props = { label: 'Reviewer history', items: [{ id: 'one', label: 'One', active: true, onClick: () => calls.push('one') }, { id: 'two', label: 'Two', onClick: () => calls.push('two') }] }
  click(detail.SubmissionDetailPillSelector(props), 'Two')
  assert.deepEqual(calls, ['two'])
  const html = render(detail.SubmissionDetailPillSelector, props)
  assert.match(html, /aria-label="Reviewer history"/)
  assert.match(html, /aria-pressed="true"/)
  assert.match(html, /aria-pressed="false"/)
  assert.doesNotMatch(html, /role="tab/)
})
test('raw data retains its original schema and clipboard bytes, independent of presentation', async t => {
  let copied
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async value => { copied = value } } } })
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'navigator', previous); else delete globalThis.navigator })
  const version = branch({ source_type: 'upload', request_notes: 'Context' }), selected = report()
  const modal = shared.SubmissionRawDataModal({ title: 'Pitch', branch: version, selectedReport: selected, onClose: noop })
  click(modal.type(modal.props), 'Copy')
  assert.equal(copied, JSON.stringify({ submission: { title: 'Pitch', selected_version: version.branch_name, status: version.status, file_url: version.file_url, content_type: version.content_type, source_type: version.source_type, requested_evaluation_mode: version.requested_evaluation_mode, request_notes: version.request_notes }, selected_report: selected, reports: version.reports }, null, 2))
})

function previewFixture(t, version, reply) {
  const requests = [], created = [], revoked = []
  const oldFetch = globalThis.fetch, oldCreate = URL.createObjectURL, oldRevoke = URL.revokeObjectURL
  globalThis.fetch = async (url, init) => { requests.push({ url, init }); return reply(url, init) }
  URL.createObjectURL = blob => { created.push(blob); return 'blob:fixture-' + created.length }
  URL.revokeObjectURL = url => revoked.push(url)
  const fixture = hookCommandFixture('components/submissions/submission-report-workspace.tsx', 'DeckModal', { branch: version, onClose: noop })
  t.after(() => { fixture.unmount(); globalThis.fetch = oldFetch; URL.createObjectURL = oldCreate; URL.revokeObjectURL = oldRevoke })
  return { ...fixture, requests, created, revoked }
}
for (const [kind, url, element] of [['pdf', 'pitch.pdf', 'iframe'], ['image', 'photo.png', 'img'], ['video', 'pitch.mp4', 'source']]) {
  test('source preview preserves ' + kind + ' type, CORS credentials policy and URL cleanup', async t => {
    const version = branch({ content_type: kind, file_url: 'https://fixture.invalid/' + url })
    const bytes = new Blob(['source bytes'])
    const fixture = previewFixture(t, version, async () => ({ ok: true, blob: async () => bytes }))
    const value = await fixture.settle()
    assert.equal(fixture.requests[0].url, version.file_url)
    assert.equal(fixture.requests[0].init.credentials, 'omit')
    assert.equal(fixture.requests[0].init.mode, 'cors')
    const media = nodes(value).find(node => node.type === element)
    assert.ok(media.props.src.startsWith('blob:fixture-1'))
    assert.equal(fixture.created[0], bytes)
    fixture.unmount()
    assert.equal(fixture.requests[0].init.signal.aborted, true)
    assert.deepEqual(fixture.revoked, ['blob:fixture-1'])
  })
}
for (const [name, file_url] of [['YouTube', 'https://youtu.be/abcdefghijk'], ['Loom', 'https://www.loom.com/share/fixture123'], ['Vimeo', 'https://vimeo.com/123456']]) {
  test('hosted ' + name + ' embeds do not fetch blobs or introduce download commands', async t => {
    const fixture = previewFixture(t, branch({ file_url, content_type: 'video' }), async () => { throw new Error('Unexpected fetch') })
    const value = await fixture.settle()
    assert.deepEqual(fixture.requests, [])
    assert.ok(nodes(value).some(node => node.type === 'iframe'))
    assert.ok(!nodes(value).some(node => text(node) === 'Download' && node.props.asChild))
  })
}
test('missing source does not perform I/O and exposes original unavailable copy', async t => {
  const fixture = previewFixture(t, null, async () => { throw new Error('Unexpected fetch') })
  const html = renderToStaticMarkup(await fixture.settle())
  assert.deepEqual(fixture.requests, [])
  assert.match(html, /No pdf is attached/)
  assert.doesNotMatch(html, /href=/)
})
test('failed source fetch announces the fallback and retains original URL/open/download', async t => {
  const fixture = previewFixture(t, branch(), async () => ({ ok: false, status: 403 }))
  const value = await fixture.settle()
  const html = renderToStaticMarkup(value)
  assert.match(html, /role="status"/)
  assert.match(html, /embedded preview is unavailable/)
  assert.match(html, /Preview unavailable/)
  assert.ok(!nodes(value).some(node => node.type === 'iframe'))
  // Open, download and the fallback "Open material" link go through MaterialLink,
  // which signs private deck files when clicked.
  assert.equal(nodes(value).filter(node => node.props?.fileUrl === branch().file_url).length, 3)
  assert.deepEqual(fixture.created, [])
})
test('closing during blob consumption cannot create a leaked URL or update preview', async t => {
  let resolveBlob
  const fixture = previewFixture(t, branch(), async () => ({ ok: true, blob: () => new Promise(resolve => { resolveBlob = resolve }) }))
  const loading = await fixture.settle()
  assert.match(renderToStaticMarkup(loading), /Loading pdf preview/)
  fixture.unmount()
  resolveBlob(new Blob(['late']))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(fixture.created, [])
  assert.deepEqual(fixture.revoked, [])
})
test('replacing a source aborts the previous blob response and previews only the new source', async t => {
  let resolveOld
  const fixture = previewFixture(t, branch(), async url => ({ ok: true, blob: url.endsWith('pitch.pdf') ? () => new Promise(resolve => { resolveOld = resolve }) : async () => new Blob(['new']) }))
  await fixture.settle()
  let value = await fixture.settle({ branch: branch({ branch_id: 'v2', file_url: 'https://fixture.invalid/new.pdf' }), onClose: noop })
  resolveOld(new Blob(['old']))
  value = await fixture.settle()
  assert.equal(fixture.requests[0].init.signal.aborted, true)
  assert.equal(fixture.created.length, 1)
  assert.equal(nodes(value).find(node => node.type === 'iframe').props.src, 'blob:fixture-1#view=FitH&toolbar=0&navpanes=0')
})

test('reading views retain owned transports and contain no auth, storage or provider commands', () => {
  for (const file of ['components/submissions/report-page-header.tsx', 'components/submissions/submission-reading-header.tsx', 'components/submissions/team-submission-headers.tsx', 'components/admin/results/admin-results-header.tsx', 'components/evaluation/evaluation-results-view.tsx', 'components/evaluation/judge-profile-dialog.tsx']) {
    assert.doesNotMatch(source(file), /authFetch|supabase|\.storage|fetch\(|useRequireRole|useRouter|setInterval|\/api\//, file)
  }
})
test('all four detail routes adopt shared frames/headers without changing their role adapters', () => {
  const personal = source('app/user/submissions/[id]/page.tsx')
  assert.match(personal, /<PageFrame width="wide">/)
  assert.match(personal, /<SubmissionReadingHeader/)
  assert.match(personal, /<PageState kind="unavailable"/)
  for (const file of ['components/admin/results/admin-results-screen.tsx', 'components/submissions/team-submission-detail-screen.tsx']) {
    assert.match(source(file), /<PageFrame width="wide">/)
    assert.match(source(file), /<PageState kind="unavailable"/)
  }
  const standalone = source('app/user/team-submissions/[deckId]/page.tsx')
  const scoped = source('app/user/teams/[id]/submissions/[deckId]/page.tsx')
  assert.match(standalone, /\['user', 'team_admin', 'admin', 'super_admin'\]/)
  assert.match(scoped, /\['user', 'entrepreneur', 'evaluator', 'team_admin', 'admin', 'super_admin'\]/)
  assert.match(source('app/admin/decks/[id]/results/page.tsx'), /\['super_admin'\]/)
})
test('outline badges now use existing global semantic colors, not a second palette', () => {
  const { Badge } = loadWebSource('components/ui/badge.tsx')
  const html = render(Badge, { variant: 'outline', children: 'Version' })
  assert.match(html, /border-border bg-card text-card-foreground/)
  assert.doesNotMatch(html, /bg-white|text-\[#/)
})
test('installed Tailwind generates the actual report container grids and semantic controls', async () => {
  const compiler = await compile(source('app/globals.css'), {
    base: path.join(webRoot, 'src/app'),
    loadStylesheet: async (id, base) => {
      let file
      if (id.startsWith('.')) file = path.resolve(base, id)
      else if (id === 'tailwindcss') file = path.join(webRoot, 'node_modules/tailwindcss/index.css')
      else if (id === 'tw-animate-css') {
        const directory = path.join(webRoot, 'node_modules/tw-animate-css')
        file = path.resolve(directory, JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8')).exports['.'].style)
      } else throw new Error('Unexpected stylesheet dependency: ' + id)
      return { path: file, base: path.dirname(file), content: readFileSync(file, 'utf8') }
    },
  })
  const built = compiler.build(['@container', '@xl:grid-cols-2', '@3xl:grid-cols-3', '@4xl:grid-cols-3', '@4xl:grid-cols-[minmax(0,1fr)_minmax(0,280px)]', '@5xl:grid-cols-4', 'bg-success-surface', 'border-primary', 'rounded-[var(--radius-card)]', 'focus-visible:ring-ring'])
  assert.match(built, /container-type: inline-size/)
  for (const width of ['36rem', '48rem', '56rem', '64rem']) assert.ok(built.includes('@container (width >= ' + width + ')'), width)
  assert.ok(built.includes('grid-template-columns: minmax(0,1fr) minmax(0,280px)'))
  assert.doesNotMatch(built, /@apply\b|@import\b/)
})
