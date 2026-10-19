import fs from 'node:fs/promises'

const [
  port = '9227',
  url,
  outputPath,
  widthValue = '1440',
  heightValue = '900',
  hoverSelector = '',
  densityValue = '1',
  clickSelector = '',
  authFixture = '',
] = process.argv.slice(2)

if (!url || !outputPath) {
  throw new Error('Usage: node visual-qa-capture.mjs <debug-port> <url> <output-path> [width] [height] [hover-selector]')
}

const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
const target = targets.find((item) => item.type === 'page')
if (!target) throw new Error('No Chromium page target found')

const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})

let nextId = 1
const pending = new Map()
const consoleErrors = []
const pausedRequests = []

socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.method === 'Fetch.requestPaused') {
    const requestUrl = new URL(message.params.request.url)
    pausedRequests.push(`${message.params.request.method} ${requestUrl.pathname}${requestUrl.search}`)
    const requestHeaders = message.params.request.headers
    const headers = [
      { name: 'content-type', value: 'application/json' },
      { name: 'access-control-allow-origin', value: requestHeaders.Origin || requestHeaders.origin || '*' },
      { name: 'access-control-allow-credentials', value: 'true' },
      { name: 'access-control-allow-headers', value: requestHeaders['Access-Control-Request-Headers'] || requestHeaders['access-control-request-headers'] || 'authorization, apikey, content-profile, x-client-info, x-supabase-api-version' },
      { name: 'access-control-allow-methods', value: 'GET, HEAD, OPTIONS' },
      { name: 'access-control-expose-headers', value: 'content-range' },
    ]
    if (requestUrl.hostname === 'example.invalid' && requestUrl.pathname === '/review-preview') {
      const preview = `<!doctype html><style>*{box-sizing:border-box}body{margin:0;background:#f4f5f1;display:grid;place-items:center;height:100vh;font:600 16px Arial;color:#111}main{width:88%;max-width:508px;background:#fff;border-radius:16px;padding:42px 46px;box-shadow:0 18px 42px rgba(0,0,0,.06)}small{color:#8a8e86}h1{font-size:30px;margin:17px 0 28px}i{display:block;height:12px;background:#e8ebe5;border-radius:99px;margin:13px 0}i:nth-of-type(2){width:78%}i:nth-of-type(3){width:60%}</style><main><small>Page 4</small><h1>How BlossomTech works</h1><i></i><i></i><i></i></main>`
      void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/html' }], body: Buffer.from(preview).toString('base64') })
      return
    }
    const now = new Date().toISOString()
    const submission = (id, title, status, score, offset) => ({
      submission_id: id,
      title,
      track: 'Pitch deck',
      latest_status: status,
      latest_score: score,
      updated_at: new Date(Date.now() - offset * 86_400_000).toISOString(),
      branches: [{ branch_id: `${id}-v1`, branch_name: 'Initial version', branch_order: 1, status, latest_score: score, created_at: now }],
      team_context: null,
    })
    const rubricNames = [
      ['investor_readiness', 'Investor Readiness'],
      ['evidence_traction', 'Evidence & Traction'],
      ['narrative_emotion', 'Narrative & Emotion'],
      ['risk_execution', 'Risk & Execution'],
      ['visual_deck_quality', 'Visual Deck Quality'],
    ]
    const judgeReport = (id, name, title, score, rubricScores) => ({
      evaluation_id: id,
      overall_score: score,
      pass_fail: score >= 7,
      recommend_vote: score >= 7 ? 'Y' : 'N',
      created_at: now,
      assignment_type: 'ai',
      evaluation_depth: 'detailed',
      judge_name: name,
      judge_id: id,
      judge_title: title,
      judge_firm: 'Independent',
      judge_expertise: 'Seed-stage company assessment',
      judge_personality: 'Visionary, creative, aggressive, willing to accept early incompleteness when upside is credible',
      feedback_pros: 'Market scale: Segment, target customer, beachhead sectors, and sizing logic are explicit.',
      feedback_cons: 'No fundraising ask is stated.',
      feedback_recommendations: 'Provide stronger evidence for Market scale: Segment, target customer, beachhead sectors, and sizing logic are explicit, but the sizing is not clearly attributed to a specific dated source or accompanied by sensitivity analysis.',
      comments: 'This report contains category-specific judge opinions. No judge-level or panel-level overall score is published.',
      raw_response: { pipeline: 'judge_owned_shared_evidence', report_contract_version: 'judge-owned-pitch-report-v1' },
      visual_evidence: rubricNames.map(([rubric_id, rubric_name], index) => ({
        rubric_id,
        rubric_name,
        score: rubricScores[index],
        recommendation: rubricScores[index] >= 7 ? 'yes' : 'borderline',
        strengths: ['Market scale: Segment, target customer, beachhead sectors, and sizing logic are explicit.'],
        concerns: ['No fundraising ask is stated.'],
        recommendations: ['Provide stronger evidence for Market scale with a dated source and sensitivity analysis.'],
        judge_specific_take: `${name} gives ${rubricScores[index].toFixed(1)}/10. The underlying evidence remains identical for every judge.`,
        visual_grounding: 'The submission identifies a clear problem and customer segment.',
        criterion_scores: { market_scale: 5.5, fundraising_ask: 1, business_model: 5.5, moat_competition: 5.5, team_execution: 5.5, traction_validation: 5.5 },
        criterion_reasoning: { market_scale: 'Sizing logic is explicit but needs a dated source.' },
        slide_references: [{ slide_number: 12 }, { slide_number: 13 }, { slide_number: 7 }, { slide_number: 8 }],
      })),
    })
    const reportFixture = [
      judgeReport('maya', 'Maya', 'Early-stage vision investor', 5.9, [5.5, 8.7, 8.5, 4.7, 2.2]),
      judgeReport('daniel', 'Daniel', 'Financial risk reviewer', 3.3, [3.3, 4.1, 3.8, 2.2, 3.1]),
      judgeReport('priya', 'Priya', 'Technical diligence partner', 4.3, [4.3, 6.1, 5.2, 3.8, 2.1]),
    ]
    const reviewDecks = [
      { deck_id: 'blossom-v1', version: 'before', branch_name: 'Version 1', branch_order: 1, status: 'evaluating', requested_evaluation_mode: 'human', request_notes: 'Please review the team, traction, and evidence carefully.', requested_at: now, created_at: now, file_url: 'https://example.invalid/blossom.pdf', teams: { team_name: 'BlossomTech seed deck' } },
      { deck_id: 'northwind-v1', version: 'before', branch_name: 'Version 1', branch_order: 1, status: 'assigned', requested_evaluation_mode: 'hybrid', request_notes: 'Focus on operational risk and defensibility.', requested_at: now, created_at: now, file_url: 'https://example.invalid/northwind.pdf', teams: { team_name: 'Northwind logistics pitch' } },
      { deck_id: 'tidepool-v1', version: 'before', branch_name: 'Version 1', branch_order: 1, status: 'completed', requested_evaluation_mode: 'human', request_notes: 'Assess the evidence behind the climate impact claims.', requested_at: now, created_at: now, file_url: 'https://example.invalid/tidepool.pdf', teams: { team_name: 'Tidepool climate data' } },
    ]
    const profileMetrics = [
      ['problem', 'Problem', 20], ['solution', 'Solution', 20], ['market', 'Market opportunity', 20],
      ['traction', 'Evidence & traction', 20], ['team', 'Team', 20],
    ].map(([id, name, weight], index) => ({ id, name, description: `Assess ${String(name).toLowerCase()} quality and supporting evidence.`, weight, order: index + 1, min_score: 1, max_score: 10, score_step: 0.1, subcriteria: [], score_anchors: [], calibration_examples: [], evidence_requirements: [] }))
    const profileJudges = ['Maya', 'Daniel', 'Priya'].map((name, index) => ({
      custom_judge_id: `custom-${index + 1}`, evaluation_profile_id: 'venture-pitch-review', source_judge_id: `system-${index + 1}`,
      name, role_label: ['Early-stage vision investor', 'Financial risk reviewer', 'Technical diligence partner'][index],
      title: ['Partner', 'Investment committee member', 'Technical partner'][index], firm: 'Independent', expertise: 'Seed-stage startups',
      personality: 'Evidence-led and direct', investment_strategy: 'Back clear, defensible opportunities', years_in_vc: 12,
      traits: { strictness: 3, risk_tolerance: 3, experience_level: 4, industry_focus: ['Startups'] }, authoring_mode: 'form', prompt_override: null, display_order: index,
    }))
    const teamDecks = [
      { deck_id: 'team-deck-1', cohort_id: 'managed-0', branch_name: 'Version 1', branch_order: 1, status: 'evaluating', content_type: 'pdf', source_type: 'upload', requested_evaluation_mode: 'hybrid', created_at: now, team_name: 'BlossomTech seed deck', average_score: null, evaluation_count: 0 },
      { deck_id: 'team-deck-2', cohort_id: 'managed-0', branch_name: 'Version 3', branch_order: 3, status: 'completed', content_type: 'pdf', source_type: 'upload', requested_evaluation_mode: 'ai', created_at: now, team_name: 'Kiln ceramics marketplace', average_score: 8.4, scale_max: 10, evaluation_count: 10 },
      { deck_id: 'team-deck-3', cohort_id: 'managed-0', branch_name: 'Version 2', branch_order: 2, status: 'completed', content_type: 'video', source_type: 'external_url', requested_evaluation_mode: 'human', created_at: now, team_name: 'Atlas health series A deck', average_score: 7.1, scale_max: 10, evaluation_count: 5 },
      { deck_id: 'team-deck-4', cohort_id: 'managed-0', branch_name: 'Version 1', branch_order: 1, status: 'assigned', content_type: 'pdf', source_type: 'upload', requested_evaluation_mode: 'hybrid', created_at: now, team_name: 'Northwind logistics pitch', average_score: null, evaluation_count: 0 },
      { deck_id: 'team-deck-5', cohort_id: 'managed-0', branch_name: 'Version 1', branch_order: 1, status: 'failed', content_type: 'image', source_type: 'upload', requested_evaluation_mode: 'ai', created_at: now, team_name: 'Tidepool climate data', average_score: null, evaluation_count: 0 },
    ]
    const teamAnalytics = {
      coverage: { reportLimit: 200, reportsReturned: 42, reportsAvailable: 42, reportsSampled: false, legacyLimit: 1000, legacyReturned: 0, legacyAvailable: 0, legacySampled: false, reviewerRows: 42, reviewerDetailsIncluded: true, scoresNormalized: false, snapshot: now },
      totalDecks: 24, totalJobs: 24, totalAssignments: 71, entrepreneurCount: 17, evaluatorCount: 6, totalReports: 42,
      averageScore: 7.1, scoreStdDev: 1.12, passRate: 61, recommendedRate: 64, scoreScaleMax: 10,
      scoreTrend: Array.from({ length: 8 }, (_, index) => ({ date: `2026-0${index + 1}-01`, avgScore: 5.1 + index * 0.35, reports: 4 + index })),
      scoreDistribution: [], criteriaPerformance: [], decisionBreakdown: [], evaluatorComparison: [],
      recentReports: [
        { report_id: 'team-report-0', deck_id: 'team-deck-1', team_name: 'Harbor fintech one-pager', average_score: 7.8, pass_rate: 78, decision: 'recommended', created_at: now },
        { report_id: 'team-report-1', deck_id: 'team-deck-2', team_name: 'Greenline energy demo', average_score: 6.9, pass_rate: 69, decision: 'recommended', created_at: now },
        { report_id: 'team-report-2', deck_id: 'team-deck-3', team_name: 'Kiln ceramics marketplace', average_score: 7.1, pass_rate: 71, decision: 'recommended', created_at: now },
        { report_id: 'team-report-3', deck_id: 'team-deck-4', team_name: 'Tidepool climate data', average_score: 8.2, pass_rate: 82, decision: 'recommended', created_at: now },
      ],
    }
    const payloadByPath = {
      '/rest/v1/profiles': [{
        user_id: 'visual-user', role: 'user', roles: ['user', 'team_admin', 'evaluator'], active_role: 'user',
        full_name: '[Your name]', organization: 'HKU Ventures', expertise: null, is_active: true,
      }],
      '/api/user/submissions': { data: [
        submission('abraham', 'Abraham Grace Agency', 'completed', 8.7, 0),
        submission('blossom', 'BlossomTech seed deck', 'completed', 8.4, 26),
        submission('northwind', 'Northwind logistics pitch', 'completed', 7.2, 57),
        submission('tidepool', 'Tidepool climate data', 'completed', 7.9, 89),
        submission('atlas', 'Atlas health series A deck', 'completed', 8.1, 120),
        submission('kiln', 'Kiln ceramics marketplace', 'completed', 9.1, 150),
      ] },
      '/api/user/submissions/abraham': {
        submission: { submission_id: 'abraham', title: 'Abraham Grace Agency', track: 'Pitch deck', created_at: now, team_context: null },
        branches: [{
          branch_id: 'abraham-v1', branch_name: 'Initial version', branch_notes: null, branch_order: 1,
          branch_created_from_deck_id: null, status: 'completed', file_url: 'https://example.invalid/abraham.pdf',
          cohort_id: null, content_type: 'pdf', source_type: 'upload', requested_evaluation_mode: 'ai', request_notes: null,
          created_at: now, latest_report: reportFixture[0], reports: reportFixture,
        }],
      },
      '/api/user/reviewers': { data: [] },
      '/api/decks': reviewDecks,
      '/api/admin/evaluators': { data: [
        { user_id: 'eval-maya', email: 'maya@example.com', full_name: 'Maya Chen' },
        { user_id: 'eval-daniel', email: 'daniel@example.com', full_name: 'Daniel Lee' },
      ] },
      '/api/admin/human-assignments': { data: [
        { assignment_id: 'assignment-1', deck_id: 'blossom-v1', panel_name: 'HKU panel', status: 'assigned', evaluator_user_id: 'eval-maya', assigned_at: now },
        { assignment_id: 'assignment-2', deck_id: 'blossom-v1', panel_name: 'HKU panel', status: 'submitted', evaluator_user_id: 'eval-daniel', assigned_at: now },
      ] },
      '/api/user/evaluation-profiles': {
        profiles: [{ profile_id: 'venture-pitch-review', name: 'Seed pitch deck', description: 'Structured seed-stage pitch review.', purpose: 'For pre-seed and seed decks', rubric_version_id: 'seed-rubric', prompt_version_id: 'seed-prompt', judge_selection: 'manual', default_system_judge_ids: [], default_custom_judge_ids: profileJudges.map(judge => judge.custom_judge_id), source_type: 'custom', is_default: true }],
        rubrics: [{ rubric_version_id: 'seed-rubric', name: 'Seed pitch rubric', description: 'Five weighted pitch criteria.', metrics: profileMetrics, rejection_reasons: ['Missing evidence', 'Unclear ask'] }],
        prompts: [{ prompt_version_id: 'seed-prompt', name: 'Seed pitch instructions', description: 'Shared evaluator instructions.', prompt_template: 'You are {{judge_name}}, serving as {{judge_title}}. Use {{judge_expertise}}, {{judge_personality}}, {{judge_investment_strategy}}, and {{judge_prompt}}. Apply {{guidance_prompt}} to {{criteria_list}} and {{deck_content}}. Return {{example_scores_json}}.', visual_prompt_template: 'Review all visible evidence.', guidance_prompt: 'Be specific and cite evidence.' }],
        systemJudges: ['Maya', 'Daniel', 'Priya', 'Elena', 'Marcus', 'Nora', 'Isaac', 'Sofia', 'Omar', 'Lina'].map((name, index) => ({
          judge_id: `system-${index + 1}`,
          name,
          role_label: ['Early-stage vision investor', 'Financial risk reviewer', 'Technical diligence partner', 'Design and story operator', 'Market adoption reviewer', 'Product-led growth reviewer', 'Enterprise sales operator', 'Impact and mission reviewer', 'Founder resilience reviewer', 'Data and metrics reviewer'][index],
          title: 'Partner', firm: 'Independent', expertise: 'Seed-stage startups', personality: 'Evidence-led and direct', investment_strategy: 'Back clear, defensible opportunities', years_in_vc: 12,
        })), customJudges: profileJudges,
      },
      '/api/cohorts/managed-0': { cohort: { cohort_id: 'managed-0', name: 'HKU accelerator 2026', description: 'Structured evaluation workspace for the 2026 accelerator cohort.', member_count: 18, access_role: 'team_admin', can_manage: true, evaluation_mode_policy: 'locked', locked_evaluation_mode: 'hybrid', submission_opens_at: '2026-10-01T09:00:00.000Z', submission_closes_at: '2026-10-31T23:59:00.000Z' } },
      '/api/cohorts/managed-0/members': { members: Array.from({ length: 8 }, (_, index) => ({ member_id: `member-${index}`, user_id: `member-user-${index}`, role: [0, 1, 7].includes(index) ? 'evaluator' : 'entrepreneur', joined_at: index < 2 ? '2026-08-15T00:00:00.000Z' : index < 6 ? '2026-09-15T00:00:00.000Z' : '2026-10-15T00:00:00.000Z', profiles: { email: ['priya@hku-ventures.org', 'arjun@northpeak.vc', 'mei@greenline.energy', 'daniel@orchard.ag', 'jae@kiln.studio', 'sara@tidepool.io', 'rui@quarry.build', 'lena@hku.hk'][index], full_name: ['Priya Raman', 'Arjun Mehta', 'Mei Lin', 'Daniel Cho', 'Jae Kim', 'Sara Okafor', 'Rui Tanaka', 'Lena Wu'][index], organization: ['HKU Ventures', 'Northpeak', 'Greenline', 'Orchard', 'Kiln', 'Tidepool', 'Quarry', 'HKU'][index], expertise: 'Early-stage companies' } })) },
      '/api/cohorts/managed-0/invitations': { invitations: [
        { invitation_id: 'invite-1', email: 'tomas@harbor.finance', invited_role: 'entrepreneur', status: 'pending', created_at: now },
        { invitation_id: 'invite-2', email: 'nadia@hku.hk', invited_role: 'evaluator', status: 'pending', created_at: now },
      ] },
      '/api/cohorts/managed-0/ai-evaluators': { data: profileJudges.map((judge, index) => ({ reviewer_id: `reviewer-${index}`, name: judge.name, role_label: judge.role_label, title: judge.title, firm: judge.firm, expertise: judge.expertise, personality: judge.personality, investment_strategy: judge.investment_strategy, years_in_vc: judge.years_in_vc, source: 'custom' })) },
      '/api/cohorts/managed-0/settings': { settings: { _source: 'cohort', evaluation_profile_id: 'venture-pitch-review', evaluation_metrics: profileMetrics, evaluation_prompt_template: null, guidance_prompt: null, active_rubric_group_id: null } },
      '/api/cohorts/managed-0/rubric-groups': { groups: [] },
      '/api/user/review-assignments': { data: [
        { assignment_id: 'review-1', panel_name: 'HKU panel', status: 'in_progress', assigned_at: now, decks: { teams: { team_name: 'BlossomTech seed deck' } } },
        { assignment_id: 'review-2', panel_name: 'HKU panel', status: 'assigned', assigned_at: now, decks: { teams: { team_name: 'Northwind logistics pitch' } } },
        { assignment_id: 'review-3', panel_name: 'HKU panel', status: 'failed', assigned_at: now, decks: { teams: { team_name: 'Tidepool climate data' } } },
      ] },
      '/api/user/review-assignments/review-1': {
        assignment: {
          assignment_id: 'review-1', deck_id: 'blossom-v1', status: 'evaluating', panel_name: 'HKU panel',
          decks: {
            deck_id: 'blossom-v1', version: 'after', status: 'evaluating', content_type: 'pdf', requested_evaluation_mode: 'human',
            file_url: 'https://example.invalid/review-preview',
            teams: { team_name: 'BlossomTech seed deck' },
          },
        },
        metrics: [
          { id: 'problem', name: 'Investor Readiness', description: 'Would an investor understand the opportunity, proof, business model, team and ask?', weight: 20, order: 1, min_score: 1, max_score: 10 },
          { id: 'solution', name: 'Evidence & Traction', description: 'Does the deck prove demand with metrics, customers, pilots or revenue?', weight: 20, order: 2, min_score: 1, max_score: 10 },
          { id: 'market', name: 'Narrative & Emotion', description: 'Is the problem easy to feel, while the pitch still sounds clear and confident?', weight: 20, order: 3, min_score: 1, max_score: 10 },
          { id: 'traction', name: 'Risk & Execution', description: 'Does the team show how it will execute, reduce risk and defend the business?', weight: 20, order: 4, min_score: 1, max_score: 10 },
          { id: 'team', name: 'Visual Deck Quality', description: 'Do design, hierarchy and visual proof help the deck communicate?', weight: 20, order: 5, min_score: 1, max_score: 10 },
        ],
        existingEvaluation: null,
        draft: { criterion_scores: { problem: 7.5, solution: 6, market: 8 }, feedback_pros: '', feedback_cons: '', feedback_recommendations: '', pass_fail: true, updated_at: now },
        peerEvaluations: [],
      },
      '/api/cohorts': { cohorts: Array.from({ length: 5 }, (_, index) => ({ cohort_id: `managed-${index}`, name: `Managed team ${index + 1}`, member_count: 18, evaluation_mode_policy: 'locked', locked_evaluation_mode: 'hybrid' })) },
      '/api/user/team-contexts': { teams: Array.from({ length: 4 }, (_, index) => ({ team_id: `member-${index}`, name: `Member team ${index + 1}`, evaluation_mode_policy: 'submitter_choice', locked_evaluation_mode: null })) },
      '/api/human-assignment-requests': { data: [
        { request_id: 'request-1', deck_id: 'blossom-v1', cohort_id: 'managed-1', evaluator_user_id: 'eval-maya', requested_by_user_id: 'visual-user', status: 'pending', panel_name: 'HKU panel', requested_at: now, cohorts: { name: 'HKU accelerator 2026' }, decks: { branch_name: 'Version 1', branch_order: 1, status: 'evaluating', teams: { team_name: 'BlossomTech seed deck' } } },
        { request_id: 'request-2', deck_id: 'northwind-v1', cohort_id: 'managed-1', evaluator_user_id: 'eval-daniel', requested_by_user_id: 'visual-user', status: 'pending', panel_name: 'Seed panel', requested_at: now, cohorts: { name: 'HKU accelerator 2026' }, decks: { branch_name: 'Version 1', branch_order: 1, status: 'assigned', teams: { team_name: 'Northwind logistics pitch' } } },
      ] },
      '/api/admin/analytics': { recentActivity: [] },
    }
    let payload = payloadByPath[requestUrl.pathname]
    if (requestUrl.pathname === '/api/decks') payload = requestUrl.searchParams.has('cohort_id') ? teamDecks : reviewDecks
    if (requestUrl.pathname === '/api/admin/analytics' && requestUrl.searchParams.has('cohort_id')) payload = teamAnalytics
    if (payload !== undefined) {
      if (message.params.request.method === 'OPTIONS') {
        void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 204, responseHeaders: headers })
        return
      }
      const body = Buffer.from(JSON.stringify(payload)).toString('base64')
      void send('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200, responseHeaders: headers, body })
      return
    }
    void send('Fetch.continueRequest', { requestId: message.params.requestId })
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description || '').join(' '))
  }
  if (message.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(message.params.exceptionDetails?.text || 'Runtime exception')
  }
  if (!message.id || !pending.has(message.id)) return
  const { resolve, reject } = pending.get(message.id)
  pending.delete(message.id)
  if (message.error) reject(new Error(message.error.message))
  else resolve(message.result)
})

function send(method, params = {}) {
  const id = nextId++
  socket.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}

await send('Page.enable')
await send('Runtime.enable')
await send('DOM.enable')
if (authFixture === 'true') {
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] })
  const expiresAt = Math.floor(Date.now() / 1000) + 86_400
  const accessToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify({ sub: 'visual-user', email: 'you@example.com', role: 'authenticated', exp: expiresAt })).toString('base64url')}.visual-fixture`
  const session = {
    access_token: accessToken,
    refresh_token: 'visual-refresh-token',
    expires_at: expiresAt,
    expires_in: 86_400,
    token_type: 'bearer',
    user: {
      id: 'visual-user', aud: 'authenticated', role: 'authenticated', email: 'you@example.com',
      app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: { full_name: '[Your name]' },
      created_at: new Date().toISOString(),
    },
  }
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === 'http://127.0.0.1:4173') localStorage.setItem('sb-127-auth-token', ${JSON.stringify(JSON.stringify(session))})`,
  })
}
await send('Emulation.setDeviceMetricsOverride', {
  width: Number(widthValue),
  height: Number(heightValue),
  deviceScaleFactor: Number(densityValue),
  mobile: false,
})
await send('Page.navigate', { url })
consoleErrors.length = 0

for (let attempt = 0; attempt < 80; attempt += 1) {
  const state = await send('Runtime.evaluate', {
    expression: 'document.readyState',
    returnByValue: true,
  })
  if (state.result.value === 'complete') break
  await new Promise((resolve) => setTimeout(resolve, 100))
}
await new Promise((resolve) => setTimeout(resolve, 800))

await send('Runtime.evaluate', {
  expression: `window.scrollTo(0, 0); document.documentElement.scrollTop = 0; document.querySelector('nextjs-portal')?.setAttribute('style', 'display:none!important')`,
})

async function nodeFor(selector) {
  const documentNode = await send('DOM.getDocument', { depth: -1, pierce: true })
  const selected = await send('DOM.querySelector', { nodeId: documentNode.root.nodeId, selector })
  if (!selected.nodeId) throw new Error(`Target not found: ${selector}`)
  return selected.nodeId
}

if (clickSelector) {
  for (const selector of clickSelector.split('||')) {
    const nodeId = await nodeFor(selector)
    const box = await send('DOM.getBoxModel', { nodeId })
    const [x1, y1, x2, , , y2] = box.model.content
    const point = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point })
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
}

if (hoverSelector) {
  const nodeId = await nodeFor(hoverSelector)
  const box = await send('DOM.getBoxModel', { nodeId })
  const [x1, y1, x2, , , y2] = box.model.content
  await send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: (x1 + x2) / 2,
    y: (y1 + y2) / 2,
  })
  await new Promise((resolve) => setTimeout(resolve, 350))
}

const screenshot = await send('Page.captureScreenshot', {
  format: 'png',
  fromSurface: true,
  captureBeyondViewport: false,
})

await fs.mkdir(new URL('.', `file://${outputPath}`).pathname, { recursive: true })
await fs.writeFile(outputPath, Buffer.from(screenshot.data, 'base64'))

const pageInfo = await send('Runtime.evaluate', {
  expression: `JSON.stringify({
    title: document.title,
    url: location.href,
    viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
    body: document.body.innerText.slice(0, 1200),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth
  })`,
  returnByValue: true,
})

process.stdout.write(`${pageInfo.result.value}\n`)
process.stdout.write(`console-errors: ${JSON.stringify(consoleErrors)}\n`)
process.stdout.write(`fixture-requests: ${JSON.stringify(pausedRequests)}\n`)
socket.close()
