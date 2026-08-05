# TriEval Initial Provider Smoke Test

## Test scope

- One deck: SnapPink
- Input: identical linearized text without visual layout
- Judges: expert, peer, and crowd
- Models: Gemini 3.5 Flash, GPT-5.6 Terra with medium reasoning, and DeepSeek V4 Pro
- Five TriEval rubrics scored together in each call

## Overall scores

| Model configuration | Expert | Peer | Crowd | Mean | Judge range |
|---|---:|---:|---:|---:|---:|
| Gemini 3.5 Flash | 60.0 | 68.0 | 58.0 | 62.0 | 10.0 |
| GPT-5.6 Terra, medium | 45.2 | 61.2 | 57.0 | 54.5 | 16.0 |
| DeepSeek V4 Pro | 50.0 | 68.6 | 50.0 | 56.2 | 18.6 |

## Initial findings

- The peer judge produced the highest score on every tested model.
- Judge type changed the score by 10.0 to 18.6 points on the same deck and input.
- Gemini produced the narrowest judge range; DeepSeek produced the widest.
- GPT's expert judge was substantially stricter than its peer and crowd judges.
- The visual-quality scores remained limited because the common baseline intentionally contained no visual layout.
- This single-deck smoke test verifies that the protocol works; it is not sufficient for model or judge conclusions.

## Budget status

| Provider | Cumulative guarded spend |
|---|---:|
| Gemini | $0.0655 |
| OpenAI | $0.0430 |
| DeepSeek | $0.0190 |
| Total | $0.1275 |

The guarded total includes a $0.047 conservative reserve for early failed-format calls whose exact usage was not returned to the runner. Every provider remains far below the $4 cap.

## Pending providers

- Claude requires `ANTHROPIC_API_KEY`.
- Inkling requires `TINKER_API_KEY`.
- Fable is prohibited by the runner configuration.
