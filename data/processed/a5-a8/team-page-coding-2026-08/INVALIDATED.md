# INVALIDATED — do not use either non-LLM composition output

The `local_bilingual_ocr_title_heuristic_v1` team-page interpretation failed a
direct semantic spot check on August 11, 2026. The reviewer found founding-team
counts wrong in all three decks checked (0/3 exact), including false zero-team
outputs and a case where advisors were counted while the founding team was
missed.

The affected machine counts, titles, C-suite fields, advisor fields, and
aggregate totals are withdrawn. The underlying PDF inventory, checksums, page
reconciliation, and bilingual OCR corpus remain valid; they do not establish
semantic team composition.

The raw heuristic outputs are retained only as an audit trail in the private
interim directory. They must not be cited, compared, or treated as missingness.
In particular, a machine value of zero is not evidence that a deck has no team
page or no founding team.

The manual-review HTML starts human fields blank and labels its page hints as
unvalidated. That page is retained only as an audit artifact; it is not the
active extraction workflow.

The subsequent `local_rendered_page_apple_vision_layout_v1` candidate is also
invalidated. On August 11, 2026, the reviewer reported that the replacement was
still a failure and explicitly rejected non-LLM interpretation as a basis for
trusted composition data. Its 129 high-confidence, 70 medium-confidence, and
114 abstained dispositions describe parser behavior only; none is validated
team composition and none may be published or aggregated.

The active replacement is the locked `team-composition-codex-v1` workflow in
Trieval Desktop. It sends every ordered rendered page to two independent fresh
Codex threads, checks that all counts reconcile to named people and printed
titles, and uses a third fresh thread when the structured passes disagree. A
missing or uncertain team page remains `null`, never zero; advisors are always
kept outside startup founding-team and C-suite counts.
