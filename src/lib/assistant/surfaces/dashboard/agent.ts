import { dashboardAssistantSystemPrompt } from '@/lib/assistant/surfaces/dashboard/instructions'
import { withOpikSpan } from '@/lib/observability/opik'
import { traceTextSummary } from '@/lib/observability/redaction'
import type { Message, RunInput, RunResponse } from '@/lib/assistant/runtime/state'

const DASHBOARD_ROUTES = [
  { label: 'Create submission', path: '/user/new-submission' },
  { label: 'Submissions and reports', path: '/user/submissions' },
  { label: 'Assigned reviews', path: '/user/reviews' },
  { label: 'Teams', path: '/user/teams' },
  { label: 'Evaluation profiles', path: '/user/evaluation-profiles' },
  { label: 'Account settings', path: '/user/settings' },
]

const GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
] as const

function assistantMessage(content: string): Message {
  return {
    id: crypto.randomUUID(),
    role: 'assistant',
    content,
    tags: ['Discussing'],
    created_at: new Date().toISOString(),
  }
}

function dashboardFallback(input: RunInput) {
  const text = input.message.toLowerCase()
  if (text.includes('profile') || text.includes('rubric') || text.includes('judge')) {
    return 'Open /user/evaluation-profiles to create or edit evaluation profiles, rubrics, prompts, and judge groups. Team setup only assigns an existing profile.'
  }
  if (text.includes('submit') || text.includes('upload') || text.includes('pitch') || text.includes('evaluate')) {
    return 'Open /user/new-submission to upload pitch material and start an evaluation. Existing reports and versions live at /user/submissions.'
  }
  if (text.includes('review')) {
    return 'Open /user/reviews for human-review assignments. Completed submission reports are under /user/submissions.'
  }
  if (text.includes('team')) {
    return 'Open /user/teams for team analytics, submissions, members, and team setup.'
  }

  return [
    'I can help you find the right place from this dashboard:',
    '- /user/new-submission for a new pitch upload',
    '- /user/submissions for reports and existing pitch versions',
    '- /user/reviews for assigned human reviews',
    '- /user/teams for team workspaces',
    '- /user/evaluation-profiles for rubrics, prompts, and judge groups',
  ].join('\n')
}

function renderDashboardContext(input: RunInput) {
  return JSON.stringify({
    user_message: input.message,
    recent_history: input.history.slice(-8),
    visible_dashboard_state: input.surfaceContext.visibleState || {},
    routes: DASHBOARD_ROUTES,
  }, null, 2)
}

async function callGroq(input: RunInput) {
  const { default: Groq } = await import('groq-sdk')
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const configured = process.env.WORKSPACE_ASSISTANT_GROQ_MODEL?.trim()
  const models = GROQ_MODELS.some((model) => model === configured)
    ? [configured as typeof GROQ_MODELS[number], ...GROQ_MODELS.filter((model) => model !== configured)]
    : [...GROQ_MODELS]

  let lastError: unknown = null
  for (const [index, model] of models.entries()) {
    try {
      const response = await withOpikSpan({
        name: 'assistant.dashboard.llm',
        type: 'llm',
        provider: 'groq',
        model,
        input: {
          message: traceTextSummary(input.message, 400),
          history_count: input.history.length,
          visible_state: input.surfaceContext.visibleState || {},
        },
        metadata: {
          surface: 'dashboard',
          attempt_index: index + 1,
        },
        output: (value) => ({ answer: traceTextSummary(value, 600) }),
      }, () => groq.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: dashboardAssistantSystemPrompt },
          { role: 'user', content: renderDashboardContext(input) },
        ],
        temperature: 0.2,
        max_tokens: 900,
      }).then((completion) => completion.choices[0]?.message?.content?.trim() || ''))

      if (response) return response
    } catch (error) {
      lastError = error
      console.warn('[dashboard-assistant] model attempt failed', error)
    }
  }

  if (lastError) return dashboardFallback(input)
  return dashboardFallback(input)
}

export async function runDashboardAgent(input: RunInput): Promise<RunResponse> {
  const content = process.env.GROQ_API_KEY
    ? await callGroq(input)
    : dashboardFallback(input)

  return {
    session_id: input.sessionId,
    messages: [assistantMessage(content)],
    tool_events: [],
    sources: input.sources,
    status: 'Discussing',
    approval_required: false,
    approval_requests: [],
    applied_patch: null,
    applied_tool: null,
  }
}

