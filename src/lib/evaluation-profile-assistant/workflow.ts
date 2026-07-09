import {
  buildFallbackProfileDraft,
  validateProfileDraft,
} from '@/lib/evaluation-profile-assistant/drafts'
import type {
  AssistantArtifact,
  AssistantHistoryItem,
  AssistantMessage,
  AssistantMode,
  AssistantProposedAction,
  AssistantRunResponse,
  AssistantSourceSummary,
  AssistantSurface,
  AssistantSurfaceContext,
  AssistantTag,
  AssistantTaskState,
  AssistantToolEvent,
  AssistantWorkingBrief,
} from '@/lib/evaluation-profile-assistant/types'

type EvaluationProfileAssistantWorkflowInput = {
  sessionId: string
  message: string
  history: AssistantHistoryItem[]
  sources: AssistantSourceSummary[]
  currentSourceCount?: number
  surfaceContext?: AssistantSurfaceContext
  taskState?: AssistantTaskState | null
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}

function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`
}

function now() {
  return new Date().toISOString()
}

function normalized(value: string) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function smallTalkReply(messageText: string, surface: AssistantSurface) {
  const text = normalized(messageText).replace(/[!?.]+$/g, '')
  const surfaceHelp = surface === 'dashboard'
    ? 'I can help you decide what to do next, create a submission, understand reviews, or configure a team.'
    : surface === 'profiles'
      ? 'I can help create or edit profiles, rubrics, judge groups, and scoring instructions.'
      : surface === 'team_settings'
        ? 'I can help tune team rubrics, AI instructions, and evaluator profiles.'
        : surface === 'submissions'
          ? 'I can help choose evaluation mode, profiles, judges, and notes before you run a submission.'
          : surface === 'reports'
            ? 'I can help explain scores, compare versions, and turn report findings into next actions.'
            : 'I can help with product guidance, submissions, profiles, rubrics, judges, reviews, and reports.'

  if (/^(hi|hello|hey|hey there|yo)$/.test(text)) {
    return `Hi. ${surfaceHelp}`
  }

  if (/^(how are you|how are you doing|what's up|whats up)$/.test(text)) {
    return `I am ready to help. ${surfaceHelp}`
  }

  if (/^(who are you|what are you|what can you do|what do you do)$/.test(text)) {
    return `I am the product assistant for this evaluation workspace. ${surfaceHelp}`
  }

  if (/\b(intro|introduce yourself|about you|what is this bot|what is this assistant)\b/.test(text)) {
    return `I am the product assistant for this evaluation workspace. I can answer questions, explain the product, recommend workflows, and help prepare actions for review. ${surfaceHelp}`
  }

  if (/^(thanks|thank you)$/.test(text)) {
    return 'You are welcome. Send the next thing you want help with.'
  }

  return null
}

function unique(items: string[]) {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of items) {
    const trimmed = item.trim()
    const key = trimmed.toLowerCase()
    if (!trimmed || seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }
  return result
}

function message(content: string, tags: AssistantTag[] = []): AssistantMessage {
  return {
    id: uid('msg'),
    role: 'assistant',
    content,
    created_at: now(),
    tags,
  }
}

function toolEvent(
  name: string,
  label: string,
  detail?: string
): AssistantToolEvent {
  return {
    id: uid('tool'),
    name,
    label,
    status: 'completed',
    detail,
  }
}

function action(input: Omit<AssistantProposedAction, 'id'>): AssistantProposedAction {
  return {
    id: uid('action'),
    ...input,
  }
}

function emptyBrief(): AssistantWorkingBrief {
  return {
    criteria: [],
    excludedCriteria: [],
    judgeCount: null,
    judgeLenses: [],
    assumptions: [],
    unresolvedQuestions: [],
  }
}

function initialTaskState(surfaceContext?: AssistantSurfaceContext): AssistantTaskState {
  return {
    surface: surfaceContext?.surface || 'unknown',
    mode: 'help',
    targetEntityId: surfaceContext?.entityId || null,
    targetEntityType: surfaceContext?.entityType || null,
    workingBrief: emptyBrief(),
    readiness: 'collecting',
    updatedAt: now(),
  }
}

function surfaceFromContext(context?: AssistantSurfaceContext): AssistantSurface {
  return context?.surface || 'unknown'
}

function recentUserText(history: AssistantHistoryItem[]) {
  return history
    .filter((item) => item.role === 'user')
    .slice(-8)
    .map((item) => item.content)
    .join('\n')
}

function sourceText(sources: AssistantSourceSummary[]) {
  return sources
    .map((source) => `${source.name}: ${source.text_excerpt || source.summary}`)
    .join('\n')
}

function inferMaterialType(input: {
  current?: string
  message: string
  sources: AssistantSourceSummary[]
  surface: AssistantSurface
}) {
  const combined = normalized([
    input.message,
    sourceText(input.sources),
    input.sources.map((source) => source.name).join(' '),
  ].join('\n'))

  if (/\b(infographic|poster|visual\s+summary)\b/.test(combined)) return 'infographics'
  if (/\b(pitch|deck|startup|venture|investor|fundraising)\b/.test(combined)) return 'pitch decks'
  if (/\b(grant|application|proposal)\b/.test(combined)) return 'applications or proposals'
  if (/\b(review|assignment|essay|paper|report)\b/.test(combined)) return 'submitted documents'
  if (input.surface === 'submissions') return 'submission material'
  if (input.current) return input.current
  return input.sources.length ? 'uploaded material' : undefined
}

function summarizeSources(sources: AssistantSourceSummary[]) {
  if (!sources.length) return undefined
  const names = sources.map((source) => source.name).slice(0, 4).join(', ')
  const readable = sources.filter((source) => source.text_excerpt?.trim()).length
  return `${sources.length} source${sources.length === 1 ? '' : 's'} available (${names}). ${readable} source${readable === 1 ? '' : 's'} include readable text.`
}

function sourceReadout(sources: AssistantSourceSummary[]) {
  return sources.map((source, index) => {
    const sample = source.text_excerpt?.trim().replace(/\s+/g, ' ').slice(0, 360)
    return [
      `${index + 1}. ${source.name}`,
      `Type: ${source.kind.toUpperCase()}`,
      `Status: ${source.summary}`,
      sample ? `Readable sample: ${sample}${source.text_excerpt && source.text_excerpt.length > 360 ? '...' : ''}` : null,
    ].filter(Boolean).join('\n')
  }).join('\n\n')
}

function defaultCriteria(materialType?: string) {
  const material = normalized(materialType || '')
  if (material.includes('infographic')) {
    return [
      'Message clarity',
      'Visual hierarchy',
      'Scientific explanation',
      'Audience fit',
      'Actionability',
    ]
  }
  if (material.includes('pitch')) {
    return [
      'Investor readiness',
      'Evidence and traction',
      'Narrative clarity',
      'Execution risk',
      'Visual deck quality',
    ]
  }
  return [
    'Goal fit',
    'Evidence quality',
    'Clarity',
    'Completeness',
    'Actionability',
  ]
}

function defaultJudgeLenses(materialType?: string, count = 3) {
  const material = normalized(materialType || '')
  const lenses = material.includes('infographic')
    ? [
        'Subject-matter accuracy reviewer',
        'Visual communication reviewer',
        'Target-audience reviewer',
        'Actionability reviewer',
        'Accessibility and clarity reviewer',
      ]
    : material.includes('pitch')
      ? [
          'Investor readiness reviewer',
          'Evidence and traction reviewer',
          'Narrative reviewer',
          'Execution risk reviewer',
          'Visual deck quality reviewer',
        ]
      : [
          'Domain expert reviewer',
          'Communication reviewer',
          'Target-user reviewer',
          'Risk reviewer',
          'Practicality reviewer',
        ]
  return lenses.slice(0, Math.max(1, Math.min(count, lenses.length)))
}

function extractJudgeCount(text: string) {
  const lower = normalized(text)
  const digitMatch = lower.match(/\b(\d{1,2})\s*(judges?|reviewers?|evaluators?)\b/)
  if (digitMatch) return Number(digitMatch[1])

  for (const [word, value] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\s+(judges?|reviewers?|evaluators?)\\b`).test(lower)) {
      return value
    }
  }

  return null
}

function inferMode(input: {
  message: string
  surface: AssistantSurface
  currentMode: AssistantMode
}) {
  const text = normalized(input.message)

  if (/\b(report|score|scores|why did|compare|comparison|results?)\b/.test(text)) return 'report_explanation'
  if (/\b(submission|submit|upload|evaluation mode|ai or human|hybrid|judge notes?)\b/.test(text)) return 'submission_setup'
  if (/\b(judges?|evaluators?|reviewers?)\b/.test(text) && /\b(create|make|add|only|customize|build)\b/.test(text)) return 'create_judges'
  if (/\b(rubric|criteria|criterion|weights?)\b/.test(text) && /\b(create|make|edit|change|improve|only|build)\b/.test(text)) return input.currentMode === 'create_profile' ? 'create_profile' : 'create_rubric'
  if (/\b(edit|change|modify|update|remove|make stricter|make easier)\b/.test(text) && /\b(profile|rubric|criteria|judge|instruction)\b/.test(text)) return 'edit_profile'
  if (/\b(profile|evaluation setup|review setup|scoring profile)\b/.test(text) && /\b(create|make|build|draft|generate|prepare)\b/.test(text)) return 'create_profile'

  if (
    input.currentMode !== 'help' &&
    isGeneralQuestion(input.message) &&
    /\b(assistant|bot|product|website|workspace|intro|you|your)\b/.test(text)
  ) {
    return 'help'
  }

  if (
    input.currentMode !== 'help' &&
    /\b(ok|okay|yes|continue|go on|next|let'?s work|looks good|that works|use that|remove|exclude|include|change|discuss|criteria|rubric|judges?|reviewers?|evaluators?|perspectives?|scoring|material|evaluate|review|profile|goal|what|how|should|recommend|suggest)\b/.test(text)
  ) {
    return input.currentMode
  }

  return 'help'
}

function isDiscussionTurn(messageText: string) {
  const text = normalized(messageText)
  return /\b(discuss|what do you think|recommend|suggest|help me decide|not sure|confused|ideas?|explain)\b/.test(text)
}

function isGeneralQuestion(messageText: string) {
  const text = normalized(messageText)
  return messageText.includes('?') ||
    /\b(intro|introduce|who are you|what are you|what can you do|help|explain|recommend|suggest|what should i|how do i|why|when|where|can i|should i|do i need)\b/.test(text)
}

function isMaterialDiscussion(messageText: string) {
  const text = normalized(messageText)
  return /\b(pdf|file|material|document|attachment|attached|scan|scanned|read|understand|look at|analyze|analyse|discuss things|discuss this|what is in|what does it say)\b/.test(text)
}

function answerAboutMaterial(input: {
  message: string
  sources: AssistantSourceSummary[]
  brief: AssistantWorkingBrief
}) {
  if (!input.sources.length) {
    return 'I do not have a readable attachment in this conversation yet. Attach the material in the chat message, then I can inspect the extracted text or file summary and discuss it with you.'
  }

  const readableCount = input.sources.filter((source) => source.text_excerpt?.trim()).length
  const readout = sourceReadout(input.sources)
  const materialType = input.brief.materialType || inferMaterialType({
    message: input.message,
    sources: input.sources,
    surface: 'unknown',
  })

  const recommendation = materialType === 'infographics'
    ? [
        'For discussion, I would start with: what the infographic is trying to teach, whether the message is clear, whether the visual hierarchy helps the reader, whether the explanation is accurate enough for the audience, and what action the viewer should take next.',
        'I will not create a profile unless you ask for that. We can just discuss the material first.',
      ].join('\n\n')
    : [
        'For discussion, I would start with: what decision this material should support, what evidence matters, what is unclear, and what kind of feedback would be useful.',
        'I will not create a profile unless you ask for that. We can just discuss the material first.',
      ].join('\n\n')

  return [
    readableCount
      ? `Yes. I scanned the attached material and found readable text in ${readableCount} source${readableCount === 1 ? '' : 's'}.`
      : 'I received the attached material, but I only have file metadata for it. I need selectable PDF text or a vision/OCR parser to inspect the contents directly.',
    readout,
    recommendation,
  ].join('\n\n')
}

function hasDraftRequest(messageText: string) {
  const text = normalized(messageText)
  return /\b(draft|create|make|build|generate|prepare|let'?s work on this|looks good|go ahead)\b/.test(text)
}

function updateBrief(input: {
  previous: AssistantWorkingBrief
  message: string
  history: AssistantHistoryItem[]
  sources: AssistantSourceSummary[]
  surface: AssistantSurface
}) {
  const text = normalized(input.message)
  const fullText = normalized([recentUserText(input.history), input.message].join('\n'))
  const next: AssistantWorkingBrief = {
    ...input.previous,
    criteria: [...input.previous.criteria],
    excludedCriteria: [...input.previous.excludedCriteria],
    judgeLenses: [...input.previous.judgeLenses],
    assumptions: [...input.previous.assumptions],
    unresolvedQuestions: [],
  }

  const materialType = inferMaterialType({
    current: next.materialType,
    message: input.message,
    sources: input.sources,
    surface: input.surface,
  })
  if (materialType) next.materialType = materialType

  const materialSummary = summarizeSources(input.sources)
  if (materialSummary) next.materialSummary = materialSummary

  if (!next.goal && /\b(evaluate|review|assess|score|grade|feedback|compare|decide|improve)\b/.test(fullText)) {
    if (next.materialType === 'infographics') {
      next.goal = 'Evaluate how effectively the infographics communicate their environmental message and guide improvement.'
    } else if (next.materialType === 'pitch decks') {
      next.goal = 'Evaluate investor readiness and identify improvements before decision-making.'
    } else {
      next.goal = 'Evaluate the submitted material and produce clear, actionable feedback.'
    }
  }

  if (/\b(credibility|source verification|verify sources|prove credibility)\b/.test(text) && /\b(no|not|remove|exclude|skip|difficult|hard)\b/.test(text)) {
    next.excludedCriteria = unique([...next.excludedCriteria, 'Credibility/source verification'])
    next.criteria = next.criteria.filter((criterion) => !/credibility|source/i.test(criterion))
  }

  if (/\b(criteria|parameters?|rubric|score|scoring style|evaluate these|how we can evaluate|what should we evaluate)\b/.test(fullText)) {
    next.criteria = unique(next.criteria.length ? next.criteria : defaultCriteria(next.materialType))
  }

  const judgeCount = extractJudgeCount(fullText)
  if (judgeCount) next.judgeCount = judgeCount

  if (/\b(judges?|reviewers?|evaluators?|perspectives?|lenses?)\b/.test(fullText)) {
    const count = next.judgeCount || 3
    next.judgeLenses = unique(next.judgeLenses.length ? next.judgeLenses : defaultJudgeLenses(next.materialType, count))
    if (next.judgeLenses.length < count) {
      next.judgeLenses = unique([...next.judgeLenses, ...defaultJudgeLenses(next.materialType, count)]).slice(0, count)
    }
  }

  if (/\b(scoring style|score|rubric|weights?|1-5|1 to 5|1-10|1 to 10|points?|percentage)\b/.test(fullText)) {
    if (/\b(1-10|1 to 10|ten)\b/.test(fullText)) {
      next.scoringStyle = '1-10 anchored scoring per criterion, with weighted criteria totaling 100%.'
    } else if (/\b(100|percentage|percent|points?)\b/.test(fullText)) {
      next.scoringStyle = '100-point weighted rubric with clear anchors for weak, strong, and excellent performance.'
    } else {
      next.scoringStyle = '1-5 anchored scoring per criterion, with concise evidence notes and improvement actions.'
    }
  }

  if (!next.criteria.length && next.materialType && /\b(profile|rubric|judge|evaluate|review)\b/.test(fullText)) {
    next.criteria = defaultCriteria(next.materialType)
    next.assumptions = unique([...next.assumptions, 'Started with default criteria because the user has not finalized a rubric yet.'])
  }

  if (!next.goal) next.unresolvedQuestions.push('What should the review decide or improve?')
  if (!next.criteria.length) next.unresolvedQuestions.push('Which criteria or evaluation dimensions should matter?')
  if (!next.judgeCount) next.unresolvedQuestions.push('How many judges or reviewer perspectives do you want?')
  if (!next.scoringStyle) next.unresolvedQuestions.push('What scoring style should the assistant use?')

  return next
}

function readiness(brief: AssistantWorkingBrief, mode: AssistantMode, messageText: string) {
  if (mode === 'help' || mode === 'submission_setup' || mode === 'report_explanation') return 'discussing' as const
  if (brief.unresolvedQuestions.length === 0) return hasDraftRequest(messageText) ? 'ready_to_draft' as const : 'discussing' as const
  if (brief.goal && brief.criteria.length && brief.judgeCount && !brief.scoringStyle && hasDraftRequest(messageText)) {
    return 'ready_to_draft' as const
  }
  return 'collecting' as const
}

function briefSummary(brief: AssistantWorkingBrief) {
  const parts = [
    brief.goal ? `Goal: ${brief.goal}` : null,
    brief.materialType ? `Material: ${brief.materialType}` : null,
    brief.criteria.length ? `Criteria: ${brief.criteria.join(', ')}` : null,
    brief.excludedCriteria.length ? `Excluded: ${brief.excludedCriteria.join(', ')}` : null,
    brief.judgeCount ? `Judges: ${brief.judgeCount}${brief.judgeLenses.length ? ` (${brief.judgeLenses.join(', ')})` : ''}` : null,
    brief.scoringStyle ? `Scoring: ${brief.scoringStyle}` : null,
  ].filter(Boolean)
  return parts.length ? parts.join('\n') : 'No working brief decisions captured yet.'
}

function answerForMode(input: {
  mode: AssistantMode
  surface: AssistantSurface
  message: string
  brief: AssistantWorkingBrief
  sources: AssistantSourceSummary[]
}) {
  if (input.mode === 'help') {
    const text = normalized(input.message)
    if (input.sources.length && isMaterialDiscussion(input.message)) {
      return answerAboutMaterial({
        message: input.message,
        sources: input.sources,
        brief: input.brief,
      })
    }

    const pageCapability = input.surface === 'profiles'
      ? 'Because you are on the profiles page, I can also help create or edit profiles, rubrics, judge groups, and scoring instructions when you ask for that.'
      : input.surface === 'team_settings'
        ? 'Because you are in team settings, I can also help tune team rubrics, evaluator instructions, and custom AI evaluators when you ask for that.'
        : input.surface === 'submissions'
          ? 'Because you are on a submission page, I can also help choose evaluation mode, profile, judges, and reviewer notes when you ask for that.'
          : input.surface === 'reports'
            ? 'Because you are on a report page, I can also help explain scores, compare versions, and plan improvements when you ask for that.'
            : 'From the dashboard, I can point you to the right workflow and explain what to do next.'

    if (/\b(intro|introduce|who are you|what are you|what can you do|about you)\b/.test(text)) {
      return [
        'I am the product assistant for this evaluation workspace.',
        'You can ask me general questions, ask whether this product fits your use case, get recommendations, or ask me to prepare specific changes for human approval.',
        pageCapability,
      ].join('\n\n')
    }

    if (/\b(problem statement|recommend|suggest|think about|not sure|confused|idea|ideas)\b/.test(text)) {
      return [
        'I can help reason through the problem before we create anything.',
        'A useful starting point is: what are you evaluating, who will use the result, and what decision should the evaluation support?',
        pageCapability,
      ].join('\n\n')
    }

    return [
      'I can answer questions about the product and help you decide what to do next.',
      pageCapability,
      'If you want me to take an action, say it directly, for example: create a profile, edit this rubric, make judges only, help choose evaluation mode, or explain a report.',
    ].join('\n\n')
  }

  if (input.mode === 'submission_setup') {
    return [
      'For submission setup, I can help choose the evaluation mode, profile, judge selection, and notes for reviewers.',
      'Use AI for fast rubric-backed feedback, human review when judgment quality matters, and hybrid when you need both speed and accountable review.',
      input.brief.unresolvedQuestions.length ? `Next decision: ${input.brief.unresolvedQuestions[0]}` : 'The setup is coherent enough to continue.',
    ].join('\n\n')
  }

  if (input.mode === 'report_explanation') {
    return 'I can explain score drivers, compare versions, summarize judge disagreement, and turn report findings into next actions. Open a specific report or ask about the score pattern you want explained.'
  }

  if (input.mode === 'create_judges') {
    const count = input.brief.judgeCount || 3
    const lenses = input.brief.judgeLenses.length ? input.brief.judgeLenses : defaultJudgeLenses(input.brief.materialType, count)
    return `I would start with ${count} evaluator${count === 1 ? '' : 's'}:\n\n${lenses.map((lens, index) => `${index + 1}. ${lens}`).join('\n')}\n\nThese can be created without changing the rubric or full evaluation profile.`
  }

  if (input.mode === 'create_rubric' || input.mode === 'edit_rubric') {
    const criteria = input.brief.criteria.length ? input.brief.criteria : defaultCriteria(input.brief.materialType)
    return `For the rubric, I would use these criteria first:\n\n${criteria.map((criterion, index) => `${index + 1}. ${criterion}`).join('\n')}\n\n${input.brief.scoringStyle ? `Scoring style: ${input.brief.scoringStyle}` : 'I recommend a 1-5 anchored scale first because it is easier for users to understand and calibrate.'}`
  }

  if (input.mode === 'create_profile' || input.mode === 'edit_profile') {
    if (isDiscussionTurn(input.message)) {
      return [
        'I am tracking this as a working profile brief, not just answering loosely.',
        briefSummary(input.brief),
        input.brief.unresolvedQuestions.length
          ? `Open question: ${input.brief.unresolvedQuestions[0]}`
          : 'The brief is ready enough to draft when you say to proceed.',
      ].join('\n\n')
    }

    return input.brief.unresolvedQuestions.length
      ? `I am building the working brief, but I need one more decision before drafting:\n\n${input.brief.unresolvedQuestions.map((question, index) => `${index + 1}. ${question}`).join('\n')}\n\nCurrent brief:\n${briefSummary(input.brief)}`
      : `The working brief is ready.\n\n${briefSummary(input.brief)}\n\nI can draft the profile from this now.`
  }

  if (input.surface === 'dashboard') {
    return 'I can help you understand the product, create a submission, choose an evaluation path, configure teams, review results, or build reusable evaluation profiles. Tell me what you are trying to evaluate or what setup decision is blocking you.'
  }

  return 'I can help with product guidance, submissions, profiles, rubrics, judges, reviews, and reports. Tell me what you want to accomplish on this page.'
}

function draftProfileFromBrief(input: {
  message: string
  brief: AssistantWorkingBrief
  sources: AssistantSourceSummary[]
}): AssistantArtifact {
  const context = [
    input.message,
    briefSummary(input.brief),
  ].join('\n\n')

  const profile = buildFallbackProfileDraft({
    message: context,
    sources: input.sources,
  })

  const judgeCount = input.brief.judgeCount || profile.judges.length
  const judgeLenses = input.brief.judgeLenses.length
    ? input.brief.judgeLenses
    : defaultJudgeLenses(input.brief.materialType, judgeCount)

  const nextProfile = {
    ...profile,
    name: input.brief.materialType === 'infographics'
      ? 'Infographic Evaluation Profile'
      : profile.name,
    description: input.brief.goal || profile.description,
    purpose: input.brief.goal || profile.purpose,
    metrics: profile.metrics.map((metric, index) => {
      const criterion = input.brief.criteria[index]
      return criterion
        ? {
            ...metric,
            id: criterion.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || metric.id,
            name: criterion,
          }
        : metric
    }),
    guidancePrompt: [
      profile.guidancePrompt,
      input.brief.excludedCriteria.length
        ? `Do not score these excluded dimensions unless the user adds them back: ${input.brief.excludedCriteria.join(', ')}.`
        : '',
      input.brief.scoringStyle ? `Scoring style: ${input.brief.scoringStyle}` : '',
    ].filter(Boolean).join('\n'),
    judges: Array.from({ length: judgeCount }, (_, index) => {
      const template = profile.judges[index % profile.judges.length]
      const lens = judgeLenses[index] || `Reviewer ${index + 1}`
      return {
        ...template,
        name: lens,
        role_label: lens,
        expertise: lens,
        investment_strategy: `Evaluate the submission from the ${lens.toLowerCase()} perspective using visible evidence and the active rubric.`,
      }
    }),
    confidence: input.brief.unresolvedQuestions.length ? 'medium' as const : profile.confidence,
  }

  return {
    type: 'profile_draft',
    profile: nextProfile,
    validation: validateProfileDraft(nextProfile),
  }
}

function proposedActionsForState(input: {
  state: AssistantTaskState
  artifact: AssistantArtifact | null
}) {
  const actions: AssistantProposedAction[] = []
  const brief = input.state.workingBrief

  if (input.artifact?.type === 'profile_draft') {
    actions.push(action({
      type: 'create',
      target: 'evaluation_profile',
      label: 'Review profile draft',
      summary: 'Review criteria, instructions, and judges before saving this as a new profile.',
      payload: input.artifact.profile,
      requiresApproval: true,
    }))
    return actions
  }

  if (input.state.mode === 'create_judges' && (brief.judgeCount || brief.judgeLenses.length)) {
    actions.push(action({
      type: 'create',
      target: 'judges',
      label: 'Create evaluator drafts',
      summary: `Prepare ${brief.judgeCount || brief.judgeLenses.length || 3} evaluator profile drafts from the current brief.`,
      payload: { judgeCount: brief.judgeCount, judgeLenses: brief.judgeLenses },
      requiresApproval: true,
    }))
  }

  if ((input.state.mode === 'create_rubric' || input.state.mode === 'edit_rubric') && brief.criteria.length) {
    actions.push(action({
      type: input.state.mode === 'edit_rubric' ? 'update' : 'create',
      target: 'rubric',
      label: input.state.mode === 'edit_rubric' ? 'Patch rubric' : 'Create rubric draft',
      summary: `Use ${brief.criteria.length} criteria with the current scoring style.`,
      payload: { criteria: brief.criteria, scoringStyle: brief.scoringStyle },
      requiresApproval: true,
    }))
  }

  return actions
}

export async function runEvaluationProfileAssistantWorkflow(input: EvaluationProfileAssistantWorkflowInput): Promise<AssistantRunResponse> {
  const surface = surfaceFromContext(input.surfaceContext)
  const previous = input.taskState || initialTaskState(input.surfaceContext)
  const conversationalReply = smallTalkReply(input.message, surface)

  if (conversationalReply) {
    const state: AssistantTaskState = {
      ...previous,
      surface,
      mode: previous.mode === 'help' ? 'help' : previous.mode,
      targetEntityId: input.surfaceContext?.entityId || previous.targetEntityId || null,
      targetEntityType: input.surfaceContext?.entityType || previous.targetEntityType || null,
      readiness: previous.readiness === 'drafted' ? 'drafted' : 'discussing',
      updatedAt: now(),
    }

    return {
      session_id: input.sessionId,
      messages: [message(conversationalReply, [])],
      tool_events: [
        toolEvent('surface_context', 'Resolved surface context', surface),
        toolEvent('route_intent', 'Handled conversational turn', 'No working-brief intake was needed.'),
      ],
      sources: input.sources,
      artifact: null,
      status: 'Needs goal',
      approval_required: false,
      task_state: state,
      proposed_actions: [],
    }
  }

  const mode = inferMode({
    message: input.message,
    surface,
    currentMode: previous.mode,
  })
  const shouldUpdateBrief = mode !== 'help' || input.sources.length > 0
  const brief = updateBrief({
    previous: previous.workingBrief,
    message: input.message,
    history: input.history,
    sources: input.sources,
    surface,
  })
  const workingBrief = shouldUpdateBrief ? brief : previous.workingBrief
  const nextReadiness = readiness(workingBrief, mode, input.message)
  const shouldDraft =
    mode === 'create_profile' &&
    nextReadiness === 'ready_to_draft' &&
    !isDiscussionTurn(input.message)

  const artifact = shouldDraft
    ? draftProfileFromBrief({ message: input.message, brief: workingBrief, sources: input.sources })
    : null
  const state: AssistantTaskState = {
    surface,
    mode,
    targetEntityId: input.surfaceContext?.entityId || previous.targetEntityId || null,
    targetEntityType: input.surfaceContext?.entityType || previous.targetEntityType || null,
    workingBrief,
    readiness: artifact ? 'drafted' : nextReadiness,
    updatedAt: now(),
  }

  const answer = artifact
    ? 'I drafted a profile from the working brief. Review the criteria, instructions, and judges before saving.'
    : answerForMode({
        mode,
        surface,
        message: input.message,
        brief: workingBrief,
        sources: input.sources,
      })
  const actions = proposedActionsForState({ state, artifact })

  return {
    session_id: input.sessionId,
    messages: [
      message(answer, artifact ? ['Draft ready', 'Needs approval'] : mode !== 'help' && workingBrief.unresolvedQuestions.length ? ['Asking questions'] : []),
    ],
    tool_events: [
      toolEvent(
        'surface_context',
        'Resolved surface context',
        `${surface}${input.surfaceContext?.entityName ? ` / ${input.surfaceContext.entityName}` : ''}`
      ),
      toolEvent(
        'working_brief',
        shouldUpdateBrief ? 'Updated working brief' : 'Kept working brief unchanged',
        `${workingBrief.unresolvedQuestions.length} unresolved question${workingBrief.unresolvedQuestions.length === 1 ? '' : 's'}.`
      ),
      toolEvent(
        'route_intent',
        'Routed assistant task',
        `${mode} / ${state.readiness}`
      ),
    ],
    sources: input.sources,
    artifact,
    status: artifact ? 'Needs approval' : mode !== 'help' && workingBrief.unresolvedQuestions.length ? 'Asking questions' : 'Needs goal',
    approval_required: Boolean(artifact),
    task_state: state,
    proposed_actions: actions,
  }
}
