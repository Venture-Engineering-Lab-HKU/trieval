# A5/A8 team-page visual coding and human-machine validation

**Status:** two non-LLM outputs invalidated; Codex desktop workflow implemented; provider-backed corpus run pending  
**Requested:** August 8-9, 2026  
**Study:** A5/A8 paired-deck research

## Objective

Build a defensible measure of the people presented to evaluators on each pitch
deck's team page. The study must distinguish founding-team members from advisors,
count people rather than titles, retain the exact titles shown, identify C-suite
members by name, and compare a manual reference set with a multimodal model.

This is a visual-coding study. Extracted text may be used to triage pages, but it
is not evidence that a team page is absent and it cannot replace inspection of
the rendered page.

## August 11 implementation note

The 313-deck source frame was checksum-verified. Its flattened OCR/title
composition output failed a 0/3 reviewer spot check and was invalidated. A second
local Apple Vision/layout candidate was then rejected by the reviewer as still
unreliable without LLM interpretation; its fields are also invalidated.

The active operational workflow is the locked **Team Composition Audit** in
Trieval Desktop. Each PDF is reviewed in two independent fresh Codex threads
using every ordered rendered page plus extracted text. Core structured
disagreement triggers a third fresh-thread adjudication and a persistent review
flag. Validation requires named people, printed titles, page evidence, count
reconciliation, null absence, explicit C-suite titles, and advisor separation.
The implementation checkpoint did not execute the private corpus, so no new
composition data or agreement metric is claimed here.

## Analysis frame and source readiness

- The supplied scored roster contains 166 teams. Of these, 157 have an A8 deck
  and evaluation data, 156 also have an A5 deck, and nine have neither deck.
- The intended full frame is therefore 313 deck observations: 157 A8 and 156 A5.
- The official ZIP audit contains 340 structurally valid PDFs and a curated
  162-pair source key. Deterministic name matching locates 153 of the 157 target
  A8 teams directly, three through declared aliases, and ReadDee through the
  unmatched A8 source. The same 156 paired sources cover the A5 frame.
- The declared aliases are `S C M Technologies Co., Ltd.` to
  `S C M Technologies`, `S2S Selected : Personalized Food` to `S2S Selected`,
  and `Wellios Company Limited` to `Wellios`.
- For a duplicated wave, use the curated/version-1 decision and record that an
  alternative exists. Never average versions or overwrite the retained source.

The source-coverage mapping must still be exported and checksum-verified before
coding begins. A filename match alone is not final provenance.

## Required study sequence

### 1. Freeze inputs and decisions

Create a source-coverage table for the 157 target teams with canonical team name,
cohort, wave, selected source filename, SHA-256, selection reason, and any alias
or duplicate-version decision. Confirm the exact multimodal model identifier and
log the provider-returned version for every call.

Resolve these two specification conflicts before the first coded result is
treated as final:

1. The message asks for a manual check of 10 A8 decks, while the signed coding
   instruction requires 20 decks across all four cohorts and at least three
   image-only team pages. The 20-deck reliability gate is the controlling design
   unless Dr. Li explicitly replaces it.
2. The message asks for females and their titles, but the supplied codebook has
   no gender field or inference rule. Actual gender must not be inferred from a
   name or photograph. If the research question is about perceived presentation,
   define and approve that construct explicitly before coding; otherwise keep
   gender as `unknown` and report the limitation.

### 2. Manual reference pilot

Select 20 decks across all four cohorts, including at least three that appear to
have image-only team pages. A human coder inspects rendered pages without model
assistance and records the deck-level and person-level outputs below.

### 3. Machine interpretation of the same 20 decks

Send every ordered rendered page plus extracted text for one deck per fresh
Codex app-server thread; do not rely on a heuristic to select the team page.
Run two independent extraction threads and a third adjudication thread whenever
their core structured fields differ. Require the model to list every person,
name, printed title, assigned category, page, and classification basis before
returning totals. Save every raw structured pass and log the exact model,
thread/turn identifiers, duration, usage, parse status, and retry reason. The
earlier local heuristics are invalidated and must not serve as the comparator.

### 4. Agreement gate

Compare manual and machine results on the same 20 decks. Report at minimum:

- exact agreement and mean absolute error for `n_founding_team`;
- exact agreement and mean absolute error for `n_advisors`;
- agreement on team-page presence and image-only status;
- person-level differences in membership category, printed title, and C-suite
  classification; and
- a row-by-row disagreement table with an adjudicated reason.

If exact agreement on `n_founding_team` is below 85%, stop and submit the
disagreement set. Do not proceed to the remaining decks.

### 5. Full coding and independent reliability

After approval, code the remaining observations to reach the 313-deck frame.
Then have a second human independently code a seeded random sample of 30 decks.
Report exact agreement and an appropriate chance-corrected/count agreement
statistic for founding-team and advisor counts. Flag every genuine solo-founder
case by team name for adjudication.

## Coding rules

Apply the supplied codebook in this order:

1. Count distinct people, never title tokens. `Co-founder & CEO` is one person.
2. Explicit group labels such as Advisor, Mentor, Board, or Investor control.
3. If there is no group label, individual titles control. Founder and operating
   roles count as founding team; advisor/mentor/board/investor roles count as
   advisors.
4. Use layout only as a last resort and reduce confidence to 2.
5. If still unresolved, use `unclear`; do not force a person into either count.
6. Contact-only pages, cover portraits, and quotes on non-team slides are not
   team pages.
7. Combine consecutive team pages and de-duplicate people across them.
8. Image-only pages must be coded visually. Low resolution requires confidence 1
   and a note.

## Output contract

### Deck-level table

Produce one row per team and wave using the exact required columns:

```text
team_name,wave,team_page_present,team_page_numbers,team_page_is_image_only,n_founding_team,n_advisors,n_unclear,n_with_photo,n_with_title,n_with_prior_employer,founder_titles,advisor_titles,confidence,notes
```

### Person-level companion table

The original deck-level table cannot answer who the C-suite members are or
support an auditable female-title analysis. Produce a second, long table with one
row per person-page appearance:

```text
team_name,wave,source_pdf_filename,team_page_number,person_name_as_printed,person_category,title_as_printed,title_normalized,is_c_suite,c_suite_title,gender_code,gender_evidence,with_photo,prior_affiliation,coder_type,model_family,model_version,confidence,notes
```

- `person_category`: `founding_team`, `advisor`, or `unclear`.
- `is_c_suite`: derive from an explicit `Chief ... Officer` title or an approved
  standard abbreviation such as CEO, CTO, COO, CFO, CMO, CPO, CIO, CSO, CRO,
  CHRO, CLO, or CDO. `Founder`, `Co-founder`, and `Head of ...` alone are not
  C-suite titles.
- `gender_code` and `gender_evidence`: provisional until the construct and
  evidence rule are approved. Default to `unknown`; never assert actual gender
  from appearance or name.
- Human and machine rows must be distinguishable through `coder_type`. Machine
  metadata is blank for human rows.

Before delivery, reconcile the person table back to every deck-level count.

## Data and repository layout

Keep participant PDFs and rendered pages out of Git. Do not overwrite the
current English-only extraction snapshot.

```text
data/raw/a5-a8/team-page-coding-2026-08/         immutable source references
data/interim/a5-a8/team-page-coding-2026-08/     private PDFs, machine/person rows, manual drafts
data/processed/a5-a8/team-page-coding-2026-08/   coverage, aggregate QA, validation, agreement summary
data/exports/a5-a8/team-page-coding-2026-08/     approved delivery CSVs and memo
research/studies/a5-a8/pipelines/team-page-coding/ reproducible code
research/studies/a5-a8/evidence/team-page-coding/ reviewed plans and aggregate QA only
```

Every derived file must record its parent checksum and generating command. Raw
model responses are immutable and must never be overwritten.

## Stop conditions

Stop and request adjudication when the founding-team exact-agreement gate fails,
categories do not fit a substantial share of the pilot, a likely solo founder is
found, or gender/C-suite rules remain materially ambiguous. Do not convert those
cases into confident guesses.
