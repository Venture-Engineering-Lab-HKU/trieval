# How Configuration Changes TriEval Results

## Executive Summary

- **Model choice changed the mean score by 15.4 points.** Gemini 2.5 Flash scored highest at **77.3**; Gemini 3.6 Flash scored **61.9**.
- **Prompt wording changed scores by only 2.7 points.** The structured prompt performed best, and additional complexity did not consistently improve scores.
- **Persona strictness had the largest individual effect.** A high-strictness persona scored the same decks **16.3 points lower** than a low-strictness persona.
- **PDF representation reduced scores by as much as 13.1 points.** Original PDFs averaged **69.1**, compared with **56.0** for linear text.

## Changing the Model

| Gemini model | Mean score | Change vs Gemini 3 Flash Preview |
| --- | --- | --- |
| gemini-2.5-flash | 77.3 | 5.8 |
| gemini-3.5-flash-lite | 71.8 | 0.3 |
| gemini-3-flash-preview | 71.5 | 0 |
| gemini-3.5-flash | 64.1 | -7.4 |
| gemini-3.6-flash | 61.9 | -9.5 |

The model was a major source of variation. Gemini 3.5 Flash Lite and Gemini 3 Flash Preview produced nearly identical averages, while Gemini 3.5 Flash and Gemini 3.6 Flash scored substantially lower.

## Changing the Prompt

| Prompt design | Mean score | Change vs structured prompt |
| --- | --- | --- |
| p3_structured | 70.4 | 0 |
| p1_plain | 69.1 | -1.3 |
| p4_evidence_first | 68.8 | -1.6 |
| p5_engineered | 68 | -2.4 |
| p2_anchored | 67.7 | -2.7 |

Prompt design had the smallest effect. The relationship was not monotonic: the most engineered prompt did not perform best.

## Changing the Persona

| Persona attribute | High minus low (points) | Average absolute effect |
| --- | --- | --- |
| strictness | -16.3 | 16.3 |
| risk_tolerance | 7.9 | 7.9 |
| evidence_orientation | -6.6 | 6.6 |
| visual_sensitivity | 0.7 | 5.6 |
| experience | -1.7 | 2.3 |

Strictness mattered most. Risk tolerance and evidence orientation also changed scores meaningfully, while visual sensitivity and experience had smaller average effects.

## Changing PDF Representation

| PDF representation | Mean score | Change vs original |
| --- | --- | --- |
| original | 69.1 | 0 |
| visuals_layout | 60.5 | -8.5 |
| text_layout | 59.2 | -9.9 |
| text_linear | 56 | -13.1 |

Original PDFs performed best. Spatial text outperformed linear text by **3.2 points**, showing that sequencing and layout carry information beyond the words alone. Visual-only results depended heavily on how much meaning remained in charts and images.

## Qualitative Findings

The written evaluations moved in the same direction as the scores. Visual-only decks triggered missing-content concerns, high-strictness personas demanded more investor-ready synthesis, and prompt variations mainly changed emphasis rather than the underlying conclusion.

## Overall Conclusion

The strongest effects were **persona strictness (16.3 points)**, **model choice (15.4 points)**, and **PDF representation (13.1 points)**. Prompt design had a much smaller effect (**2.7 points**). TriEval comparisons are therefore most reliable when the model, persona, and PDF-processing method remain fixed.

These results come from seven varied pitch decks with one evaluation per condition. They demonstrate configuration sensitivity in this experiment, not the proprietary reason inside Gemini that caused the differences.
