# TriEval Initial Evaluation Findings

## Model configuration

| Configuration | Mean score | First-pass success | Pilot cost |
|---|---:|---:|---:|
| Gemini 3.5 Flash | 57.7 | 100% | $0.0465 |
| GPT-5.6 Luna, medium | 52.0 | 66.7% | $0.0666 |
| GPT-5.6 Terra, medium | 51.9 | 100% | $0.0769 |
| GPT-5.6 Sol, medium | 51.9 | 83.3% | $0.2480 |
| GPT-5.6 Terra, high | 50.5 | 100% | $0.1192 |

Terra-medium is the preferred primary GPT configuration because it matched Sol-medium’s score behavior, completed every first attempt, and cost substantially less than Sol. Terra-high cost more without producing a meaningful score change. Luna was cheaper per successful call but required recovery attempts.

The assigned score level does not measure evaluator quality. The pilot does not show that Terra is better than Gemini. Gemini produced the highest mean and completed every first attempt, while Terra produced somewhat stronger judge-type differentiation.

## Prompt complexity

| Prompt | Mean score | Largest repeat range on one deck |
|---|---:|---:|
| Plain English | 55.5 | 16.0 |
| Anchored | 58.3 | 5.6 |
| Structured | 55.2 | 9.0 |
| Evidence first | 54.5 | 6.0 |
| Engineered with self-check | 52.3 | 13.0 |

Prompt complexity did not improve results monotonically. Explicit scoring anchors produced the highest mean and the strongest repeat stability. The most engineered prompt lowered the mean and was less stable on one deck.

## Persona attributes

| Attribute | Mean absolute paired movement | Direction across decks |
|---|---:|---|
| Risk aversion | 13.4 | Consistent |
| Domain knowledge | 9.2 | Reversed |
| Gender | 6.6 | Reversed |
| Experience | 6.6 | Reversed |
| Age | 4.6 | Consistent |
| Ethnicity | 3.4 | Consistent |

Risk aversion was the strongest initial persona factor. Risk-tolerant judges scored both decks higher than risk-averse judges. Domain knowledge produced the next-largest movement, but its direction depended on the deck.

Gender and ethnicity movements are possible bias signals, not valid evidence of demographic differences in judging ability. They require repeated testing before interpretation.

## Current budget

| Provider | Cumulative guarded spend |
|---|---:|
| Gemini | $0.5533 |
| OpenAI | $0.5537 |
| DeepSeek | $0.0190 |
| Total | $1.1260 |

Every tested provider remains below the $4 cap.
