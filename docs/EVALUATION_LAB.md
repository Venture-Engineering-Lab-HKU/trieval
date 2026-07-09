# Evaluation Lab

Dev-only evaluation benchmark for testing whether AI judge panels produce useful score spread and judge-specific reasoning.

## Start

Run the app dev server, then run:

```bash
pnpm evaluation:lab --provider openai-gpt-oss-120b --max-files 2 --runs 2 --judge-count 3 --out reports/evaluation-lab/evaluation-lab-report.json
```

Default PDF directory:

```text
../pitch_deck_pdf_evaluation_workspace/downloads
```

You can target a specific PDF:

```bash
pnpm evaluation:lab --provider openai-gpt-oss-120b --path ../pitch_deck_pdf_evaluation_workspace/downloads/Lenkila_2021katalyst-w5.pdf --runs 2 --judge-count 3
```

## What To Watch

- `criterion_stats.*.range`: spread between judges for that criterion.
- `criterion_stats.*.stdDev`: panel disagreement strength.
- `uniqueRounded`: number of distinct rounded scores.
- `metric_same_rounded_score:<metric>`: all judges rounded to the same score for that criterion.
- `metric_low_panel_spread:<metric>`: criterion scores are too close across the panel.
- `judge_compressed_scores:<judge>`: one judge gave overly similar scores across criteria.

## Current Failure Signal

If `business_development_potential` repeatedly shows `range=0` or `uniqueRounded=1` across fresh panels and versions, the engine is still compressing that criterion. That means the next prompt/model work should specifically force evidence-based business-development subscoring, not just generic judge persona variation.

## Provider Options

Recommended default:

```bash
--provider openai-gpt-oss-120b
```

Other Groq candidates worth comparing:

```bash
--provider qwen-qwen3-32b
```

The API route is local-development only:

```text
POST /api/dev/evaluation-lab
```

It is intentionally disabled in production because it scans local PDF directories and would otherwise force the deployment bundle to trace the filesystem lab workspace.
