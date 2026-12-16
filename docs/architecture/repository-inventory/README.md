# Repository inventory

Generated: 2026-12-16T09:01:08.250Z. Working-tree source fingerprint: `121599ea86482c204980bb6b16df0b576442e116c7d489f752a34adf659cbcb5`.

4,412 files; 677 folders; 244,439,661 bytes; 1006 measured source files; 244,977 code lines (cloc 2.06).

## Complete reports

- [Folder tree](folders.md) — every in-scope folder, including empty ones; counts/bytes are recursive.
- [Folder statistics](folder-summary.csv) — recursive and direct-file counts, lines and bytes.
- [All files by code lines](files-by-code-lines.csv) — descending cloc code estimates; non-code/binary files remain listed with unknown code counts after source files.
- [All files by text lines](files-by-lines.csv) — descending physical line count, then descending bytes, then path.
- [All files by byte size](files-by-size.csv) — descending bytes, then path.
- [Source files by code lines](source-files-by-code-lines.csv) — descending comment-aware code estimate, then text lines/bytes/path.
- [Web source by code lines](web-source-by-code-lines.csv) — same ranking, restricted to `apps/web/src`.
- [Web routes](web-routes.csv) — filesystem page, layout and API route entries; not proof of authorization or live availability.
- [Complete machine-readable inventory](inventory.json) — definitions, file hashes, exact bytes, folder totals and excluded listed paths.

## Scope and counting rules

The complete Git-visible working tree is counted: tracked files plus non-ignored new files. Existing dirty edits are included. Versioned research, published artifacts, JSON/CSV datasets, lockfiles, docs and binaries are not silently dropped. Git-ignored files, dependencies, caches, build outputs, private environment/key material and this generated report directory are excluded. The output directory is excluded to avoid recursive self-counting; its parent folders remain listed. No symlink is traversed. Any Git-listed exclusion is recorded in `inventory.json`; ignored paths are not enumerated.

`lines` is a physical UTF-8 text-line count, including blanks/comments and the last line when it lacks a newline. Binary/non-UTF8/symlink counts are blank in CSV and null in JSON, not fake zero LOC. `code_lines` comes from cloc's language-aware blank/comment filtering for source extensions, Makefiles and Dockerfiles. It includes tests, SQL, markup and research scripts; it is not a count of executable statements. JSON/CSV/Markdown/configuration text is not reclassified as application code. cloc does not deduplicate identical files. No recognized nonempty source file may be silently skipped. Sizes are exact bytes, not disk allocation or compressed transfer size. Folder totals overlap because parent totals include descendants; do not sum every folder row.

Categories are path-based responsibility labels, not a claim that every file's semantic contents were manually reviewed. This is a filesystem snapshot, not a deployed Vercel/Supabase inventory. Line count identifies review candidates, not defect severity. Do not refactor the largest file automatically.

## Reproduce and check

Run from the repository root with Node, Git, Perl and the same cloc version (no web server or provider calls):

```sh
node --test tooling/codebase-inventory.test.mjs
node tooling/build-codebase-inventory.mjs --cloc /tmp/trieval-cloc-2.06.pl
node tooling/build-codebase-inventory.mjs --cloc /tmp/trieval-cloc-2.06.pl --check
```

The current optional cloc tool was downloaded over verified HTTPS from `https://raw.githubusercontent.com/AlDanial/cloc/v2.06/cloc`, outside the checkout. On another machine use that release or an installed cloc 2.06 executable with `--cloc`. The timestamp is retained only when the complete source fingerprint is unchanged. `--check` is read-only and fails when any output is stale. Regenerate after source, documentation or folder changes. No package/lockfile changes are needed.

## Largest web implementation files

| File | Code lines | Bytes |
|---|---:|---:|
| `apps/web/src/lib/evaluation-agent/gemini-direct-pdf-lab.ts` | 1459 | 56269 |
| `apps/web/src/lib/evaluation-agent/question-panel/questions.ts` | 1139 | 40431 |
| `apps/web/src/lib/evaluation-agent/job-runner.ts` | 1021 | 40431 |
| `apps/web/src/app/user/new-submission/page.tsx` | 1009 | 56194 |
| `apps/web/src/components/submissions/submission-report-workspace.tsx` | 958 | 47357 |
| `apps/web/src/components/evaluation/evaluation-results-view.tsx` | 864 | 50489 |
| `apps/web/src/components/submissions/pitch-input-shelf.tsx` | 775 | 33444 |
| `apps/web/src/app/admin/new-submission/page.tsx` | 742 | 36924 |
| `apps/web/src/lib/evaluation-agent/gemini-production-reviewer.ts` | 729 | 30343 |
| `apps/web/src/lib/assistant/surfaces/profile-editor/agent.ts` | 663 | 29701 |
| `apps/web/src/lib/evaluation/evaluation-generator.ts` | 615 | 28705 |
| `apps/web/src/lib/evaluation/prompt-generator.ts` | 587 | 26636 |
| `apps/web/src/lib/evaluation-agent/calibrated-reviewer.ts` | 576 | 23845 |
| `apps/web/src/lib/profiles/user-evaluation-config.ts` | 538 | 19805 |
| `apps/web/src/app/user/submissions/[id]/page.tsx` | 529 | 21032 |
| `apps/web/src/lib/evaluation-agent/openai-direct-pdf-lab.ts` | 528 | 19008 |
| `apps/web/src/lib/evaluation-agent/manual-architecture-test.ts` | 527 | 21544 |
| `apps/web/src/lib/profiles/settings-manager.ts` | 525 | 23599 |
| `apps/web/src/lib/media/gemini-video.ts` | 517 | 19465 |
| `apps/web/src/components/admin/labs/fact-judge-lab-screen.tsx` | 491 | 23522 |

## Largest text files across the whole repository

| File | Text lines | Bytes |
|---|---:|---:|
| `research/studies/blind-review/reports/full-results/full-162-pair-concurrency-20/ai-blind-162-pair-concurrency-20-run-results.json` | 105353 | 4844491 |
| `data/exports/team-composition-codex-full-2026-08-11/all-a8-codex-visual-team-composition-audit-results-2.json` | 65874 | 3071050 |
| `data/exports/team-composition-codex-full-2026-08-11/final/a8-team-composition-final.json` | 65874 | 3071050 |
| `data/exports/team-composition-codex-full-2026-08-11/all-a8-codex-visual-team-composition-audit-results.json` | 59962 | 2779565 |
| `data/exports/model-reliability/csv/trieval-reproducibility-inventory.csv` | 50809 | 15457639 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/stage1_gemini_direct_20_pdf_2026-06-29/stage1_gemini_direct_20_pdf_results.json` | 26871 | 1698459 |
| `data/manifests/artifact-inventory.json` | 23848 | 1143946 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/cohort4_a8_scores_provenance_2026-08-04/evidence/workbook_ooxml_audit.json` | 19731 | 514868 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/openai_distribution_bakeoff_2026-06-29/openai_distribution_bakeoff_results.json` | 16437 | 881450 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/stage1_gemini_direct_next15_2026-06-29/multimodal_pdf_pipeline_bakeoff_results.json` | 16296 | 1104690 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/multimodal_pdf_pipeline_bakeoff_2026-06-29/multimodal_pdf_pipeline_bakeoff_results.json` | 11789 | 704571 |
| `research/studies/model-reliability/evidence/report/analysis.json` | 11403 | 606513 |
| `research/studies/model-reliability/reports/trieval-experiment/report/analysis.json` | 11403 | 606513 |
| `research/reports/team-composition-a8-visual-audit/artifact.json` | 10929 | 524338 |
| `data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-report/page_report.csv` | 9911 | 2926851 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/calibrated_pipeline_openai_benchmark_2026-06-29/calibrated_pipeline_benchmark_results.json` | 9031 | 408444 |
| `research/studies/a5-a8/reports/legacy-pitch-workspace/calibrated_pipeline_deepseek_benchmark_2026-06-29/calibrated_pipeline_benchmark_results.json` | 9004 | 426650 |
| `research/studies/blind-review/reports/output/pdf/ai-human-evaluation-report/AI-vs-Human-Evaluation-Detailed-Report.html` | 8122 | 932682 |
| `apps/web/pnpm-lock.yaml` | 7584 | 255953 |
| `research/studies/blind-review/reports/pilot-results/ten-pair-concurrency-6/ai-blind-10-pair-concurrency-6-pilot-results.json` | 6373 | 289395 |
