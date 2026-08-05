# AI Evaluator Re-Scoring Experiment — Instructions for Hars

**Project:** Paper 2 — AI vs. human pitch-deck evaluation
**This document:** how to run the **pilot batch (20 teams)** before the full 166-team run.
**Goal of the re-run:** score each deck under the **same two rubrics the human panels used** (Rubric A = professional, Rubric B = MBA), using a **crossed** AI-panel design so we can measure how much of the AI's (dis)agreement comes from the persona vs. the model vs. random run-to-run noise.

---

## 0. CONFIRM WITH STEVEN BEFORE SPENDING ANY TOKENS

These five items decide whether the data is usable. Do **not** start the paid run until they are locked. (You *may* run the tiny plumbing test in §2 with provisional values to check the pipeline — that's cheap insurance — but the 20-team batch waits on these.)

1. **Scale and anchors for each rubric.** The AI must score on the *same numeric scale with the same anchor labels* the human judges used. These may differ between Rubric A and Rubric B. → Fill `SCALE_MIN`, `SCALE_MAX`, `LOW_ANCHOR`, `HIGH_ANCHOR` in §7 from the original judge forms.
2. **Rubric A item count.** The master file collapsed the professional rubric to 5 composite dimensions, but the original judges may have filled in ~10 sub-items. We want the AI to answer the **same items the humans answered**. Confirm: 5 composites or the full 10 items? (§7 currently lists 5 — replace if needed.)
3. **Deck representation.** Will the AI receive **extracted text** or **page images** of the decks? This must be **identical across all 5 models**. Note: images let the AI judge design/layout but the five models have unequal vision quality (which contaminates the "model" comparison); text is cleaner for the model comparison but loses visual dimensions. Pick one and record it.
4. **Personas.** Confirm the random-draw procedure and seed (see §5). The **number** of personas for the full run is deliberately *not* fixed yet — the pilot uses a random 5, and we decide the full-run count (default 10) after seeing how much personas vary.
5. **Model IDs.** Fill the exact current flagship model identifiers in §4 and confirm logging is on.

---

## 1. Objective

For each deck, collect AI scores under both rubrics from a **fully crossed** panel of personas × models × runs (pilot: **5 personas** × 5 models × 2 runs). Every persona is evaluated on every model; every cell is repeated twice. This crossing is what lets us separate the variance sources — **do not** assign one model per persona, and **do not** run each cell only once. The persona count is a parameter we tune after the pilot (see §5).

---

## 2. Pilot scope (this batch)

**Teams:** first **20 teams** (a "pair" = that team's A5 deck + A8 deck). Pick the 20 by [Steven to specify — e.g., first 20 by team ID, or a random draw].

| Factor | Levels | Count |
|---|---|---|
| Teams | first 20 | 20 |
| Deck set per team | A5, A8 | 2 |
| Rubric | A (professional), B (MBA) | 2 |
| Persona | **random 5 of 30** (seeded; see §5) | 5 |
| Model | DeepSeek, GPT, Gemini, Claude, Grok | 5 |
| Repeated run | run 1, run 2 | 2 |

**Persona count is a pilot decision, not a fixed choice.** The pilot uses a random 5 drawn from the 30-persona library. The full-run count is decided *after* the pilot based on how large persona variance turns out to be — **default 10** (extending the pilot's 5), more only if personas vary a lot. See §5.

**Total API calls (pilot) = 20 × 2 × 2 × 5 × 5 × 2 = 8,000 calls.**
Each call returns one JSON object (5 scores for Rubric A, 9 for Rubric B).

**Optional — even cheaper plumbing test first (recommended):** run the full design on **just 2 teams** (= 2 × 2 × 2 × 5 × 5 × 2 = **800 calls**) purely to confirm all five models return clean, parseable JSON and the output file is shaped correctly. Fix any parsing bugs here, then run the 20-team batch. This is far cheaper than discovering a parsing bug on call #6,000.

**If 8,000 is still too many for a first look:** drop to **1 run** for the pilot (4,000 calls) — this validates the persona × model crossing but not run-to-run noise; add the 2nd run in the full study. Do **not** reduce the pilot by dropping models or personas, since that's what we're trying to measure.

---

## 3. Design rules (read carefully — this is where the original instruction was wrong)

- **Crossed, not bundled.** Each of the 5 personas is run on **all 5 models**. The earlier phrasing "randomize one LLM per evaluator" must NOT be used — it confounds persona with model and makes the variance decomposition impossible.
- **Personas: randomly drawn, then frozen.** Draw the personas at random from the 30-library with a documented seed (§5), then use that *same* set for every deck, rubric, model, and run. Random draw is required so persona counts as a *sample* we can generalize from; do not hand-pick "representative" personas, and do not re-randomize personas per deck.
- **Independence / no memory.** Every call is a fresh, stateless request: new context, no conversation history, no system memory of prior decks. **One deck per call** — never put two decks in the same prompt (prevents order/comparison effects).
- **Temperature.** Set the **same temperature on all five models** and record it. Use **temperature = 0.7** (a non-zero value is required so the two repeated runs can reveal run-to-run noise; at temperature 0 the runs would be near-identical and we'd learn nothing about that source).
- **Same deck input to all models.** Whatever representation is chosen in §0.3, feed byte-identical content to all five models.

---

## 4. Models and version pinning

Use each provider's **current most capable model**. Fill in the exact IDs and **log the version string the API actually returns** in its own column — "most advanced" resolves to different versions over time, and we need to know exactly which.

| Family | Model ID to use (fill in) | Version string logged? |
|---|---|---|
| DeepSeek | `__________` | yes/no |
| GPT (OpenAI) | `__________` | yes/no |
| Gemini (Google) | `__________` | yes/no |
| Claude (Anthropic) | `__________` | yes/no |
| Grok (xAI) | `__________` | yes/no |

Where a model offers a **native JSON / structured-output mode**, turn it on (this nearly eliminates formatting errors). Keep all other settings at default and identical across models except where the API requires otherwise — note any exceptions.

---

## 5. Personas — random draw, frozen, count decided after pilot

**Why random, not hand-picked.** We treat persona as a *random* factor: we don't care about any specific persona, we care about how much an AI panel's scores swing as the persona changes. For that to be measurable and generalizable, the personas must be a genuine **random sample** of the 30-persona library — not a curated "representative" set. Hand-picking would understate persona variance and break the generalization. So: draw at random.

**Procedure (pilot):**
1. Take the full 30-persona library (the "judge info" set, J1–J30).
2. Draw **5 at random** using a **fixed random seed** — record the seed and the 5 drawn IDs so the draw is reproducible.
3. **Freeze** those 5 for the entire pilot: the same 5 personas are used across every deck, rubric, model, and run.

**How many personas? — decide after the pilot, do not guess now.**
- 5 is enough to validate the pipeline and get a *rough* read on persona variance, but it is too few to estimate persona variance *precisely* (a variance from 5 points has a wide confidence interval).
- After the pilot, look at how big persona variance is relative to model and run variance:
  - if personas barely differ → 5–10 is plenty; spend budget on models/runs instead;
  - if personas differ a lot → scale up to pin persona variance down.
- **Default plan for the full run: 10 personas**, drawn by *extending* the pilot's 5 (i.e., draw 5 more from the remaining 25 with a recorded seed, so the pilot data nests inside the full study and isn't wasted). Going to all 30 is the purest but ~6× the pilot's persona cost — only worth it if the pilot shows persona is the dominant variance source.

**Persona block format** (one per persona), inserted into the prompt:

```
You are {PERSONA_NAME}, {ROLE/BACKGROUND}. Your area of focus is {FOCUS}.
You evaluate startups from this perspective.
```

Record the draw here before running:

| persona_id | source (J#) | profile text used |
|---|---|---|
| P1 | J__ | … |
| P2 | J__ | … |
| P3 | J__ | … |
| P4 | J__ | … |
| P5 | J__ | … |

Seed used for the draw: `__________`

---

## 6. The prompt

Send the **SYSTEM** block via each API's native system field. If a model misbehaves with a system role, concatenate SYSTEM + USER into one user message — the wording works either way.

### SYSTEM (identical for every model and every call)

```
You are an expert startup evaluator participating in a structured, blinded scoring study.
Your scores will be analyzed statistically, so you must follow the output contract exactly.

RULES OF EVALUATION
1. Evaluate ONLY the single pitch deck given in this message. Do not compare it to other
   decks, to companies you may recognize, or to any prior message. Treat this as the only
   deck you have ever seen.
2. Judge the deck on its own merits against the rubric provided. Score every dimension
   independently — finish all dimensions before forming any overall impression.
3. If the deck lacks information for a dimension, infer what a careful evaluator reasonably
   would from what IS present, and say so briefly in that dimension's justification. Never
   skip a dimension, never leave a score blank, never refuse, never ask questions.
4. Each justification must cite something concrete from THIS deck (a claim, number, or
   feature) — not generic statements that could apply to any startup.

OUTPUT CONTRACT (strict)
- Return exactly ONE JSON object and NOTHING else.
- No text before or after it. No explanation. No markdown. Do NOT wrap it in ``` fences.
- Use the exact keys given in the schema, in the given order. No extra keys, no trailing commas.
- Each "justification" is one sentence (max 30 words). Each "score" is an integer from
  {SCALE_MIN} to {SCALE_MAX}.
- If uncertain, still output your best numeric score. Begin your reply with "{" and end with "}".
```

### USER (filled per call)

```
EVALUATOR PROFILE (adopt this perspective for your judgments):
{PERSONA_DESCRIPTION}

SCORING SCALE: {SCALE_MIN} = {LOW_ANCHOR}  …  {SCALE_MAX} = {HIGH_ANCHOR}

RUBRIC — score each dimension on the scale above:
{RUBRIC_BLOCK}

Return your scores in exactly this JSON shape (replace the empty values; keep keys and order):
{OUTPUT_SCHEMA}

PITCH DECK TO EVALUATE:
<<<DECK_START>>>
{DECK_CONTENT}
<<<DECK_END>>>
```

The `<<<DECK_START/END>>>` markers stop a model from reading deck text as instructions.

---

## 7. Rubrics (fill the scale, then use as-is)

> **Scale placeholders below must be replaced with the verified human-form scale (see §0.1).** They may differ between A and B.

### Rubric A — Professional  *(currently 5 composite dims — replace with 10 items if §0.2 says so)*

**Description.** Rubric A is the instrument used by the **professional judge panel** (practitioners / investors) in the original accelerator evaluation. It assesses a venture the way an experienced investor screens a deal: is the idea genuinely new, is the market worth entering, is the solution clever and close to launch-ready, can the team pull it off, and what is the overall promise. It is the more *practitioner-facing, market-and-execution-oriented* of the two rubrics. The AI scores under this rubric so its dimension-by-dimension judgments can be lined up directly against the human professional panel on the same decks. (Note from §0.2: the master file collapsed this to the 5 composite dimensions below, but the original judges may have completed ~10 finer sub-items — confirm and, if so, have the AI answer the same 10, then build the 5 composites identically for both AI and humans.)

`{RUBRIC_BLOCK}`:
```
1. Novelty — originality of the core idea relative to existing solutions.
2. Market Attractiveness — size, growth, competitive intensity, and severity of the customer need.
3. Solution Inventiveness — how inventive/non-obvious the solution is and how ready it is to launch.
4. Team Potential — the founding team's capability to execute this venture.
5. Overall — your overall assessment of the venture's promise.
```
`{OUTPUT_SCHEMA}`:
```
{"novelty":{"justification":"","score":0},"market_attractiveness":{"justification":"","score":0},"solution_inventiveness":{"justification":"","score":0},"team_potential":{"justification":"","score":0},"overall":{"justification":"","score":0}}
```

### Rubric B — MBA

**Description.** Rubric B is the instrument used by the **MBA panel** in the original evaluation. Compared with Rubric A, it is more *customer- and product-oriented* and breaks judgment into finer, more behavioral pieces: beyond novelty, it asks about **empathy** (does the venture truly understand its users), **predicted demand**, two separate **purchase-intent** judgments (would the evaluator buy it; would the ideal user buy it), **feasibility**, **business potential**, and the maturity of the **prototype** and the **presentation**. The presence of Empathy and the split purchase-intent items is what structurally distinguishes Rubric B from Rubric A — it captures a more user-centered, demand-validation view of quality. The AI scores under this rubric so its judgments can be aligned with the human MBA panel. *Construct-validity flag (from earlier discussion):* "Purchase Intent (Grader)" asks the evaluator about their *own* willingness to buy — a human consumer judgment that maps awkwardly onto an LLM. Keep it for matching, but we will treat it cautiously in analysis as a possibly human-only construct.

`{RUBRIC_BLOCK}`:
```
1. Novelty — originality of the idea relative to existing offerings.
2. Empathy — how well the venture understands the real needs and context of its target users.
3. Predicted Demand — likely strength of market demand for the offering.
4. Purchase Intent (Grader) — how likely you, as the evaluator, would be to adopt/buy this.
5. Purchase Intent (Ideal User) — how likely the ideal target customer would be to adopt/buy this.
6. Feasibility — technical and operational feasibility of delivering the solution.
7. Business Potential — commercial and growth potential of the venture.
8. Prototype Quality — quality/maturity of the product or prototype presented.
9. Presentation Quality — clarity, structure, and persuasiveness of the deck.
```
`{OUTPUT_SCHEMA}`:
```
{"novelty":{"justification":"","score":0},"empathy":{"justification":"","score":0},"predicted_demand":{"justification":"","score":0},"purchase_intent_grader":{"justification":"","score":0},"purchase_intent_user":{"justification":"","score":0},"feasibility":{"justification":"","score":0},"business_potential":{"justification":"","score":0},"prototype_quality":{"justification":"","score":0},"presentation_quality":{"justification":"","score":0}}
```

---

## 8. Output file (Excel, LONG format)

Write **one row per individual dimension score** (not one row per deck). Long format makes the variance analysis straightforward; do not use a wide judge-by-dimension layout.

Columns, in this order:

| column | example | notes |
|---|---|---|
| `team_id` | T037 | |
| `deck_set` | A5 | A5 or A8 |
| `rubric` | A | A or B |
| `persona_id` | P3 | one of the frozen drawn personas |
| `model_family` | Claude | |
| `model_version` | (exact string from API) | logged per call |
| `run` | 1 | 1 or 2 |
| `dimension` | novelty | rubric dimension key |
| `score` | 5 | integer on the rubric scale |
| `justification` | "…" | the one-sentence reason |
| `temperature` | 0.7 | |
| `timestamp` | 2026-07-02T14:11Z | call time |
| `parse_status` | ok | ok / repaired / failed |

So one **deck × rubric × persona × model × run** under Rubric A produces 5 rows; under Rubric B, 9 rows.

Deliver as a single `.xlsx`, plus keep the **raw JSON responses** saved separately (one file per call, named `teamid_deckset_rubric_persona_model_run.json`) so we can re-parse if needed.

---

## 9. Cross-model robustness & parsing

Different model families fail in different ways; handle all of these or you'll lose cells:

- **Strip stray fences.** If a reply starts with ```` ```json ```` or ends with ```` ``` ````, remove them before parsing.
- **Retry once on failure.** If JSON won't parse, re-send the *same* call one time, mark `parse_status = repaired` if the retry works, `failed` if not. **Log failures — never silently drop a cell.**
- **Validate each parsed object:** all expected keys present, no extras, every score an integer within `[SCALE_MIN, SCALE_MAX]`. Flag out-of-range or missing.
- **Rate limits / retries** that are not parsing errors should also be logged with their reason.
- Keep a running **per-model parse-success rate** — you'll report this to Steven (§11).

---

## 10. QC before you deliver the pilot

Check and note:
- [ ] All 8,000 (or chosen N) cells attempted; count of ok / repaired / failed by model.
- [ ] No duplicate rows; every (team × deck × rubric × persona × model × run × dimension) appears exactly once.
- [ ] Scores within scale for every row.
- [ ] Spot-check 5 random calls: justifications reference the actual deck (independence holds, no cross-deck leakage).
- [ ] Quick sanity peek: do personas and models actually differ in their scores, or is everything identical? (Either is informative — just report it.)
- [ ] Score range: are AI scores spread across the scale, or bunched in a narrow band? Report the min/max/mean per model.

---

## 11. STOP — report to Steven before the full 166-team run

After the pilot, send Steven a short note with:
1. **Parse-success rate per model** and any model that refused or failed repeatedly.
2. **Cost actually incurred** (tokens and $ per model) — so we can size the full run.
3. The **score-spread check** from §10 (narrow-band compression is something we're specifically watching for).
4. The pilot `.xlsx` + the raw JSON folder.
5. Anything that surprised you or any instruction that was ambiguous in practice.

Do **not** proceed to all 166 teams until Steven confirms the pilot looks clean and the §0 items are locked.

---

## Appendix — quick cost framing

Per call ≈ (deck input + ~500 prompt tokens) input, ~300–800 tokens output. With text decks of ~1–3k tokens, a call is roughly 2–4k input + ~0.5k output. Multiply by the call count for each model and its per-token price to get the budget. The 2-team plumbing test (~800 calls) is the cheap way to confirm everything works before the 8,000-call pilot.
