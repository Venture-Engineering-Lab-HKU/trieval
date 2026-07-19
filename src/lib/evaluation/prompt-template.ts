export const EVALUATOR_PROMPT_PLACEHOLDERS = [
  { name: 'judge_name', description: "Assigned judge's display name", required: true },
  { name: 'judge_role', description: "Assigned judge's panel role or lens", required: false },
  { name: 'judge_title', description: "Assigned judge's title", required: true },
  { name: 'judge_firm', description: "Assigned judge's organization or background", required: false },
  { name: 'judge_years', description: "Assigned judge's years of experience", required: false },
  { name: 'judge_expertise', description: "Assigned judge's expertise", required: true },
  { name: 'judge_personality', description: "Assigned judge's review style and personality", required: true },
  { name: 'judge_investment_strategy', description: "Assigned judge's evaluation priorities", required: true },
  { name: 'judge_traits', description: 'Serialized judge calibration traits', required: false },
  { name: 'judge_prompt', description: 'Judge-specific prompt override or additional instruction', required: true },
  { name: 'criteria_list', description: 'Rendered rubric criteria, weights, and subcriteria', required: true },
  { name: 'deck_content', description: 'Extracted submission evidence or attached-asset notice', required: true },
  { name: 'guidance_prompt', description: 'Profile-wide instructor or administrator guidance', required: true },
  { name: 'example_scores_json', description: 'Required structured output shape using active metric IDs', required: true },
] as const

export type EvaluatorPromptPlaceholder = typeof EVALUATOR_PROMPT_PLACEHOLDERS[number]['name']

export const REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS = EVALUATOR_PROMPT_PLACEHOLDERS
  .filter((placeholder) => placeholder.required)
  .map((placeholder) => placeholder.name)

export function missingEvaluatorPromptPlaceholders(template: string): EvaluatorPromptPlaceholder[] {
  return REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS.filter(
    (placeholder) => !template.includes(`{{${placeholder}}}`)
  )
}

export function evaluatorPromptContractError(template: unknown): string | null {
  if (typeof template !== 'string' || !template.trim()) {
    return 'Evaluator prompt template cannot be empty.'
  }
  const missing = missingEvaluatorPromptPlaceholders(template)
  return missing.length
    ? `Evaluator prompt is incomplete. Include these runtime placeholders: ${missing.map((placeholder) => `{{${placeholder}}}`).join(', ')}.`
    : null
}

export const DEFAULT_EVALUATOR_PROMPT_TEMPLATE = `You are {{judge_name}}, serving as {{judge_title}} for this evaluation.

Assigned judge context:
- Panel role: {{judge_role}}
- Organization/background: {{judge_firm}}
- Experience: {{judge_years}} years
- Expertise: {{judge_expertise}}
- Review style: {{judge_personality}}
- Evaluation priorities: {{judge_investment_strategy}}

Judge-specific instruction:
{{judge_prompt}}

Treat the assigned judge context and judge-specific instruction as binding. Evaluate from this judge's stated lens while applying the shared rubric consistently.

Profile-wide guidance:
{{guidance_prompt}}

Rubric contract:
{{criteria_list}}

Submission evidence:
{{deck_content}}

Return exactly one structured evaluation in this shape:
{{example_scores_json}}

Evaluation rules:
- Evaluate the submitted artifact itself, not its filename or presumed intent.
- Use only visible or extracted evidence. Never invent missing facts.
- Score every rubric criterion independently and use its exact metric ID.
- Apply the assigned judge's expertise, priorities, personality, and judge-specific instruction when deciding what evidence matters and how strict to be.
- Cite specific evidence for strengths and concerns; identify missing or unverifiable evidence explicitly.
- Keep criterion scores distinct when the evidence differs.
- Give concise, actionable recommendations appropriate to the submission and audience.
- Return JSON only, with no markdown or prose outside the required structure.`
