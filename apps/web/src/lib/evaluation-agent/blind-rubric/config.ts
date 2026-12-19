/**
 * Settings for the blind rubric study: one AI model scores each deck on a
 * fixed research rubric with the venture's names hidden, so the model cannot
 * lean on anything it may remember about the startup. Results are saved per
 * call (blind_rubric_runs) and shown on the team's Rubric tab next to any
 * human benchmark scores (benchmark_scores). Migration 57 holds the tables.
 *
 * First use (2026-12-18): Dr. Li's Rubric A on the HKU SEED Cohort 2 and
 * DeepTech100+ Cohort 8 decks, compared with Prof. Fanny Li's scores.
 */

export type BlindRubricCriterion = {
  id: string
  label: string
  /** Scored as agreement with this statement. */
  statement: string
  guidance: string
}

export const BLIND_RUBRIC_CONFIG = {
  // Saved on every run. Change it whenever the prompt, rubric or settings
  // change, so runs made under different settings are never averaged together.
  version: 'dr-li-rubric-a-v1',
  name: "Dr. Li's Rubric A (names hidden)",

  model: {
    // Trieval's production DeepSeek model. Thinking off, JSON output.
    name: 'DeepSeek',
    model: 'deepseek-flash',
    baseUrl: 'https://api.deepseek.com',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    temperature: 0.7,
    maxOutputTokens: 1_500,
    requestTimeoutMs: 120_000,
    // Tries per call, counting the first, for network errors and invalid JSON.
    maxAttempts: 2,
  },

  // Each deck is scored runsPerOrder times in each order: overall asked last
  // (A) and first (B), as Dr. Li asked. A deck's score is the mean of all runs.
  orders: {
    A: ['novelty', 'market_attractiveness', 'solution_potential', 'team_potential', 'overall'],
    B: ['overall', 'novelty', 'market_attractiveness', 'solution_potential', 'team_potential'],
  } as Record<string, string[]>,
  runsPerOrder: 3,

  scale: {
    min: 1,
    max: 5,
    labels: ['Strongly disagree', 'Disagree', 'Fair', 'Agree', 'Strongly agree'],
  },

  // What the model is told about the programme each deck was pitched to. A
  // team can set its own line on its Rubric tab (cohorts.rubric_context,
  // migration 58); this is used when it has none. The line used is saved on
  // every call, and it is locked once a team has scores.
  defaultContext: 'an early-stage venture applying to a university startup programme in Hong Kong in 2026',
  contextMaxLength: 400,

  // Rubric A (professional judges, A5/A8), in the course rubric's own words
  // (research/.../evidence/sheet_4_Rubrics.csv).
  criteria: [
    {
      id: 'novelty',
      label: 'Novelty',
      statement: 'The idea is novel.',
      guidance: 'The novelty of the idea can be evaluated by whether the graders know other startups pitched about similar needs. The novelty can come from a new social phenomenon, an emerging industry or some newly invented technologies. If the idea has already been addressed by existing businesses, what makes it unique from existing ones?',
    },
    {
      id: 'market_attractiveness',
      label: 'Market',
      statement: 'The market is attractive.',
      guidance: "Consider the size of the market; its growth rate; its competitiveness (bigger firms about 5+ years old and small new entrants); the pain level of users' needs: is it a need or a want? If a need, will users pay once a solution exists? If a want, does it target a beachhead with high influence on the rest of the market? Entry barrier: how many dominating players are there, will they punish a new entrant, and how much marketing is needed to compete with them?",
    },
    {
      id: 'solution_potential',
      label: 'Solution',
      statement: 'The solution has strong potential.',
      guidance: 'Consider the quality of the solution (inventiveness, uniqueness and completion of the prototype); the readiness of launching (sales strategy, go-to-market strategy and potential risk management); and whether it owns patents.',
    },
    {
      id: 'team_potential',
      label: 'Team',
      statement: 'The team has strong potential.',
      guidance: 'Consider the resources each team member has: network (the team can reach beachhead market users easily); capital (money to recruit more capable employees); knowledge and experience (to develop unique solutions); execution capability (reacts fast and executes in high quality and a disciplined manner); and whether the team can resolve conflicts and disagreements in a rational and professional way.',
    },
    {
      id: 'overall',
      label: 'Overall',
      statement: 'Overall, as an investor, I want to move this venture to the next phase of fundraising.',
      guidance: 'Your overall judgment of the venture as an investor.',
    },
  ] as BlindRubricCriterion[],

  material: {
    // Text only: slide images would show logos and names. A page with less
    // text than this is read from its rendered image by the same model, in a
    // separate call, and that text is then hidden like the rest.
    minPageCharacters: 40,
    slideWidthPx: 900,
    maxSlides: 40,
    maxDeckCharacters: 60_000,
  },

  hideNames: {
    // A separate call (temperature 0) lists the venture's and people's names
    // in the deck; the team name and founder names on file are always added.
    findWithModel: true,
    ventureTag: '[VENTURE]',
    personTag: '[PERSON]',
    // A "name" the model lists that is longer than this is a phrase or a
    // sentence (the model can run on), so it is not hidden.
    maxFoundNameLength: 40,
    // Single name words this short or this common are not hidden on their own.
    minPersonWordLength: 3,
    commonWords: ['law', 'kit', 'wing', 'man', 'to', 'ho', 'hei', 'yin', 'dr', 'prof', 'the', 'and', 'ai', 'app', 'lab', 'labs', 'team', 'studio', 'limited', 'ltd', 'tech', 'technology', 'global', 'smart', 'platform', 'project', 'manager'],
  },

  batch: {
    // One request scores this many decks at once (each deck = 6 calls, plus
    // name finding and any slide reading), well inside Vercel's 300 s.
    decksPerRequest: 3,
    parallelCalls: 6,
  },

  // Rubric criterion -> benchmark score key, for the Rubric tab's rank
  // correlations. Keys are those imported with the benchmark scores.
  comparisons: [
    { criterion: 'overall', benchmark: 'total', label: 'Overall vs total' },
    { criterion: 'novelty', benchmark: 'innovativeness', label: 'Novelty vs innovativeness' },
    { criterion: 'market_attractiveness', benchmark: 'business_development', label: 'Market vs business development' },
    { criterion: 'solution_potential', benchmark: 'research_development', label: 'Solution vs R&D' },
    { criterion: 'team_potential', benchmark: 'team', label: 'Team vs team' },
    // Judges who scored the same 5 criteria (the Thai programme's Rubric A).
    { criterion: 'overall', benchmark: 'overall', label: 'Overall vs overall' },
    { criterion: 'novelty', benchmark: 'novelty', label: 'Novelty vs novelty' },
    { criterion: 'market_attractiveness', benchmark: 'market', label: 'Market vs market' },
    { criterion: 'solution_potential', benchmark: 'solution', label: 'Solution vs solution' },
  ],
} as const

export const BLIND_RUBRIC_CRITERIA = BLIND_RUBRIC_CONFIG.criteria
export const BLIND_RUBRIC_RUNS_PER_DECK = Object.keys(BLIND_RUBRIC_CONFIG.orders).length * BLIND_RUBRIC_CONFIG.runsPerOrder
