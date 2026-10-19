# Model reliability and sensitivity

This is the core July 2026 Trieval experiment suite. It tests whether pitch-deck
scores change with model, prompt, judge/persona, prior memory, PDF representation,
rubric execution mode, evidence removal, and model tier.

## Fixed primary design

- Seven purposively selected A8 decks from 99 candidates.
- Four representations per deck: original, text with layout, linear text, and
  visual layout without readable text.
- Five matched baseline models.
- Three judge types and three repeats in each 63-call provider baseline.
- Focused confirmation studies for prompt, risk persona, representation,
  counterfactual evidence, rubric independence, memory, and Claude tier.

The five baseline runs all reached 63/63 final conditions:

| Model | Mean | Repeat SD | Between-deck SD | Recorded cost |
|---|---:|---:|---:|---:|
| Gemini 3.5 Flash | 58.35 | 1.88 | 8.20 | $0.465 |
| GPT-5.6 Terra medium | 51.10 | 0.98 | 5.90 | $0.830 |
| Claude Sonnet 5 | 43.91 | 1.56 | — | $1.089 |
| DeepSeek V4 Pro | 46.44 | 0.74 | 4.01 | $0.092 |
| Inkling 64K medium | 49.47 | 1.49 | 3.66 | $0.904 |

Claude's standout reported dispersion was rubric spread 10.97. Inkling reached
63 final results but only 88.9% first-pass completion.

## Principal findings

The matched synthesis contained 315 core evaluations. Reported sensitivity
magnitudes were readable-text removal 19.44 points, risk persona 15.40, model
8.69, prompt 7.66, memory 5.87, separate-versus-joint rubric mode 5.83, and judge
identity 5.10. These are not all identical causal estimands; see the register for
the design behind each number.

Specific controlled findings include:

- risk-tolerant personas scored higher across all four cross-model confirmations
  (+3.07 to +10.77);
- prompt direction did not transfer consistently across models;
- visuals-only variants fell 22.47 points for GPT and 17.03 for Claude versus
  original PDFs;
- removing traction from one deck reduced the evidence rubric 15.33 points but
  narrative only 0.33;
- separate rubric calls differed from joint scoring by 5.83 points on average;
- GPT and Gemini had a median absolute deck/rubric gap of 8, a maximum of 31,
  and 23/35 rating-band disagreements;
- the memory estimate was +1.03 with a confidence interval crossing zero.

## Incomplete work

The planned 84-cell Gemini risk/ethnicity persona confirmation stopped after 17
successful conditions and 24 failures, covering only decks 1–4. It is explicitly
partial. Provider-adapter smoke failures are also retained as technical evidence,
not hidden or converted into model-quality results.

## Layout and commands

```text
pipelines/core/                     experiment runners and analysis/report code
pipelines/architecture-validation/ architecture and safety validation harnesses
pipelines/pitch-panel/             October ten-judge PDF/video algorithm tests
evidence/                           curated plans, summaries, tables, and reports
reports/trieval-experiment/         complete recovered experiment report tree
reports/evaluation-lab/             recovered evaluation-lab output
```

Commands remain available from `apps/web`, with root aliases for major actions:

```bash
pnpm research:model-reliability
pnpm research:architecture
pnpm --dir apps/web run trieval:provider-pilot -- --help
```

The complete surviving report tree, including JSONL tables and generated report
variants, is retained under `reports/trieval-experiment`. Normalized result data
and CSV exports are also retained under `data/processed/model-reliability` and
`data/exports/model-reliability`. Participant source PDFs and rendered-page
duplicates remain excluded.

## Interpretation boundary

The suite demonstrates material sensitivity and repeatability behavior; it does
not establish one universally correct score. That is intentional: the target is
source-grounded, profile-faithful opinion rather than agreement with a human
consensus. Production use still needs factual-grounding audits, broader source
coverage, a declared decision outcome, and integration testing.

## October pitch-panel algorithm tests

The personal scripts in `pipelines/pitch-panel/` compare evidence reconciliation,
judge prompts, visual workflow checks, and claim-specific risk verification on
three public pitch PDFs and two cached pitch videos. They preserve all ten judge
profiles and test two criteria; they do not change the notebook or production agent.
The aggregate result and limitations are in
[`evidence/pitch-panel-algorithms-2026-10-13.json`](evidence/pitch-panel-algorithms-2026-10-13.json).

From the repository root, local checks require no provider calls:

```bash
.venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/confirm_judge_panel.py
```

The scripts use the notebook's installed Python environment and frozen local runs
under `data/interim/`. `--replay RUN_DIRECTORY` verifies recorded requests and
derived results offline; `--live` makes explicitly authorized provider calls.
The aggregate artifact identifies the exact runs and script checksums. Repeated
factual decisions, reused opinions, fresh opinions, and same-model reviews are
reported separately. None establishes human scoring accuracy or unbiased ranking.

The follow-up benchmarks in the same directory exercise the full repository system
template (five categories, 26 criteria), controlled traction claims, and independent
judge opinions. `test_opinion_diversity.py` compares a profile-only research baseline
with explicit decision responsibilities; it is not a live production A/B test.
`refine_opinion_responsibilities.py` changes two overlapping responsibilities and
explicitly records which other opinions it reuses. Judges never receive peer reviews.
The frozen runs preserve unsuccessful variants, source hashes, prompt hashes,
provider usage, cost estimates and Opik readback verification.

The current decision and test limitations are recorded in
[`evidence/pitch-panel-readiness-2026-10-13.json`](evidence/pitch-panel-readiness-2026-10-13.json).
Research anchor descriptions are operational evidence definitions, not consensus-score targets or deployed rubric changes.
Model-auditor disagreements are not automatically human-confirmed scoring errors.
The repeated score range is an observed range, not a statistical confidence interval.
No production agent, database setting, migration, frontend or deployment is changed.

Additional offline checks and saved-run assessment:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/full_rubric_benchmark.py
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m unittest discover -s research/studies/model-reliability/pipelines/pitch-panel -p 'test_pitch_harness.py'
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/assess_opinion_results.py RUN_DIRECTORY
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/replay_frozen_run.py RUN_DIRECTORY
```

The concurrent-request check uses a simulated provider and a shared four-slot queue;
it does not establish deployed web load capacity. Token/cost traces are checked
against returned provider usage, while dollar amounts remain estimates from the
frozen price table rather than reconciled invoices. Public source documents and
all generated per-submission results remain under ignored `data/` lifecycle paths.
The frozen replay entry point restores workspace paths after loading archived
research modules; it checks original request signatures and never makes provider
calls. Use it when the current script has changed since a saved run.

## Judge-owned output redesign (2026-10-16)

The current research candidate now returns one category evaluation per judge. It
does not calculate or display a panel average, consensus score, ranking, aggregate
category score, or overall score. A compact judge-by-category matrix is only an
index into the independent evaluations; every matrix cell still belongs to one
named judge.

The first output prototype exposed a blocking scoring flaw: every judge selected
the same 0–4 criterion anchors and Python converted those anchors into the final
1–10 category score. The shared formula made judge profiles mostly cosmetic and
compressed the panel into near-identical numbers. The frozen CloudQuill HTML is
therefore a historical baseline that demonstrates the problem, not evidence that
personality scoring works.

The first v2 candidate kept the narrower submission/rubric/judge inputs and existing
source reading, evidence verification, citations, rubric anchors, and failure
handling, but asked each model persona to choose its own 1–10 category score. That
direct-number method is now a retained failed predecessor: personality text changed,
but the numbers remained compressed. The accepted research candidate described in
the final-product section below replaces direct number selection with an inspectable
multi-facet calculation.

Each judge/category output contains its direct score, score rationale and source
citations, validation status, confidence, perspective, an explicit explanation of
how the lens affected the judgment, the main concern, the next decision-changing
test, criterion evidence levels, and evidence IDs. The auditor checks grounding and
profile consistency but is forbidden to rescore, enforce panel agreement, or infer
a category score from the evidence levels. An audit failure preserves a clearly
labelled provisional score for diagnosis but does not publish it as validated. A
missing result stays unavailable and never becomes zero.

The self-contained [interactive HTML output prototype](reports/judge-owned-output-preview.html)
uses the frozen, pre-v2 CloudQuill run to demonstrate the intended matrix, judge
profile, category drill-down, comparison and criterion-evidence views—and to make
the old score clustering visible. It makes no provider requests and is not a
production UI or a post-fix evaluation result.

Offline tests proved that identical criterion evidence levels could pass through the
direct-score pipeline with different judge-owned scores, but they did not prove that
the model would enact personalities reliably. The later live runs showed the missing
numerical separation and motivated the deterministic multi-facet replacement:

- On ambiguous early-stage controls, strict/risk-averse and risk-tolerant judges
  must separate in the profile-predicted direction without fixed offsets.
- Between-profile separation must exceed the same-profile repeat noise; record the
  panel range for every category and flag ranges below one point for investigation.
- Evidence-rich or clearly deficient cases may legitimately converge. Variety is
  not manufactured when profiles have no material reason to disagree.
- Every score rationale must remain source-grounded and faithful to its written
  profile; no reviewer supplies a target number for the judges to copy.

The smallest provider-backed check is a 12-call repeated comparison between the
risk-tolerant early-stage judge and conservative financial judge on forecast-only
and nonbinding-LOI controls. It runs only with explicit provider approval:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/run_pitch_challenges.py \
  --live --profile-gate-only
```

The live acceptance gate ran on 17 October 2026. Its expanded 38-call form tested
all ten judges on forecast-only, nonbinding-LOI, and paid-retention controls, plus
three repeated decisions from Maya and Daniel on each ambiguous control. All 38
evidence checks passed with zero provider failures. Judges unanimously selected
evidence levels 0, 1, and 3 respectively, while direct scores spanned 2.0, 2.5,
and 1.0 points. Maya's medians exceeded Daniel's by 2.0 points in both ambiguous
cases; their maximum same-profile repeat spreads were 0.5 and 1.0 points. The
profile-direction gate therefore passed: between-profile separation exceeded
repeat noise, while strong achieved evidence appropriately narrowed disagreement.

Exact scores, provenance, and limitations are recorded in
[`evidence/judge-personality-variation-2026-10-17.json`](evidence/judge-personality-variation-2026-10-17.json).
The self-contained
[`live variation report`](reports/judge-personality-variation-preview.html) leads
with the two repeated-profile comparisons, shows all ten judges in one compact
three-scenario table, and keeps the complete written opinions in optional
disclosures. This is a synthetic behavior gate with no human labels, not a
real-pitch accuracy result.

The expanded ten-judge gate is available only for an explicitly approved live run:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/run_pitch_challenges.py \
  --live --panel-gate-only
```

The implementation is in `judge_owned_report.py`, with profile traits in
`judge-scoring-profiles.json` and orchestration in `full_rubric_benchmark.py`.
Local contract and isolation checks make no provider calls:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/full_rubric_benchmark.py
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -m unittest discover -s research/studies/model-reliability/pipelines/pitch-panel -p 'test_pitch_harness.py'
```

A prior saved run can be rendered into the new report shape without changing the
historical run or calling a provider:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/full_rubric_benchmark.py \
  --render-existing data/interim/model-reliability/full-pitch-panel/RUN_DIRECTORY
```

That direct-score redesign remains historical evidence. The current multi-facet
candidate is implemented and has now passed the live ten-PDF opinion-separation
gate described below. It does not use a human consensus target. Production
integration remains separate.
The frozen Phase 1 construction record below describes the earlier aggregate-output
candidate and is retained as history; it is not the acceptance record for the
current scoring contract.

### Final-product score status (updated 2026-10-18)

Owner review correctly rejected two apparent fixes. The direct whole-number method
put 120 of 150 scores at 6 or 7 and never used 1, 2, 3, 9, or 10. A first
multi-facet experiment broadened the overall histogram but let the model reselect a
judge's decisive criterion and advancement boundary on every repeat; the same judge
then moved by as much as four points. Both runs remain preserved as failures.

The accepted research scoring candidate separates four responsibilities:

1. one shared, adjudicated evidence level per rubric criterion;
2. one decisive and one secondary criterion fixed from each written judge profile
   before the submission's levels are scored;
3. an explicit rater-severity facet using the repository's matched strictness and
   risk-tolerance effects; and
4. a deterministic, centered priority-attainment rule.

The language model now writes a cited explanation, concern, and next test, but it
cannot choose a criterion, boundary, adjustment, or number. Identical evidence and
profile inputs reuse the same explanation and independently recalculate the score.
This removes stochastic score drift without removing judge-to-judge disagreement.

On the mixed Stockwise synthetic deck, all strengthened variation and stability
gates passed. Every category used at least four whole numbers. Per-repeat counts were:

- Investor Readiness: 5×2, 6×2, 7×3, 8×2, 9×1.
- Evidence & Traction: 5×1, 6×2, 7×4, 8×3.
- Narrative & Emotion: 6×2, 7×3, 8×4, 9×1.
- Risk & Execution: 3×1, 4×2, 5×2, 6×2, 7×1, 8×2.
- Visual Deck Quality: 4×1, 5×4, 6×1, 7×3, 8×1.

Across the 150 recalculated rows, the largest single score share was 28%, the
largest adjacent-pair share was 52%, and maximum, p90, and median repeat drift were
all zero. The required 50 source-cited explanations were the complete successful
first repeat from the live run; later redundant rephrasing requests hit provider
rate limits and are retained as infrastructure failures, not judgments.

A separate provider-free portfolio set every criterion to ordered levels 0, 1, 2,
3, and 4. Across 250 judge/category controls it used every integer from 1 through
10, kept the largest adjacent-pair share at 40%, and produced a nondecreasing score
for 50/50 judge/category sequences. This establishes scale reachability; it does not
manufacture extreme values for the moderate deck.

The score-variation defect was resolved for the synthetic research candidate and
then confirmed on nine public company PDFs. Fixed priority mappings and severity
coefficients are judged by profile faithfulness and source grounding, not by forcing
agreement with one person's score. Production failure/latency checks, integration,
and owner acceptance remain separate.

The exact runs, checksums, rejected predecessors, and remaining gates are in
[`evidence/final-product-acceptance-2026-10-17.json`](evidence/final-product-acceptance-2026-10-17.json).
The [simple owner acceptance view](reports/final-product-acceptance-preview.html)
now includes a 10-judge by 5-category matrix and a whole-number/one-decimal
toggle on the same frozen 50 decisions. Selecting a matrix cell opens the
corresponding calculation and explanation.
One decimal increased distinct displayed values from 7 to 28 and reduced exact
same-category judge-pair ties from 39 to 7, with zero rank reversals and zero repeat
drift. It did not add evidence or personality signal, and five displayed `.5` values
create a double-rounding ambiguity. Whole numbers are therefore the recommended
primary product view; one decimal is retained as an optional audit view. The exact
comparison and checksums are in
[`evidence/decimal-precision-decision-2026-10-18.json`](evidence/decimal-precision-decision-2026-10-18.json).
The page contains no panel average, overall score, ranking, or consensus score.

### First real-source validation status (2026-10-18)

The first follow-up used three public PDFs already present in the repository:
BestieBite (19 pages), FrontFundr (17), and CloudQuill (20). All 56 pages passed
provider-free file-integrity and rendering checks; 55 pages exposed extractable text
and the remaining image-only page still rendered successfully. The basic scan found
no obvious evaluator-instruction phrase. These checks establish input readiness, not
semantic scoring accuracy.

While fresh model calls were unavailable, scoring v2 was also applied offline to
three repeats of compatible saved real-source evidence for CloudQuill and Goodybag.
CloudQuill used nine distinct integers (1–9), with a 22% largest-score share;
Goodybag used eight (1–8), with a 26.7% largest-score share. In every category for
both sources, between-judge score variation exceeded within-judge repeat noise. The
median repeat spread was zero, p90 was one point, and the maximum was two points.
This supports the judge-variation mechanism, but it is not a fresh PDF benchmark:
Goodybag is video and no explanations or audits were regenerated. It is retained as
historical evidence; the live ten-PDF result below supersedes it for score behavior.

The key warning is upstream evidence stability. Only 78.85% of criterion levels
repeated exactly across the saved runs, below the existing 90% synthetic target.
Rounding or decimal removal cannot fix this; the next algorithmic work should make
evidence extraction/adjudication more repeatable and route unresolved anchors to a
manual evidence audit without creating a consensus score.

A fresh two-repeat run was prepared for all three PDFs and attempted. All 12 initial
reader calls failed before returning semantic output. The recorded call files report
`OpenAIRateLimitError`; a credential-safe diagnostic returned HTTP 429
`insufficient_quota`. The failed attempt cost $0 and is retained as an infrastructure
failure, not converted into an evaluation result. Therefore the real-PDF automated
gate remains **blocked and incomplete**, and the candidate is not production-ready.
The run can be resumed after provider credits are restored.

The [real-source validation report](reports/real-pdf-validation-preview.html) presents
the ingestion pass, saved-evidence matrices, repeatability warning, and blocked fresh
run separately. Exact run paths and checksums are preserved in
[`evidence/real-pdf-validation-status-2026-10-18.json`](evidence/real-pdf-validation-status-2026-10-18.json).

Provider-free reproduction commands:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/run_public_pdf_ingestion_checks.py
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/rescore_saved_real_evidence.py
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/build_real_pdf_validation_preview.py
```

After credits are restored, resume the retained fresh run rather than presenting the
offline fallback as a substitute:

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/run_real_pdf_multifacet_validation.py \
  --resume data/interim/model-reliability/full-pitch-panel/real-pdf-multifacet-validation/20261018T065519144078Z
```

### Ten-PDF and decimal follow-up (2026-10-18)

The input gate was expanded to ten public files: nine company or competition pitch
decks plus one intentionally incomplete pitch-template control. The set contains 179
pages. All hashes matched, no file was locked, all 179 pages rendered, and 174 pages
exposed extractable text. One initially selected public deck crashed MuPDF because of
an unsupported CID font and was removed from the benchmark; Consilium replaced it.
This replacement is recorded rather than silently counted as a pass.

After provider credits were restored, the frozen live run completed all 360 calls
with no provider failure and produced 1,000 deterministic judge/category rows. A
second provider-free pass applied canonical-evidence-v2 to the saved calls: all 100
source/category records became publishable. Across 260 criterion comparisons, 85%
matched exactly and 99.23% were within one ordinal anchor.

The production-candidate rule now caches canonical evidence by source SHA-256, rubric
SHA-256, and evidence-policy version. An identical PDF therefore reuses the same
facts; personalities vary only above that stable factual layer. In the final cached
result all 500 same-judge/category repeat series matched exactly with zero maximum
drift.

On the nine company PDFs, the authoritative whole-number view used nine integers
(1–9); no integer exceeded 27.1% of the 450 results. Thirty-six of 45
company/category panels used at least four distinct scores. All ten judges had unique
45-panel fingerprints. The average judge pair disagreed on 75.31% of identical
panels; even the most similar pair disagreed on 44.44%. Profile inputs moved 357 of
450 whole scores away from the shared-evidence-only baseline.

The one-decimal audit view contains 67 values from 1.0 to 8.7 and reduces visible
ties, but it adds no evidence. The whole score remains authoritative; the decimal is
an optional audit value calculated independently from the bounded pre-round total.

The final research conclusion is **pass for opinion separation and same-source
stability**. This is not a claim that production integration is complete. The
[ten-PDF result view](reports/ten-pdf-decimal-readiness-preview.html) lets the owner
select all ten PDFs and switch every 10×5 matrix between whole and decimal values.
Exact provenance and checksums are in
[`evidence/ten-pdf-decimal-readiness-2026-10-18.json`](evidence/ten-pdf-decimal-readiness-2026-10-18.json).

## Handoff checklist: complete the agent, evaluate it, then use web preview

This was the task order for the earlier frozen candidate. **Its Phase 1 was
implemented, but its output contract has now been superseded by the judge-owned
research redesign above.** The two construction runs are not the formal benchmark.
Do not describe component results as completion of the whole agent or all phases.

### What has actually been done

- [x] Compared research approaches and selected independent specialist responsibilities
  as the best judge-opinion candidate tested.
- [x] Tested components using all ten official judges, pitch PDFs and videos.
  The latest 40 fresh opinions passed automated grounding/usefulness checks;
  38 matched their intended specialist scope. These were same-model checks.
- [x] Verified usage and estimated cost against 615 Opik call records across
  follow-up experiments; ten offline fault/isolation tests passed.
- [x] Assembled the selected components into one notebook agent and executed the
  complete PDF and video paths from a fresh kernel. Both returned five categories,
  26 scored criteria and all ten judge opinions. This establishes construction,
  not accuracy or deployment readiness.
- [ ] Formal evaluation of that complete, frozen candidate has not been completed.
- [ ] Website integration and preview acceptance have not been performed.

“Scoring reliability” was unfinished work: one scoring-component experiment gave
the same pitch/category scores differing by up to 0.5 on a 1–10 scale across three
runs. That is an observed variation, not a completed fix or proof of score accuracy.

### Phase 1 — Complete the agent

- [x] Freeze one input/output contract: one pitch submission, PDF or video,
  explicit template/rubric version, judge configuration, and one readable report mode.
  Separate application metadata from information that should affect evaluation.
- [x] Assemble the selected components into one complete LangGraph implementation
  using LangChain structured calls: source reading, checked evidence, criterion
  scoring, ten independent judge perspectives, validation and final report.
- [x] Finish scoring rules and numerical aggregation; define how missing evidence,
  uncertain scores and close rankings are represented. Do not manufacture judge
  differences through arbitrary score offsets or exposure to peer reviews.
- [x] Finish PDF/video coverage, source citations, template validation, bounded
  retries, failure handling, concurrency limits, and token/cost tracing in that agent.
- [x] Put the user-facing implementation in the existing notebook with few readable
  cells and visible input, graph, judge opinions, scores and usage. Personal test
  scripts are allowed; the notebook must not hide its agent in external Python files.
  Preserve unrelated existing notebook edits.
- [x] Verify dependencies and run one PDF and one video through the complete path
  from a fresh kernel. These are construction checks, not the formal evaluation.

Phase 1 is done only when one version runs end to end and exposes the full result.
At that point report “agent implemented”; do not claim “evaluated” or “deploy-ready.”

**Recorded construction result, 2026-10-13:** 18 offline construction checks passed;
the complete CloudQuill PDF and Goodybag video runs made 36 fresh model calls,
with no failed calls, and all 36 Opik records matched usage and estimated cost.
Total estimated new cost was **$0.179162685**. The PDF covered all 20 pages. The
video covered 36 sampled frames across 172.25 seconds and reused its source-hash
checked speech transcript; short visual events between samples can be missed.
Fresh video downloading/transcription was not exercised by these cached-input runs.

The [seven-cell notebook](../../notebooks/3_multi_judge_test.ipynb) contains the
entire implementation, template, profiles, graph, source previews and saved results.
Its default opens the saved construction results without provider calls. Set
`RUN_LIVE=True` and edit `INPUT` to run one selected pitch. It supports the two
supplied YouTube URLs and local video files, as well as local PDFs. The second
YouTube video was not rerun for this construction gate.

The [frozen construction artifact](evidence/phase1-agent-construction-2026-10-13.json)
records code/configuration hashes, input/output schemas, provenance, exact run
locations, usage, trace verification and limitations. Each ignored run directory
retains its code, configuration, calls, checked evidence and full report.
The historical construction graph has two isolated readers, an original-source
evidence checker, five isolated category workers, ten independent judges, and a
maximum of one structural repair round. In that frozen version Python computes the
weighted scores. The score-clustering review rejected that architecture for the v2
candidate above; it remains documented here only as construction provenance. The
0.5-point close-ranking display rule and evidence anchors are provisional Phase 2
validation targets. Scout templates remain drafts until validated and evaluated;
structural validation alone does not establish rubric quality.

Construction commands (repository `.venv`, no global Python installation):

```bash
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/test_phase1_agent.py
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python research/studies/model-reliability/pipelines/pitch-panel/run_phase1_construction.py
```

The second command runs a fresh kernel with saved results only. Adding `--live`
explicitly makes new provider calls for the one-PDF/one-video construction check.
Do not interpret that command as the Phase 2 benchmark.

### Phase 2 — Evaluate the complete agent

- [ ] Freeze that agent, model, rubric and judge configuration; set acceptance
  criteria before running the benchmark and separate development from held-out cases.
- [ ] Build the planned 100-case pitch PDF/video dataset with provenance and hashes.
  There are currently seven real public sources in this follow-up; repeat runs and
  synthetic variants must not be presented as additional independent real pitches.
- [ ] Run the whole agent and check score accuracy and repeatability, category
  independence, meaningful judge variety, factual grounding, bias/injection controls,
  failures, latency, token usage and estimated cost.
- [ ] Use known factual controls and scrutinize the model grader itself. Prepare
  reference examples without asking the user to score them; do not invent human
  labels or treat same-model agreement as independent truth.
- [ ] Fix failures, preserve failed runs, and rerun the complete relevant benchmark
  on the revised frozen version. Report a clear pass/fail and remaining limitations.

Phase 2 is done only when the complete candidate passes its declared evaluation
criteria. Earlier component passes do not substitute for this gate.

**Current remediation candidate, 2026-10-18:** the research-only score path now
stabilizes shared factual anchors with three independent evidence passes and a
deterministic majority or complete ordinal-median resolution before applying any
judge profile. Unresolved or non-assessable evidence produces an unavailable score
for manual evidence review;
disjoint valid citations remain visible as an audit flag. The whole-number
`category_score` is authoritative; the optional one-decimal
`audit_pre_round_score` must never be rounded to reconstruct it. The live ten-PDF run
completed 360/360 calls and the cached-evidence finalizer passed every declared
opinion gate across 1,000 score rows. No human consensus target is required or used.
Production graph integration, failure/latency testing, and web acceptance remain
separate, so this is not a production-deployment claim.

### Phase 3 — Integrate and verify the web preview

- [ ] Read the web architecture contracts and integrate the evaluated candidate
  into a preview, preserving one report mode and all ten judges.
- [ ] Verify real PDF/video uploads, complete reports, saved results, citations,
  judge distinctions, and visible token/cost tracing.
- [ ] Verify five simultaneous users, queueing/rate limits, retries, errors and
  submission isolation through the actual preview flow.
- [ ] Complete the required web checks and document preview acceptance and any
  remaining issues. Keep production deployment and migrations separate; preview
  success is not a production deployment.

### Constraints and starting points for the next chat

- Pitch domain only: PDF and video inputs; no standalone image or audio scope.
- Keep `gpt-6-luna` as the evaluator and all ten official judges, J101–J110.
- Production-agent read-only inspection is permitted. Respect the repository's
  production agent/checkpointer/migration boundaries; Phase 1 changed research
  notebook/test code only.
- Do not ask the user calibration questions or restart model/architecture selection
  without evidence that the selected candidate fails.
- Start from [the Phase 1 construction artifact](evidence/phase1-agent-construction-2026-10-13.json),
  [the earlier component evidence](evidence/pitch-panel-readiness-2026-10-13.json),
  [the research scripts](pipelines/pitch-panel/), and
  [the existing notebook](../../notebooks/3_multi_judge_test.ipynb).
  The evidence file identifies exact frozen runs and separates fresh from reused
  opinions. Raw inputs and generated runs remain in ignored `data/` paths.

## Production adoption update — 2026-10-18

The owner approved the default Pitch Deck integration after the handoff checklist
above was written. The web agent now uses the accepted three-pass shared-evidence
reader and fixed ten-profile deterministic category scoring for the exact default
rubric/panel. Its product contract publishes judge × category opinions with one
decimal and no judge overall, panel average, consensus, ranking or aggregate
decision. Custom rubrics and non-default panels retain the legacy path.

The integrated TypeScript path completed a provider-backed smoke on the public
BlossomTech PDF: 15/15 evidence calls returned all 26 criterion anchors, followed
by 50 judge-category opinions with 33 distinct values spanning 1.0–8.5 and an
exact deterministic scoring repeat. See
[`evidence/production-agent-provider-smoke-2026-10-18.json`](evidence/production-agent-provider-smoke-2026-10-18.json)
and the web [agent architecture contract](../../../apps/web/docs/architecture/judge-owned-pitch-agent.md).

This update supersedes the older statements above that production integration was
unchanged or not started. It does not supersede the remaining limitations:
deployment/live acceptance, migration 52, crash-durable execution, concurrent-user
load acceptance and private-media cutover are still separate gates.
