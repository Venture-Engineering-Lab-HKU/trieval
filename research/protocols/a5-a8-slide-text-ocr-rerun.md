# A5/A8 slide-text and Thai/English OCR re-extraction

**Status:** executed locally on August 11, 2026  
**Requested:** August 9, 2026  
**Study:** A5/A8 paired-deck research

## Objective

Re-export the 340-deck slide corpus as an auditable long table and recover text
that is currently baked into slide images, especially Thai. Preserve the parts
of the existing extraction that are already reliable: page counts, page order,
line breaks, tabs, and treatment-balanced extraction quality.

## August 11 implementation note

The complete 340-PDF / 6,834-page run uses local Tesseract `tha+eng`, retains
native and OCR text in separate page fields, records mean valid-word confidence,
and preserves selected/alternate source provenance. Private page text and
resumable results remain under ignored `data/interim`; only source manifests and
aggregate QA are retained in processed research outputs.

## Current baseline

The retained `Cohorts/raw_text_pairs` snapshot successfully processed all 340
source PDFs and 6,834 pages. It contains 179 embedded-text files, 154 files with
embedded text plus English OCR, and seven English-OCR-only files. It retains
page separators and per-PDF checksums.

That snapshot is useful provenance but does not satisfy the re-run specification:

- OCR is configured as English only rather than `tha+eng`;
- native and OCR text are merged into one text file;
- output is one file per PDF rather than one row per slide;
- character counts and extraction method are only available at file level; and
- page-level OCR confidence is not exported.

The current snapshot must remain immutable and must not be relabeled as the new
result.

## Required extraction

For every source PDF and every page:

1. Extract the native PDF text layer while preserving line breaks, tabs, and
   reading order.
2. Render the page or its image regions and run OCR with Thai and English loaded
   (`tha+eng`; for Tesseract, `-l tha+eng`).
3. Keep native and OCR text separate. Never concatenate the two into a single
   analytical text field.
4. Export a page-level mean OCR confidence derived from word confidences.
5. Emit an empty row for a blank page so page numbering cannot shift.
6. Retain the exact source filename and SHA-256. Do not resolve duplicate versions
   by dropping provenance; record the selected/alternate relationship.
7. Attach the locked canonical team key and cohort from the curated source map,
   not from a newly normalized filename.

## Long-table output contract

Produce one row per source slide with these fields:

```text
team_name,canonical_key,cohort,wave,slide_no,slide_text_native,slide_text_ocr,extraction_method,native_chars,ocr_chars,ocr_confidence,source_pdf_filename,source_pdf_sha256,version_status
```

- `extraction_method`: `native`, `ocr`, `mixed`, or `blank`.
- `native_chars` and `ocr_chars`: page-level character counts from their
  respective sources.
- `ocr_confidence`: page-level mean over valid OCR word confidences; blank only
  when OCR was not attempted or produced no words.
- `version_status`: `selected`, `alternate`, or `sole_candidate`.

The required analytical table should use only selected sources, while a separate
version manifest must retain all alternatives and the reason for selection.

## Quality gates

Before delivery, report and verify:

- 340 source PDFs attempted and every source result accounted for;
- source page counts reconciled to the trusted manifest, with no internal page
  number gaps and blank pages retained;
- expected slide-row count reconciled to the 6,834-page baseline, with any
  justified source-selection difference documented;
- native-text preservation against a sample of the current extraction;
- line-break and tab retention rates;
- Thai-character recovery rate, OCR-confidence distribution, and Latin-garble
  rate;
- counts of pages below 5 and 10 words by source method and confidence band;
- treated/control extraction-quality comparisons when the output is used for the
  paper's treatment analysis; and
- explicit results for the five exemplar decks: Primo, TheOmelet, Nabsolute,
  HealthTAG, and EV.

Do not treat a low-text page as a genuinely sparse slide without checking the OCR
fields. Low-confidence OCR must remain separable so downstream similarity and
vocabulary measures can exclude it.

## Duplicate/version handling

Use the existing official ZIP curation as the starting source-of-truth. The 13
affected teams/waves include ArokaGO, Bio ink, Blue Oak, Geerang, HEKA/ThaiFit,
Jaifull, modgut, PairCare A5 and A8, Planet C, PolarBear100X, S C M Technologies,
and SABLE. Exporting `source_pdf_filename`, checksum, and `version_status` is
mandatory even where the preferred version has already been curated.

## Data and repository layout

```text
data/raw/a5-a8/slide-text-ocr-2026-08/         immutable source references and manifests
data/processed/a5-a8/slide-text-ocr-2026-08/   version map and aggregate QA tables
data/interim/a5-a8/slide-text-ocr-2026-08/     private long slide table and resumable OCR output
data/exports/a5-a8/slide-text-ocr-2026-08/     approved workbook/CSV and summary
research/studies/a5-a8/pipelines/slide-text-ocr/ reproducible extraction and QA code
research/studies/a5-a8/evidence/slide-text-ocr/ reviewed protocol and aggregate QA only
```

Participant PDFs and page renders remain outside Git. New code must use
repository-relative paths or a documented environment variable and must not
depend on the legacy workspace's machine-specific `node_modules` path.

## Missing dependencies

The referenced `cohort_pdf_page_text_matrix.xlsx`, `machine_coded_B`, and the
current machine team-information output are not present in the supplied intake
folder. They are not required to specify the re-run, but they are required for an
exact old-versus-new workbook comparison and for reproducing the precise queue of
teams currently marked as missing.
