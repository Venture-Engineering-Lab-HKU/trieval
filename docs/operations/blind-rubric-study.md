# Blind rubric study

Scores a team's decks on a fixed research rubric with one AI model, with the
venture's names hidden, and shows the result next to human benchmark scores on
the team's **Rubric** tab. First used for Dr. Li's Rubric A on the HKU SEED
Cohort 2 and DeepTech100+ Cohort 8 decks (2026-12-18).

- Settings: `apps/web/src/lib/evaluation-agent/blind-rubric/config.ts` (rubric
  wording, model, temperature, criterion orders, runs, name hiding). Change
  `version` whenever the prompt or settings change.
- Tables: migration 57 (`blind_rubric_decks`, `blind_rubric_runs`,
  `benchmark_scores`). Server-only; rollback in
  `infra/supabase/manual/57_rollback_blind_rubric_study.sql`.

## Release order

1. Apply migration 57.
2. Deploy the web app (the build log lists `/api/cohorts/[id]/rubric` under
   `[scoring-build]`).

## What one deck costs

Per deck: one name-finding call, one call per image-only slide, and
2 orders × 3 runs = 6 scoring calls on `deepseek-flash`. About 70 decks cost
well under US$1.

## How it works

1. Each PDF page's text is read. A page with almost no text is rendered and the
   model transcribes it in its own call. Slide images never reach the scorer.
2. A separate call (temperature 0) lists the venture's and people's names; the
   team name and founder names on file are added. They, emails, links, phone
   numbers and handles are replaced with `[VENTURE]` / `[PERSON]` / `[EMAIL]`…
   The hidden text is saved once per deck and rubric version.
3. Each criterion order is scored three times, one fresh call each, in random
   order. Every call is saved, with its raw reply.

## Running it

- On the site: team → **Rubric** → **Score N decks**. The button scores three
  decks per request until none is left.
- Scripted: `POST /api/cohorts/<team id>/rubric` with header
  `x-trieval-service-token: <evaluation_queue_token from Vault>`; repeat until
  `remaining` is 0. `GET` the same path for the table.

## Human benchmark scores

`POST /api/cohorts/<team id>/rubric/benchmark` (team manager session or the
service token):

```json
{ "source": "Prof. Fanny Li", "scale": "0-10 per criterion; total 0-100",
  "rows": [{ "ref": "C8049", "scores": { "team": 5, "business_development": 1,
    "innovativeness": 3, "research_development": 5, "total": 35 },
    "recommended": false }] }
```

A row matches the team's latest deck by `deckId`, by a reference code the
startup name starts with (`ref`), or by `startup` name. The keys `total`,
`innovativeness`, `business_development`, `research_development` and `team`
are compared with the AI's overall, novelty, market, solution and team
(`comparisons` in the config).
