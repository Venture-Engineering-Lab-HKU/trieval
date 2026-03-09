# Phase 3 and Phase 4 Test Checklist

## Scope
- Phase 3: bulk upload and bulk clean CSV export.
- Phase 4 groundwork: Chinese deck handling with English structured output.

## Preconditions
- Latest app code is running (`pnpm dev`).
- Phase 1 and Phase 2 DB scripts are already applied.

## Phase 3: Bulk Upload
1. Open `/upload`.
- Expected: file picker accepts multiple PDFs.
- Expected: selected file list appears with inferred team names and versions.

2. Select 3+ PDFs and upload.
- Expected: each file shows status (`uploading` -> `success`/`failed`).
- Expected: successful files create new `uploaded` deck rows in `/submissions`.
- Expected: no old deck/evaluation records are changed.

3. Single upload regression.
- Select only one PDF, provide team name, upload.
- Expected: existing behavior remains (redirect to assign page).

## Phase 3: Bulk Clean Export
1. Open `/submissions` and click `Bulk Export CSV`.
- Expected: one CSV file downloads.
- Expected columns include team/deck/judge/panel/vote/overall/criterion scores/feedback fields.

2. Data validation sample.
- Pick 5 rows and cross-check against deck result pages.
- Expected: `recommend_vote` and `overall_score` match UI values.

## Phase 4 Groundwork: Chinese Deck Support
1. Upload a Chinese or mixed-language deck.
2. Assign and generate evaluations.
- Expected: evaluation completes without parser errors.
- Expected: output JSON fields and feedback remain in English.
- Expected: criteria scores still use configured 1-10 range.

## Safety checks
1. Open old completed decks and ensure result pages still load.
2. Re-run shortlist and verify it still returns 200 responses.
3. Ensure no unexpected 500 errors in server logs during upload/export/evaluate flows.
