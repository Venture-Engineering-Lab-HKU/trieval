export const TRIEVAL_OBSERVABILITY_PROJECTS = {
  scout: 'trieval-scout',
  evaluationAgent: 'trieval-evaluation-agent',
} as const

export type TrievalObservabilityProject =
  | typeof TRIEVAL_OBSERVABILITY_PROJECTS.scout
  | typeof TRIEVAL_OBSERVABILITY_PROJECTS.evaluationAgent

export const OPIK_OBSERVABILITY_CONFIG = {
  apiUrl: 'https://www.comet.com/opik/api',
  defaultWorkspace: 'hku',
  batchDelayMs: 100,
  holdUntilFlush: true,
  disableInTest: true,
  disableSdkLogger: true,
  captureTraceContent: false,
  redaction: {
    maxStringLength: 3000,
    maxArrayItems: 25,
    maxObjectKeys: 80,
  },
} as const

export function resolveOpikProjectName(project: TrievalObservabilityProject) {
  return project
}

export function resolveOpikWorkspace() {
  return process.env.OPIK_WORKSPACE || OPIK_OBSERVABILITY_CONFIG.defaultWorkspace
}
