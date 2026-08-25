# Final A8 team-composition results

This directory contains the canonical output from the completed provider-backed
visual audit of all 157 locally available A8 pitch-deck PDFs.

- `a8-team-composition-final.xlsx`: deck summary and person-level evidence sheets.
- `a8-team-composition-final.csv`: deck-level summary table.
- `a8-team-composition-final.json`: complete structured results and pass provenance.
- `a8-team-composition-final.pdf`: printable result summary.

Method: every PDF page was rendered at 1,100 px and supplied in order to two
independent fresh Codex threads using `gpt-5.6-terra` at medium reasoning. A
third fresh visual pass adjudicated structured disagreements. Counts are derived
from the named person arrays. Advisor-only people cannot be startup founders or
startup C-suite members. Absent or uncertain team evidence uses null counts,
never a numeric zero.

Run result: 157 completed, 0 failed. Seventy decks are intentionally flagged for
manual confirmation, including 68 third-pass adjudications. Use
`research/reports/team-composition-a8-visual-audit/report.html` for that review.

Do not substitute or merge values from the earlier OCR-only or local Apple Vision
team-composition candidates; both are formally invalidated in the experiment
register.
