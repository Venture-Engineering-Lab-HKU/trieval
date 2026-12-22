import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildSourceContext,
  containsInternalTemplateLeak,
  enforceSourceReviewReadOnly,
  isSourceReviewRequest,
  isUnsafeSourceReviewAnswer,
  safeSourceReviewFallback,
} from '../src/lib/assistant/surfaces/profile-editor/guardrails.ts'
import {
  DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
  evaluatorPromptContractError,
  missingEvaluatorPromptPlaceholders,
} from '../src/lib/evaluation/prompt-template.ts'
import { generatePromptFromTemplate } from '../src/lib/evaluation/prompt-generator.ts'
import {
  profileEditorComposerInstructions,
  profileEditorPlannerInstructions,
} from '../src/lib/assistant/surfaces/profile-editor/instructions.ts'

const sources = [
  {
    id: 'input_1',
    kind: 'pdf',
    name: 'ENVS1401_ClimateInfographicFinal.pdf',
    summary: 'PDF text extracted. 1 page.',
    text_excerpt: 'Climate change worsens harmful algal blooms through warming and eutrophication.',
    risk_tags: [],
  },
  {
    id: 'guideline',
    kind: 'pdf',
    name: 'Infographic_guideline.pdf',
    summary: 'PDF text extracted. 3 pages.',
    text_excerpt: 'Focus on one powerful climate fact and communicate it clearly.',
    risk_tags: [],
  },
]

test('routes the reported read-and-summarize request to attached sources', () => {
  assert.equal(isSourceReviewRequest({
    message: 'Read these inputs, two are inputs and one is the guideline. Read and summarize them.',
    sources,
    currentSourceIds: ['input_1', 'guideline'],
  }), true)
})

test('does not reinterpret a profile opinion as a source review because older files exist', () => {
  assert.equal(isSourceReviewRequest({
    message: 'What do you think about this profile?',
    sources,
  }), false)
})

test('resolves a follow-up pronoun only when recent user history mentioned source files', () => {
  assert.equal(isSourceReviewRequest({
    message: 'Please summarize them now.',
    sources,
    history: [{ role: 'user', content: 'I attached two PDFs and one guideline.' }],
  }), true)
  assert.equal(isSourceReviewRequest({
    message: 'Please summarize them now.',
    sources,
    history: [{ role: 'user', content: 'Tell me about the current rubric metrics.' }],
  }), false)
})

test('detects evaluator-template and empty-profile disclosure', () => {
  assert.equal(containsInternalTemplateLeak('You are {{judge_name}}, a careful evaluator.'), true)
  assert.equal(isUnsafeSourceReviewAnswer('Evaluation profile: New evaluation profile\nRubric: New rubric'), true)
  assert.equal(isUnsafeSourceReviewAnswer('The guideline asks students to focus on one climate idea.'), false)
})

test('blocks every profile tool call on a source-only review turn', () => {
  const guarded = enforceSourceReviewReadOnly(true, {
    mode: 'tool_call',
    answer: '',
    tool_call: { name: 'update_evaluator_prompt', arguments: { prompt: 'unsafe' } },
  })
  assert.equal(guarded.mode, 'answer')
  assert.equal(guarded.tool_call, null)
})

test('prioritizes sources attached on the current turn and enforces excerpt budgets', () => {
  const context = buildSourceContext(sources, ['guideline'], 2_000)
  assert.equal(context[0].id, 'guideline')
  assert.equal(context[0].attached_this_turn, true)
  assert.ok(context.every((source) => source.excerpt.length <= 1_000))
})

test('fallback reports extraction status without substituting profile content', () => {
  const answer = safeSourceReviewFallback([
    ...sources,
    { id: 'scan', kind: 'pdf', name: 'scan.pdf', summary: 'No selectable text.', risk_tags: [] },
  ])
  assert.match(answer, /extracted readable text/i)
  assert.match(answer, /could not extract readable text from scan\.pdf/i)
  assert.equal(isUnsafeSourceReviewAnswer(answer), false)
})

test('complete evaluator template binds judge, evidence, rubric, guidance, and output shape', () => {
  assert.deepEqual(missingEvaluatorPromptPlaceholders(DEFAULT_EVALUATOR_PROMPT_TEMPLATE), [])
  assert.ok(missingEvaluatorPromptPlaceholders('Review the work.\n{{criteria_list}}').includes('judge_prompt'))
  assert.match(
    evaluatorPromptContractError('Review the work.\n{{criteria_list}}'),
    /Evaluator prompt is incomplete/
  )
  assert.equal(evaluatorPromptContractError(DEFAULT_EVALUATOR_PROMPT_TEMPLATE), null)

  const rendered = generatePromptFromTemplate(
    DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
    {
      judge_id: 'science_judge',
      name: 'Dr. Evidence',
      role_label: 'Scientific Accuracy Reviewer',
      title: 'Environmental Scientist',
      firm: 'ENVS1401 Course Team',
      years_in_vc: 8,
      expertise: 'Climate science and causal reasoning',
      personality: 'Skeptical and precise',
      investment_strategy: 'Penalize unsupported scientific claims',
      current_workload: 0,
      traits: {
        strictness: 5,
        risk_tolerance: 1,
        industry_focus: ['climate science'],
        experience_level: 5,
        authoring_mode: 'prompt',
        prompt_override: 'Verify every quantitative climate claim against visible evidence.',
      },
    },
    'The infographic states that ocean pH fell from 8.2 to 8.1.',
    [{
      id: 'scientific_content',
      name: 'Scientific Content',
      description: 'Accuracy and clarity of the chosen climate fact.',
      weight: 100,
      order: 1,
      min_score: 0,
      max_score: 10,
      score_step: 0.1,
      subcriteria: [],
      evidence_requirements: [],
    }],
    'Apply the ENVS1401 assignment brief.',
    []
  )

  assert.match(rendered, /You are Dr\. Evidence \(Scientific Accuracy Reviewer\)/)
  assert.match(rendered, /Verify every quantitative climate claim against visible evidence\./)
  assert.equal(rendered.match(/Verify every quantitative climate claim against visible evidence\./g)?.length, 1)
  assert.match(rendered, /The infographic states that ocean pH fell from 8\.2 to 8\.1\./)
  assert.match(rendered, /Score range: 0-10 in 0\.1 increments/)
  assert.match(rendered, /criterion_fulfillment: Criterion fulfillment/)
  assert.doesNotMatch(rendered, /execution credibility|differentiation or strength/i)
  assert.match(rendered, /"scientific_content"/)
  assert.doesNotMatch(rendered, /\{\{[a-z_]+\}\}/i)
})

test('planner instructions turn an approved discussion into a complete action', () => {
  const prompt = profileEditorPlannerInstructions.system
  assert.match(prompt, /"yes", "proceed", "implement these", "apply that", and "do it"/i)
  assert.match(prompt, /Never call update_rubric with an empty metrics array/i)
  assert.match(prompt, /The user does not need to write them for you/i)
  assert.match(prompt, /restate the complete metric objects inside update_rubric\.arguments\.metrics/i)
  assert.match(prompt, /Never respond to an implementation request with future-tense promises/i)
})

test('planner instructions ask for judges in the short house style, never prompts or part owners', () => {
  const prompt = profileEditorPlannerInstructions.system
  assert.match(prompt, /name: one first name only/i)
  assert.match(prompt, /role_label \(the Lens\): the judge's angle as a role of 2 to 4 words/i)
  assert.match(prompt, /firm: always an empty string/i)
  assert.match(prompt, /authoring_mode: always "form"/i)
  assert.match(prompt, /every judge scores every part/i)
  assert.match(prompt, /Do not use update_evaluator_prompt/i)
  assert.doesNotMatch(prompt, /advanced prompt must|\{\{judge_name\}\}|\{\{criteria_list\}\}/i)
})

test('Scout speaks the app\'s words: template, scoring part, judge', () => {
  for (const prompt of [profileEditorPlannerInstructions.system, profileEditorComposerInstructions.system]) {
    assert.match(prompt, /Never say profile, rubric, metric, criterion, persona, evaluator prompt/i)
    assert.match(prompt, /template, scoring part, judge, lens, weight/i)
  }
  assert.match(profileEditorComposerInstructions.system, /at most 60 words/i)
  assert.match(profileEditorComposerInstructions.system, /Never tell the user to set up a prompt/i)
})

test('composer cannot claim an implementation happened without an observed action', () => {
  assert.match(
    profileEditorComposerInstructions.system,
    /Never say you will apply, retry, or implement something unless the observation shows/i
  )
})
