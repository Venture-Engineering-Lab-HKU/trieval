# Blind Pitch Deck Review Sample

This local prototype displays every matched pitch-deck pair using neutral
`P###-X` and `P###-Y` filenames. It supports four 1–7 scores per deck, an A8
guess with confidence, browser autosave, and CSV export.

## Open the reviewer

From this directory, run:

```bash
python3 -m http.server 4173
```

Then open:

```text
http://localhost:4173/
```

Opening `index.html` directly may also work, but a local web server gives PDF
viewers more consistent behavior.

## Data and confidentiality

- `review-data.js` contains neutral pair/deck IDs and the actual A5/A8 wave used
  only to calculate the exported `actual_wave` and `prediction_correct` fields.
  The reviewer interface does not display this value, although a technical user
  could inspect the JavaScript source.
- `deck-files/` contains neutral hard links to the source PDFs, so the PDF bytes
  are not duplicated.
- The full confidential A5/A8 answer key, including team and source-path data,
  is generated outside this folder at
  `../working_analysis/blind-review-sample/admin-pair-key.csv`.
- This sample conceals filenames and source folder paths only. It is not ready
  for formal blinded research until visible slide content and PDF metadata have
  completed the information-hiding review.

## Enrich a sealed rater export with the answer key

The deployed public bundle excludes the answer key. After a rater's blind CSV
is sealed, enrich it with the official key using the canonical export tool:

```bash
node ../scripts/enrich-blind-review-export.mjs \
  --input /path/to/blind-rater-export.csv \
  --output /path/to/blind-rater-export-corrected.csv
```

The tool joins on `pair_id + deck_slot`, recalculates `actual_wave`,
`actual_a8_deck_slot`, and `prediction_correct`, and refuses to write an output
unless every pair contains exactly one A5 and one A8 row. It never overwrites
the source CSV.

## Rebuild the neutral dataset

Run the workspace builder:

```bash
node ../scripts/build-blind-review-sample.mjs
```
