# A5/A8 bilingual slide-text OCR

This pipeline performs local-only Thai and English OCR across every PDF listed in the immutable `Cohorts/raw_text_pairs/manifest.csv`. It retains native PDF text and OCR text as separate page-level fields, validates each extracted PDF against its SHA-256 checksum, caches one JSON result per PDF under ignored interim storage, and aggregates a version-aware long-form dataset.

Run:

```bash
pnpm research:a5-a8:slide-ocr
```

The non-sensitive source manifest and QA summary are written to `data/processed/a5-a8/slide-text-ocr-2026-08/`. The downloaded Thai Tesseract model, resumable per-PDF results, and private page text stay in `data/interim/` and are not committed.
