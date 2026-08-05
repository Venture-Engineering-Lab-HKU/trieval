# Pitch Deck A5/A8 Comparison Implementation Notes

## What is implemented

This folder contains the first automated A5/A8 comparison dataset built from the local PDF corpus.

Generated files:

- `comparison_dataset.csv` - one row per roster team with matched A5/A8 PDFs, text metrics, visual proxy metrics, section-presence deltas, and review flags.
- `manual_review_queue.csv` - subset of rows that need manual or OCR review before final submission.
- `summary.json` - high-level counts for the current run.

Supporting extraction outputs:

- `../pdf-text/manifest.csv` - native text extraction status, page count where available, word count, and failure messages.
- `../pdf-text/texts/` - extracted text files.
- `../pdf-visuals/manifest.csv` - PDF visual proxy metrics.

## Visual measurement approach

Because many PDFs are malformed or image-heavy, the default visual metric uses a stable byte-level PDF inventory rather than full computer-vision analysis.

Current visual fields:

- `a5_visual_count_proxy`, `a8_visual_count_proxy` - count of embedded PDF image objects.
- `visual_count_delta` - A8 minus A5 embedded image objects.
- `visual_count_change` - same/increase/decrease/major increase/major decrease.
- `a5_visual_pages_proxy`, `a8_visual_pages_proxy` - estimated pages containing meaningful visuals.
- `visual_pages_delta` - A8 minus A5 estimated visual pages.
- `a5_visual_density`, `a8_visual_density` - visual count divided by page count.
- `visual_density_delta` - A8 minus A5 visual density.

Interpretation:

- These are useful pilot proxies for whether a deck became more or less visual.
- They do not yet distinguish substantive visuals from decorative images.
- Rows with questionable text extraction, missing version tags, or failed matches are flagged with `needs_manual_review = 1`.

## Why the manual review queue is large

The local corpus has 744 PDFs, but native text extraction succeeded cleanly for only part of it. Many files fail with malformed-PDF errors or produce low text. The dataset still computes visual proxies from raw PDF bytes, but qualitative content comparison needs OCR or manual inspection for those rows.

## Recommended next steps for the 10-hour deadline

1. Resolve the sample: confirm whether the final analysis sample is 155 teams or all 159 CSV rows.
2. Review `manual_review_queue.csv` starting with rows where `a8_match_confidence = version_missing` or either PDF path is blank.
3. Run OCR/vision extraction for rows where A5 or A8 `text_status = failed` or `low_text`.
4. After OCR, rerun:

```bash
node scripts/build-pitch-comparison-dataset.mjs
```

5. Use `comparison_dataset.csv` as the spreadsheet deliverable base.
6. Add LLM qualitative summaries only after deck pairing is confirmed.

## Script commands

```bash
node scripts/extract-pdf-text.mjs --concurrency 6
node scripts/extract-pdf-visuals.mjs --concurrency 8 --force
node scripts/build-pitch-comparison-dataset.mjs
```

