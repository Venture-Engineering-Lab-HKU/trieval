import { EVALUATION_TEXT_LIMIT } from '../constants'

// Every setting of the fact-sheet judge lab lives here. Nothing in this file is
// secret: the two provider keys are the only values read from the environment,
// and this file only names them.
export const FACT_SHEET_LAB_CONFIG = {
  // Serves the lab's admin API to super_admin in every environment, the
  // deployment included. Set to false to turn the lab off everywhere.
  enabled: true,
  // Pinned so lab runs stay comparable with the research bench of 2026-12-10.
  readers: {
    claude: {
      name: 'Claude',
      model: 'claude-haiku-5-5',
      // Always the public API, whatever ANTHROPIC_BASE_URL a machine may carry.
      baseUrl: 'https://api.anthropic.com',
      effort: 'low',
      maxOutputTokens: 16_000,
      apiKeyEnv: 'ANTHROPIC_API_KEY',
    },
    deepseek: {
      name: 'DeepSeek',
      model: 'deepseek-flash',
      baseUrl: 'https://api.deepseek.com',
      reasoningEffort: 'low',
      apiKeyEnv: 'DEEPSEEK_API_KEY',
    },
  },
  runs: {
    options: [1, 3],
    default: 3,
  },
  input: {
    // Vercel refuses request bodies over 4.5 MB before the route runs.
    maxPdfBytes: 4 * 1024 * 1024,
    maxPastedCharacters: 200_000,
    maxDeckCharacters: EVALUATION_TEXT_LIMIT,
    minDeckCharacters: 200,
  },
  calls: {
    concurrencyPerReader: 6,
    maxAttempts: 3,
    requestTimeoutMs: 90_000,
    // Stays well under the route's maxDuration of 300 seconds.
    runBudgetMs: 240_000,
    minAttemptWindowMs: 20_000,
    retryDelayMs: 2_000,
    maxRetryAfterMs: 30_000,
  },
} as const
