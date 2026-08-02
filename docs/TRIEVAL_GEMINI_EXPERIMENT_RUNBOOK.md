# TriEval Gemini Experiment Runbook

This workflow runs model, prompt, persona, and PDF-representation experiments without manually uploading decks through the product UI. The local development API invokes the same `runGeminiDirectPdfLab` evaluator used by TriEval's production PDF job path.

## Outputs

All generated files are written below `reports/trieval-experiment/`:

- `deck-manifest.json`: reproducible varied-deck selection.
- `pdf-variants/`: controlled PDF representations and transformation metadata.
- `run/experiment-plan.json`: exact model, prompt, persona, file, and repeat for each cell.
- `run/results.jsonl`: append-only, resumable raw results.
- `report/`: analysis JSON, CSV tables, qualitative evidence, and technical Markdown report.

## One-time setup

The PDF-variant generator uses a pinned PyMuPDF dependency in an ignored local virtual environment:

```bash
python3 -m venv .trieval-venv
.trieval-venv/bin/pip install -r scripts/requirements-trieval-experiment.txt
```

`GEMINI_API_KEY` must be configured in `.env.local`. Never put the key in an experiment manifest or report.

## Prepare the experiment

Select seven varied A8 decks from the existing audited workspace. Selection is deterministic across evenly spaced visual-object-density profiles and avoids repeating a cohort until every available cohort is represented.

```bash
pnpm trieval:select-decks
```

Create four matched representations for every selected deck:

```bash
pnpm trieval:build-pdf-variants
```

Render one representative original/text-layout/visual-layout comparison for every deck:

```bash
pnpm trieval:pdf-qa
```

Inspect the 175-condition plan without calling Gemini:

```bash
pnpm trieval:run --dry-run
```

## Run

Start the application locally so Next.js can load the production TypeScript evaluator:

```bash
pnpm dev
```

In another terminal, run the resumable batch:

```bash
pnpm trieval:run
```

The default concurrency is one. A stopped run can be resumed with the same command; completed condition ids in `results.jsonl` are skipped.

Useful scoped runs:

```bash
pnpm trieval:run --only model --limit 2
pnpm trieval:run --only prompt,persona
pnpm trieval:run --repeats 3 --only model
```

## Generate the analytical report

```bash
pnpm trieval:report
```

The report generator produces:

- condition-level results and failures;
- factor-level means, variation, paired baseline deltas, latency, and output error rates;
- rubric-level comparisons;
- paired low/high persona-attribute effects;
- qualitative strengths, concerns, actions, and judge-specific interpretations;
- a technical report with methodology and limitations.

## Development API

The endpoint is deliberately unavailable in production:

```text
POST /api/dev/trieval-experiment
```

Example JSON body:

```json
{
  "experiment_id": "model-gemini-3.6-flash-deck-01",
  "factor": "model",
  "level": "gemini-3.6-flash",
  "file_path": "/absolute/path/inside/pitch_deck_pdf_evaluation_workspace/deck.pdf",
  "model": "gemini-3.6-flash",
  "run_mode": "fast",
  "prompt_variant": "p3_structured",
  "judge": {
    "id": "EXP_NEUTRAL",
    "name": "Alex",
    "role": "Generalist Early-Stage Investor",
    "title": "Investment Reviewer",
    "expertise": "Broad early-stage venture evaluation",
    "personality": "Balanced and attentive",
    "strategy": "Use a balanced evidence standard."
  }
}
```

Allowed files are restricted to the pitch-deck workspace, public examples, and the controlled-variant directory. The endpoint accepts only PDF paths and enforces the same 80 MB lab limit.

## Interpretation boundaries

- The default design is a screening study, not a full factorial experiment.
- Paired deltas isolate one configured factor while holding the deck, prompt, model, or persona fixed.
- Model differences demonstrate API-model sensitivity under the protocol; they do not prove a hidden training or architecture mechanism.
- The PDF-representation arm measures downstream scoring changes. A human-verified fact and chart-value key is still required to claim interpretation accuracy.
