# August 2026 team-data intake brief

This intake contains the completed local bilingual OCR activity, two invalidated
non-LLM composition attempts, and an implemented Codex replacement. The first
composition output failed direct semantic spot checks; the reviewer subsequently
rejected the rendered-page Apple Vision/layout candidate as still unreliable
without LLM interpretation. No composition value from either run is usable. See
[execution-summary.md](execution-summary.md).

## What Dr. Li is asking for

### Workstream A: team-page composition

Visually inspect A5 and A8 team pages, count distinct founding-team members,
separate advisors and unclear people, retain printed titles, identify named
C-suite members, and compare a human reference set with machine interpretation.
Image-only pages must be coded from rendered slides rather than treated as
missing.

The formal coding instruction specifies a 20-deck manual pilot, an 85% exact-
agreement gate for the founding-team count, the remaining 313-deck frame after
approval, and an independent 30-deck second-coder sample.

### Workstream B: slide-text extraction

Re-run extraction in one-row-per-slide form with Thai/English OCR, separate
native and OCR fields, page-level method/count/confidence metadata, canonical
team keys, cohort, source filename, and explicit version provenance.

## Source inventory and readiness

| Source | Observed state | Use |
|---|---|---|
| Eight cohort ZIP archives | 340 PDFs; all structurally valid in the official audit | Immutable PDF source |
| Official curated pair key | 162 A5/A8 pairs with checksums and duplicate decisions | Starting provenance map |
| `team_roster_166_scored.csv` | 166 rows; 157 A8 targets; 156 A5 targets | Controls the 313-deck coding frame |
| URL workbook | 162 team rows plus repeated cohort headers; eight cohort/wave folder links | Acquisition reference, not a per-deck file map |
| `Cohorts/raw_text_pairs` | 340/340 PDFs, 6,834 pages, English-only OCR with merged page text | Immutable baseline, not the requested re-run |
| Team-page coding instruction | Complete visual codebook and reliability sequence | Controls manual coding unless amended |
| Slide-text extraction specification | Complete re-run and output requirements | Controls the OCR re-export |

The 313 target deck sources appear locatable: 153 target A8 teams match the
official key after normalization, three require declared aliases, and ReadDee is
available as the extra A8-only source. The A5 frame is the corresponding 156
paired sources. A final checksum-backed coverage export remains the first formal
deliverable.

## Implementation decisions

1. The historical review application is retained as an audit artifact, not the
   active recovery workflow.
2. Trieval Desktop now performs two independent full-page Codex passes and a
   third adjudication pass whenever core structured findings differ.
3. Female presentation is an observational deck code with an explicit evidence
   basis; it does not claim actual gender identity.
4. C-suite is restricted to explicit `Chief ... Officer` titles and standard
   CxO abbreviations.
5. Advisors remain separate from the startup team and startup C-suite even when
   their biographies contain executive titles at other companies.
6. The old text-page workbook and machine output were absent, so exact legacy
   row comparison remains unavailable.
7. The implementation checkpoint made no live provider calls. A private-corpus
   Codex run remains pending and must not be implied by the software tests.

## Execution order

1. Keep the 157-team/313-deck checksum-backed source coverage table immutable.
2. Select **Team Composition Audit** in Trieval Desktop and attach the target
   PDFs; Codex, Detailed mode, the system profile, and the result contract are
   locked automatically.
3. Run the queued documents. The application handles independent replication,
   conditional adjudication, validation, checkpointing, and retries.
4. Inspect only records explicitly flagged because the passes disagreed or the
   source remained uncertain.
5. Export the deck summary and person-level evidence workbook. Retain raw pass
   metadata and rendered-page provenance in the local experiment state.
6. Before publishing aggregate composition findings, separately execute the
   predeclared human-reference accuracy gate or document an approved amendment.

## Protocols

- [`../../../../protocols/a5-a8-team-page-coding.md`](../../../../protocols/a5-a8-team-page-coding.md)
- [`../../../../protocols/a5-a8-slide-text-ocr-rerun.md`](../../../../protocols/a5-a8-slide-text-ocr-rerun.md)
