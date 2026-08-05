# Official 162-pair ZIP audit

Generated on 2026-08-01 from the eight cohort ZIP archives in `Cohorts/` and matched against `162 Teams - Pitch Decks' URL.xlsx - Sheet1.csv`.

## Result

- Official roster teams: 162
- Extracted files: 348
- PDF files: 340
- Structurally valid PDFs: 340
- Invalid PDFs: 0
- Roster teams with both Week 5 and Week 8 candidates: 162
- Unambiguous pairs before duplicate curation: 150
- Teams with duplicate candidates: 12, all in cohort 4
- Source PDFs outside the official roster: 3, each present for only one wave

## Cohort coverage

| Cohort | Official teams | Week 5 source PDFs | Week 8 source PDFs | Curated pairs |
|---|---:|---:|---:|---:|
| 1 | 39 | 39 | 39 | 39 |
| 2 | 26 | 26 | 26 | 26 |
| 3 | 48 | 48 | 48 | 48 |
| 4 | 49 | 55 | 59 | 49 |
| **Total** | **162** | **168** | **172** | **162** |

## Duplicate decisions

The original extracted files were not changed. The curated dataset selected one deck per wave using the following decisions:

| Team | Wave | Selected file | Excluded alternative |
|---|---|---|---|
| ArokaGO | Week 8 | `C4_002_ArokaGO_A8.pdf` | One-page pitching/video link PDF |
| Bio ink Co.,Ltd. | Week 8 | `C4_006_Bio ink Co.,Ltd._A8ppt.pdf` | 24-page combined executive-summary/submission export |
| Blue Oak | Week 5 | `C4_008_Blue Oak_A5 v2.0.pdf` | One-page supplemental PDF |
| Geerang | Week 8 | `C4_017_Geerang_A8(1).pdf` | One-page supplemental PDF |
| HEKA (ThaiFit) | Week 8 | `C4_021_HEKA (ThaiFit)_A8.pdf` | One-page pitching-video PDF |
| Jaifull | Week 8 | `C4_024_Jaifull by NEXEP Health Solutions_A8.pdf` | One-page video PDF |
| Modgut | Week 5 | `C4_030_modgut_A5.pdf` | One-page VDO PDF |
| PairCare | Week 5 | `C4_037_PairCare_A5 (Pitch deck).pdf` | One-page supplemental PDF |
| PairCare | Week 8 | `C4_037_PairCare_A8 (2).pdf` | Same deck with an extra video-link page |
| Planet C | Week 8 | `C4_038_Planet C_A8 V2.pdf` | One-page supplemental PDF |
| PolarBear100X | Week 5 | `C4_040_PolarBear100X_A5.pdf` | Byte-identical duplicate |
| S C M Technologies | Week 8 | `C4_045_S C M Technologies_A8(1).pdf` | One-page supplemental PDF |
| SABLE | Week 8 | `C4_047_SABLE_A8 (1).pdf` | Byte-identical duplicate with an `A98` filename typo |

## Source PDFs outside the official roster

- `C4_020_Happy Ground Co,.Ltd_A5.pdf` — Week 5 only
- `C4_056_ToBeJourney_A5.pdf` — Week 5 only
- `C4_042_ReadDee_A8.pdf` — Week 8 only

## Outputs

- `summary.json` — top-level counts
- `pdf-manifest.json` — path, size, page count, SHA-256, and validation status for every source PDF
- `pair-audit.json` — roster matching and all candidate paths
- `../../downloads/official-162-pairs-v1/selection-manifest.json` — exact selected source file and decision for every curated pair

The curated source dataset is complete but is intentionally **not** marked blind-ready or redaction-ready. Filename anonymization and removal of time-related content are separate processing steps that must happen before grading.
