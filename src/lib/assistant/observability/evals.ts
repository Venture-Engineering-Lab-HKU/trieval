export const requiredProfileEditorScenarios = [
  'normal chat answers without tools',
  'profile opinion reads profile before answering',
  'rubric opinion reads profile before answering',
  'profile detail edit executes immediately',
  'rubric update is approval-gated',
  'prompt update is approval-gated',
  'judge update is approval-gated',
  'approval accept executes interrupted tool',
  'approval reject does not mutate editor state',
  'unrelated chat does not call profile tools',
]
