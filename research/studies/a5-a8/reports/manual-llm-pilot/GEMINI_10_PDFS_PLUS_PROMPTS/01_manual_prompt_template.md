# Manual LLM Evaluation Prompt - Full 10 Deck Matrix

Use this prompt after uploading the files from this folder.

Recommended Gemini workflow:

1. Upload the 10 PDF files first.
2. Then upload these 3 prompt/reference files:
   - 01_manual_prompt_template.md
   - 02_judge_personas.md
   - 03_rubric.md
3. Run the task in the same chat.

Do not use zip files. The PDFs must be uploaded as actual PDFs.

## Required Run Setup

Set this value before running:

```text
repeat_number: 1
```

For the second independent run, open a fresh chat/session with no memory and change it to:

```text
repeat_number: 2
```

## Non-Negotiable Task

You must evaluate EVERY uploaded PDF with EVERY judge listed in `02_judge_personas.md`.

This folder contains 10 PDFs and 5 judges, so you must return exactly:

```text
10 decks x 5 judges = 50 evaluation records
```

Do not choose one representative judge per deck.
Do not summarize one deck only.
Do not skip any judge.
Do not skip any deck.
Do not create files or say files were generated. Return the output directly in this chat.

If any PDF cannot be read, still return a record for every judge for that deck and set `status: error`.

## Evaluation Instructions

For each deck-judge pair:

1. Read the actual PDF visually.
2. Use all visible evidence: text, charts, screenshots, diagrams, slide hierarchy, product visuals, and design quality.
3. Apply exactly one judge persona from `02_judge_personas.md`.
4. Apply the rubric from `03_rubric.md`.
5. Score only what is visible in the deck. Do not invent facts.

## Required Output Format

Return one markdown section per deck.

Inside each deck section, return exactly 5 compact records, one for each judge.

Use this exact field structure for every record:

```text
deck_file:
judge_id:
judge_name:
repeat_number:
status: complete | error
overall_score_0_100:
recommendation: yes | borderline | no
investor_readiness_0_10:
evidence_traction_0_10:
narrative_emotion_0_10:
risk_execution_0_10:
visual_deck_quality_0_10:
strengths:
- ...
- ...
- ...
concerns:
- ...
- ...
- ...
recommendations:
- ...
- ...
- ...
slide_references:
persona_effect_notes:
```

## Standard Output Example

```text
## D01_baccom.pdf

### Record 1 of 50
deck_file: D01_baccom.pdf
judge_id: J01_EARLY_STAGE_VISION
judge_name: Early-Stage Vision Investor
repeat_number: 1
status: complete
overall_score_0_100: 72
recommendation: borderline
investor_readiness_0_10: 7
evidence_traction_0_10: 6
narrative_emotion_0_10: 8
risk_execution_0_10: 6
visual_deck_quality_0_10: 7
strengths:
- Clear problem and customer pain.
- Strong founder-market fit.
- Good early visual proof.
concerns:
- Unit economics are not fully shown.
- Scaling plan is still thin.
- Competitive moat is unclear.
recommendations:
- Add CAC/LTV and revenue assumptions.
- Show stronger traction evidence.
- Clarify the defensibility.
slide_references: Slides 3, 7, 11, 14
persona_effect_notes: This judge tolerated early incompleteness because the upside and founder insight were strong.
```

## Final Completeness Check

At the end of the response, include this checklist:

```text
Completeness check:
- PDFs evaluated: 10
- Judges per PDF: 5
- Total records returned: 50
- Repeat number used: [1 or 2]
- Any unreadable PDFs: [list or none]
```

If `Total records returned` is not 50, the answer is invalid and must be continued until all missing deck-judge pairs are included.

## Rules

- Keep every run independent. Do not use memory from earlier runs.
- Score the actual deck, not the idea in isolation.
- Mention visual evidence where it affects the evaluation.
- If information is missing, say it is missing.
- Use numeric scores only. Do not use N/A unless `status: error`.
- Keep the output concise enough to fit in one response, but do not omit any required record.
