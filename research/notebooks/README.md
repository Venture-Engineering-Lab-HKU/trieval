# Test one evaluation

Open [1_agent_test.ipynb](1_agent_test.ipynb), select **Trieval evaluation (.venv)**,
and Run All. There are **five cells**, including the introduction:

1. Choose `SOURCE` (defaults to `pdf`).
2. Inspect that input, including the actual images/text available to the evaluator.
3. Read or edit the LangGraph agent and see its graph.
4. Run one evaluation and read its report.

The choices are `pdf`, `image`, `text`, `word`, `goodybag`, and `doordash`.
A local file path or supported YouTube URL also works. Only the selected source
is loaded and evaluated; the other examples are not processed.

| Choice | Existing source |
|---|---|
| `pdf` | `apps/web/public/examples/abraham-grace-agency.pdf` |
| `image` | `data/interim/a5-a8/team-page-coding-2026-08/review-assets/pages/P040_A8-p001.png` |
| `text` | `data/raw/a5-a8/source-workspace/ocr_text/tidtor_w5/page-01.txt` |
| `word` | `data/raw/a5-a8/source-workspace/instructions/Tidtor_example.docx` |
| `goodybag` | https://www.youtube.com/watch?v=ScDKs8m3CdU |
| `doordash` | https://www.youtube.com/watch?v=YNAOXokK--o |

The image and text are single-page extracts; Word is a worked example. These
sources are useful reader tests, not interchangeable complete submissions.

## Relationship to the website

The existing frontend was inspected through these user-facing source files:

- `apps/web/src/app/user/new-submission/page.tsx`: profile, optional team,
  review type, judge selection, fast/detailed review, optional context notes.
- `apps/web/src/components/submissions/pitch-input-shelf.tsx`: PDF/image/video
  files, video URLs, examples, and Google Drive PDF/image imports.
- `apps/web/src/components/evaluation/evaluation-results-view.tsx`: panel average,
  pass rate, individual judge reports, rubric scores, strengths, concerns,
  actions, and evidence.

This is source inspection, not live website acceptance. No production agent or
media implementation was inspected or imported. Word/text are requested notebook
inputs; they are not listed in the current website upload shelf.

The notebook now follows the report's section names. It tests **one evaluator**
with an explicitly labelled, editable, equal-weight 0–5 test rubric. It does not
load a saved website profile, reproduce three judge personas, or claim a panel
pass rate. Those production contracts are still future work. Overall score is
the arithmetic mean only when every criterion has a score; otherwise unavailable.
Criteria, evidence, trace, token counts, and output JSON are expandable.

## What is evaluated

`gpt-6-luna` is the evaluator. The actual editable graph is in the notebook:
agent → read selected evidence → agent, with bounded repair and failure paths.
PDF pages and images retain their visuals. Text/Markdown and Word include text;
Word also includes tables and embedded images, with a layout limitation.

Videos use up to 12 sampled frames and speech transcribed by `whisper-1`.
Both supplied YouTube videos remain selectable. Standalone audio is excluded.
Motion between frames, vocal tone, and delivery are not evaluated. Video limit:
10 minutes / 100 MiB. PDFs: 30 pages. Oversize inputs fail explicitly.

Input caches, provenance hashes, and run records stay under ignored
`data/interim/evaluation-agent-notebook/`. Previously prepared videos reuse their
cached transcription. The evaluation cell sends evidence to OpenAI and incurs
usage. Token counts are measured usage, not a monetary bill.

## Run and check

Dependencies are installed in the repository `.venv`; no global Python install
is needed. To repair the environment and named kernel:

```sh
python3 research/notebooks/setup_kernel.py
```

YouTube preparation requires `ffmpeg`, `ffprobe`, and Node, installed locally.
Set `OPENAI_API_KEY` in the environment or ignored notebook/root `.env`.
The existing `apps/web/.env.local` is a credential-only fallback.

```sh
.venv/bin/python research/notebooks/test_evaluation_lab.py
.venv/bin/python -m jupyter nbconvert --execute --ExecutePreprocessor.kernel_name=trieval-evaluation --ExecutePreprocessor.timeout=900 --to notebook --inplace research/notebooks/1_agent_test.ipynb
```

The offline checks cover readers, source selection, citations, repair, and loop
termination. Live output supports manual review; **neither proves scoring
accuracy**. There is no human-labelled benchmark yet. Restart the kernel after
editing helpers. Keep private student outputs local and clear them before commit.
