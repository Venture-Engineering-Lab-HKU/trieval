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
