import { EVALUATION_TEXT_LIMIT } from '../constants'

// Every setting of the fact-sheet judge lab lives here. Nothing in this file is
// secret: the provider keys are the only values read from the environment, and
// this file only names them.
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
  // TypeSafe's Jev, a typed decision model, settles disputed facts. One call
  // answers all 20 questions with a probability per option and no quote, so
  // Jev never adds an answer of its own: it picks the reader answer nearest
  // its expected option. Optional: without its key a disputed fact keeps the
  // lower answer. Pinned to the version tested on 2026-12-10.
  tieBreaker: {
    name: 'Jev',
    model: 'jev-1.14.0',
    url: 'https://api.typesafe.ai/v1/systemone',
    requestTimeoutMs: 60_000,
    apiKeyEnv: 'JEV_API_KEY',
  },
  // Founder-facing recommendations, written after scoring by the reader named
  // here, in one call. Code picks the facts that cost the deck the most points
  // across the judges; the writer only words what to change. No score depends
  // on it.
  recommendations: {
    writer: 'deepseek',
    maxItems: 5,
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
