# AI blind-review technical pilot

## Outcome

The live Terra-medium pilot completed all 18 fresh turns for two official pairs: P001 (27 total PDF pages) and the long-form P148 pair (98 total PDF pages). All 16 rubric tasks completed before either of the two classification tasks became claimable.

After predictions were sealed, the separate administrator key showed that the AI classified both pairs correctly: P001-X as A8 and P148-Y as A8. The human reviewer classified P001 correctly and P148 incorrectly. This two-pair result is only a technical pilot, not an accuracy estimate.

## Isolation and fidelity checks

- Original PDFs were copied into immutable managed storage and retained with their SHA-256 fingerprints.
- Every page was rendered in source order at 1100 px width through macOS PDFKit.
- Rendered pages were visually inspected and then cached once per document for reuse across isolated turns.
- Each informational, logical, presentational, and overall score used a new ephemeral Codex thread.
- The classification package contained only the X/Y PDFs and extracted text; it contained no rubric results or ground truth.
- Overall was evaluated as its own independent 1-7 rubric, not calculated from the other three scores.
- The exported AI CSV uses the human report's 21-column schema, while actual-wave and correctness fields stay empty before a separate comparison.

## Measured run shape

| Phase | Pair | Turns | Input tokens | Output tokens | Provider duration |
|---|---:|---:|---:|---:|---:|
| Rubric | P001 | 8 | 244,631 | 2,363 | 98.1 s |
| Classification | P001 | 1 | 43,630 | 343 | 14.6 s |
| Rubric | P148 | 8 | 541,296 | 3,084 | 146.3 s |
| Classification | P148 | 1 | 118,300 | 272 | 91.1 s |
| **Total** | **2 pairs** | **18** | **947,857** | **6,062** | **350.0 s** |

The full 162-pair run will contain 1,458 turns and 33,400 page-presentations. Scaling the measured pilot by page-presentations suggests roughly 51 million input tokens, although the actual total will vary with slide density and extracted-text length.

## Pilot predictions

| Pair | AI A8 guess | AI confidence | Ground truth after seal | Human guess | Result |
|---|---:|---:|---:|---:|---|
| P001 | X | 3/5 | X | X | AI correct; human correct |
| P148 | Y | 4/5 | Y | X | AI correct; human incorrect |

The P148 classifier chose Y as A8 even though its independent overall rubric score was lower than X (3 vs. 4), which is consistent with the classifier not receiving the rubric scores.
