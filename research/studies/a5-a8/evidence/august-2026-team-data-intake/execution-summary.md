# August 2026 team-data reprocessing result

## Decision: machine composition output invalidated

The `local_bilingual_ocr_title_heuristic_v1` composition output failed direct
semantic review on August 11, 2026 and must not be used. The reviewer checked
three decks and found the founding-team count wrong in all three (0/3 exact),
including false zero-team outputs and a deck where advisors were detected while
the founding team was missed. The previously reported team-page, founder,
advisor, C-suite, female, and aggregate composition values are withdrawn.

The failure does not invalidate the source inventory or OCR corpus. All 340
source PDFs and 6,834 pages remain checksum/page reconciled, and the target frame
remains 313 decks: 156 A5 and 157 A8 across 157 teams. No deck or derived deck
content was sent to an external provider during this reprocessing run.

## Root cause

1. The parser used flattened OCR text and lost the visual relationship between
   a headshot, person name, printed title, and section heading.
2. It treated nearby role phrases as people, so affiliation text such as a CEO
   title on an advisor card could be misclassified as an operating founder.
3. It did not make page- or region-level `Advisor` headings control category.
4. It emitted zero when evidence was missing instead of abstaining with `null`.
5. Structural validation checked row counts and arithmetic but not semantic
   accuracy against visually reviewed decks.
6. The first review HTML prefilled human fields from invalid machine guesses,
   creating confirmation-bias risk. That behavior has been removed.

## Valid retained work

- 340/340 source PDFs and 6,834/6,834 pages processed with zero OCR failures.
- Native text on 6,427 pages; OCR text on 6,805 pages.
- Thai OCR characters on 5,295 pages.
- OCR-only recovery on 398 pages and substantive OCR on 858 native-sparse pages.
- Mean page-level valid-word OCR confidence of 81.0.
- A checksum-backed 313-deck target map and local PDF review package.

These facts concern document availability and text recovery only. They do not
establish team composition.

## Repaired review workflow

`data/interim/a5-a8/team-page-coding-2026-08/manual-review.html` now displays a
red invalidation notice, withdraws the old counts, and starts all human fields
blank. Existing browser-local edits are preserved. The machine-approval action
has been removed.

## Second invalidation: local rendered-page candidate

All 313 target decks were revisited locally across 1,847 rendered candidate
pages. Every page in the deterministic 10-A8 gate decks was rendered. Apple
Vision text boxes and face rectangles were combined with spatial name-title
binding and page-heading context. Advisor headings control category, and
missing evidence is represented as `null`, never zero. No deck content was
uploaded.

The quarantined candidate produced 129 high-confidence dispositions, 70 medium-
confidence dispositions, and 114 abstentions, with no zero-count emissions.
Those are parser dispositions, not measured accuracy or composition results.
On August 11, 2026 the reviewer reported that this replacement was still a
failure and rejected non-LLM interpretation as a basis for trusted output. The
candidate is therefore invalidated without publication or aggregation.

The following development checks demonstrated intended corrections but did not
establish dataset validity:

- Davoy Tech A5: 2 founders/team members — LIN (CEO) and ZAC (CTO).
- DC Globe A5: 4 team members — Kreingkrai Kanjanapokin (Co-Founder),
  Kannika Butphrom (Co-Founder), Thayakorn Sriwongsa (Software Engineer), and
  Rujirapran Indravichien (UX UI).
- DeepInvest A5: 5 core team members and 4 advisors. Niran Pravithana's printed
  `CEO at AVA Advisor` title remains advisor evidence because it appears under
  the Advisor heading.
- Direct A8 checks recovered Avalon (3), Tistek (8), HealthTAG (6), and PetPaw
  (5); PetPaw bullet-point experience text is excluded from the person count.

The review HTML remains available as an audit artifact with blank human fields.
It is no longer the active recovery path.

## Active replacement: Codex Team Composition Audit

Trieval Desktop now provides a locked `team-composition-codex-v1` workflow. For
each PDF, two independent fresh Codex threads receive all ordered rendered pages
plus extracted text. The application compares their structured findings and
launches a third fresh-thread adjudication whenever core fields differ.

The result contract requires named people, printed titles, page numbers,
classification evidence, and reconciled counts for total team, founding team,
startup C-suite, advisors, and female-presenting team members. Missing or
uncertain team presence is `null`, never zero. Advisor-only cards cannot enter
startup founding-team or C-suite counts. Female presentation is an observational
deck coding field with an explicit evidence basis, not a gender-identity claim.

No new composition result is reported here because a provider-backed corpus run
has not been executed as part of this implementation checkpoint. The desktop
workflow stores pass-level provenance, flags every adjudicated disagreement for
review, and exports a deck summary plus person-level evidence.
