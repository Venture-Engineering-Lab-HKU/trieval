import { EVALUATION_TEXT_LIMIT } from './constants'

/**
 * How the default Pitch Deck panel (the 10 default judges) is scored.
 *
 * - 'jev-questions': Jev (TypeSafe) reads the deck's text and slide images once
 *   and answers the 20 shared questions plus each judge's own questions. Code
 *   turns the answers into each judge's scores on four rubric parts (Novelty,
 *   Market, Solution, Team). DeepSeek then writes each judge's comment and the
 *   recommendations; it never sets a score. Production method since 15 Dec 2026.
 * - 'shared-evidence': GPT-6 Luna reads the PDF three times per rubric category
 *   and code scores the 10 judges from that one shared reading. The production
 *   method until 15 Dec 2026, kept intact so it can be switched back on.
 *
 * Custom profiles and custom judges are not affected: they keep the direct
 * material reviewer either way.
 */
export type PitchDeckScoringMethod = 'jev-questions' | 'shared-evidence'

// Every setting of pitch deck scoring lives here. Nothing in this file is
// secret: API keys are the only values read from the environment, and this
// file only names them.
export const PITCH_DECK_SCORING_CONFIG = {
  // THE SWITCH. To go back to the previous production scoring, change this to
  // 'shared-evidence'. New evaluations use the method named here; a finished
  // report, and a retry of an existing job, keep the method the job started with.
  method: 'jev-questions' as PitchDeckScoringMethod,

  // Settings of the 'jev-questions' method, as tested on 2026-12-14
  // (judge-experiment/2026-12-14-final-result), with the score scale fitted to
  // human graders on 2026-12-18 (scoring.scoreCurve and scoring.leaveOut).
  jevQuestions: {
    reader: {
      name: 'Jev',
      // Pinned to the version that was tested.
      model: 'jev-1.14.0',
      url: 'https://api.typesafe.ai/v1/systemone',
      apiKeyEnv: 'JEV_API_KEY',
      requestTimeoutMs: 180_000,
      maxAttempts: 3,
      retryDelayMs: 3_000,
      maxRetryAfterMs: 30_000,
    },
    material: {
      // Jev reads each slide as an image as well as the PDF's text. Set to
      // false to send the text only (also tested: rankings agreed 0.98).
      slideImages: true,
      slideWidthPx: 1024,
      jpegQuality: 80,
      // Slides after this many are not sent as images; the text still is.
      maxSlides: 40,
      maxTextCharacters: EVALUATION_TEXT_LIMIT,
      // A PDF with less text than this and no slide images cannot be scored.
      minTextCharactersWithoutSlides: 200,
      // The submitter's "Context notes" go to Jev beside the deck, labelled as
      // notes (not deck content). The founder submit page has no notes field.
      submitterNotes: true,
      maxNotesCharacters: 4_000,
    },
    scoring: {
      // A judge's score is half the shared questions (with that judge's
      // weights) and half the judge's own questions (design C).
      sharedQuestionShare: 0.5,
      // How an answer share (0 = every answer at the worst level, 1 = every
      // answer at the best) becomes a 1 to 10 score: 1 + 9 × share ^ scoreCurve.
      // 1 is the straight line of the 2026-12-14 test, on which judges backed
      // 6% of cohort-4 decks while the human graders backed 57%. 0.5 was fitted
      // on 2026-12-18 to the graders' "Overall investment interest" on the 17
      // cohort-4 decks scored live: judges back 59%, the average deck reads 7.1
      // (graders 7.2 on the same scale), and the ranking is unchanged. A
      // monotone curve never reorders decks. Re-fit before changing it.
      scoreCurve: 0.5,
      // Proof that only exists after launch: traction, revenue, money raised,
      // active use and retention. Early-stage decks cannot have it, so these
      // bank questions are neither asked nor scored. Ids are from questions.ts.
      leaveOut: [
        's2', 't5', 'daniel_revenue_to_date', 'nora_usage', 'nora_retention',
        'marcus_repeat_use', 'isaac_pilots', 'lina_real_use',
      ],
      // Saved on each job. Leaderboards rank only reports made on this scale;
      // change it whenever scoreCurve or leaveOut changes.
      scaleVersion: 'graders-2026-12-18',
      // Scores run from 1 to 10. A judge "would back it" at or above this score.
      backItScore: 7,
      // Rubric parts below the back-it score and at or above this one are borderline.
      borderlineScore: 5,
      // The answers that cost the deck the most points get a recommendation.
      recommendations: 5,
    },
    report: {
      // What a report holds besides the scores. The code picks each point
      // from one of Jev's answers; DeepSeek only words it, from the deck.
      // The deck summary draws on the shared questions every judge asks: this
      // many strengths, and this many of the recommendations shown as concerns.
      deckStrengths: 3,
      deckConcerns: 3,
      // Each judge adds points from their own questions (then from shared ones
      // the summary did not use), so judges do not repeat each other.
      judgeStrengths: 2,
      judgeConcerns: 2,
      // An answer counts as a strength at or above this value and as a concern
      // below the second one (0 is the worst answer level, 1 the best).
      strengthFrom: 0.75,
      concernBelow: 0.5,
    },
    writer: {
      // DeepSeek writes the report's words from the deck text, the scores and
      // Jev's answers: the verdict line, each strength and concern with the
      // deck's own words as evidence, each fix, and each judge's comment.
      // Optional: without it (or its key) the report keeps the scores and shows
      // plain-text answers instead.
      enabled: true,
      name: 'DeepSeek',
      model: 'deepseek-flash',
      baseUrl: 'https://api.deepseek.com',
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      // One request writes the deck summary; the judges are written this many
      // to a request, all at the same time.
      judgesPerCall: 5,
      maxOutputTokens: 4_000,
      maxDeckCharacters: 20_000,
      requestTimeoutMs: 120_000,
      maxAttempts: 2,
    },
  },
} as const

/**
 * How evaluations wait and run. Every AI evaluation, one deck or a bulk run,
 * is a row in evaluation_jobs that waits with status 'queued' until a worker
 * starts it. A worker runs right after a deck is queued, and Supabase pg_cron
 * wakes one every minute while work is waiting (migration 54).
 */
export const EVALUATION_QUEUE_CONFIG = {
  // At most this many evaluations run at the same time, across all servers.
  maxRunning: 5,
  // Tries per evaluation, counting the first. A failed try is retried after
  // the delay for that try (the last delay repeats), unless the failure cannot
  // change on a retry (for example a PDF with no readable text).
  maxAttempts: 3,
  retryDelaysSeconds: [60, 300],
  // A running evaluation with no progress for this long was killed (a Vercel
  // function stops after 300 s) and is retried or failed. Migration 54's
  // evaluation_queue_wake() checks the same 10 minutes.
  staleAfterMinutes: 10,
  // A worker starts new evaluations only in its first this-many seconds, so
  // that each one can finish inside the 300 s function limit. Jev evaluations
  // take about 20 s; the old GPT method up to about 4 minutes.
  startNewForSeconds: 60,
} as const
