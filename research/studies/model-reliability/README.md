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
not establish score accuracy. The primary sample has seven decks and no human
truth set. Production use needs human-anchored calibration, a larger deck sample,
and a declared decision outcome.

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
Research anchor descriptions are not human-calibrated production rubric changes.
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

## Handoff checklist: complete the agent, evaluate it, then use web preview

This is the current task order from the user. **Phase 1 is implemented; the next
chat starts with Phase 2.** The two construction runs are not the formal benchmark.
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
The graph has two isolated readers, an original-source evidence checker, five
isolated category workers, ten independent judges, and a maximum of one structural
repair round. Python computes the weighted scores; it does not fabricate judge
differences. Category scores remain model-dependent evidence judgments. The
0.5-point close-ranking display rule and score anchors are provisional Phase 2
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
