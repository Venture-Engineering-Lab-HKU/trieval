# Dr. Li A5 vs A8 Evaluation - Requirements Plan

## Plain-English Problem Statement

For each startup team, compare the A5 pitch deck with the A8 pitch deck.

- A5 = before the peer/self-evaluation intervention.
- A8 = after the intervention.
- The research question is: what changed in the content quality, evidence, business logic, and presentation of the pitch deck after the intervention?

The required output is not just a summary. It should be a structured evaluation dataset and memo that let Dr. Li compare A5 vs A8 across teams.

## What Dr. Li Is Asking For

### Per-deck measurements

For A5 and A8 separately, capture:

- Page count.
- Count of pure-picture slides.
- Count of infographic slides.
- Business model summary in about 100 words.
- Target customers.
- Proposed solution.
- Count of quantitative evidence claims supported by data.
- Total addressable market, if stated.
- 5-year revenue projection, if stated.

### A5 vs A8 judgment

For each team, judge whether A8 changed from A5 in:

- Targeted users.
- Identified user needs.
- Narrative style used to explain user needs.
- Existing solution or competitor framing.
- Proposed solution.
- Solution demo quality.
- Overall aesthetics.
- Roadmap or future development.
- Business logic.
- Quantitative evidence-supported claims.
- Business pitch components added or deleted.

### Proof that the model read the full PDF

For every analyzed deck, include audit evidence:

- Local PDF path.
- Page count.
- File size, and ideally a file hash.
- Model name and run timestamp.
- Confirmation that the full PDF file was submitted, not only extracted text or selected pages.
- Any failure or manual-repair note.
- Optional stronger proof: page-level coverage rows showing every page number was processed.

## Existing Workspace Status

The workspace already contains:

- A merged 159-row A5/A8 coding dataset:
  `working_analysis/vcdeck_analysis/final-159-codebook-merged-current-assignment/pitch_deck_35_variable_coding_dataset.csv`
- A fresh 42-team Gemini run:
  `working_analysis/vcdeck_analysis/assessment-42-codebook-gemini-2.5-flash-no-justifications/pitch_deck_35_variable_coding_dataset.csv`
- Earlier page/text/visual extraction outputs and reports.

The current dataset already covers several comparison variables, including page count, section additions, substantial revisions, target customer specification, quantitative data added, visual design overhaul, slide count changes, and change summaries.

## Gap vs Current Output

The current output does not directly provide all of Dr. Li's new requested fields. Missing or incomplete fields include:

- Pure-picture slide count.
- Infographic slide count using the new definition.
- 100-word business model summary.
- Target customer summary as free text.
- Proposed solution summary as free text.
- Exact count of quantitative evidence claims.
- Extracted TAM value.
- Extracted 5-year revenue projection.
- Detailed judgment fields for existing solution, demo quality, roadmap, aesthetics, and narrative style.
- Explicit full-PDF-read proof columns.

## Recommended Resolution

Create a new deliverable dataset rather than trying to force the old 35-variable dataset to answer the new rubric.

Recommended files:

- `dr_li_a5_a8_evaluation.csv` - one row per team, with A5 fields, A8 fields, and A5-vs-A8 judgment fields.
- `dr_li_a5_a8_page_audit.csv` - one row per deck page, proving page coverage and supporting visual counts.
- `dr_li_a5_a8_method_memo.md` - short explanation of definitions, model used, and limitations.

## Practical Model Strategy

Use one reliable model for the main run, preferably Gemini because this workspace already has Gemini pipeline outputs.

If Dr. Li literally requires multiple models, run the same schema on a small validation sample across 2-3 models and compare agreement. Running Kimi, Grok, Claude, ChatGPT, DeepSeek, Gemini, and Poe for all decks is a separate multi-provider infrastructure project. Also, Poe is a platform, not a single model.

## Definition Rules To Lock Before Running

- Pure-picture slide: a slide where the main content is one or more photos/images and there is little or no analytical text, chart, table, or diagram.
- Infographic slide: a slide where text, icons, numbers, diagrams, or layout combine into one explanatory visual. Simple photos, ordinary charts, and normal bullet slides do not count.
- Quantitative evidence claim: a numeric claim that supports the business argument, such as market size, customer survey result, revenue, growth, pricing, traction, population share, cost savings, or forecast. Decorative numbers and page numbers do not count.
- TAM: only record if the deck states a total market size or equivalent total opportunity.
- 5-year revenue projection: only record if the deck includes a year-by-year or fifth-year revenue forecast. Otherwise mark `not stated`.

## Immediate Next Step

Build or modify a script that reads the paired A5/A8 PDFs and outputs the new schema above, using the existing pair mapping and PDF paths from the merged 159-row dataset.
