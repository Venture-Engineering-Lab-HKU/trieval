# Trieval Modal DeepSeek-OCR service

This service runs PDF OCR outside the Next.js app. It is intentionally isolated
because Python, GPU dependencies, PDF rendering, and model weights should not live
inside the web runtime.

## Local setup

Use `uv` only.

```bash
cd services/ocr
uv venv
uv sync
```

## Modal resources

Create a persistent model volume:

```bash
modal volume create deepseek-ocr-models
```

Create secrets:

```bash
OCR_CALLBACK_SECRET="$(openssl rand -hex 32)"
uv run modal secret create --force vcdeck-ocr OCR_CALLBACK_SECRET="$OCR_CALLBACK_SECRET"
printf 'Use this in .env.local as MODAL_OCR_SECRET=%s\n' "$OCR_CALLBACK_SECRET"
```

The deployed Modal application and secret retain their legacy `vcdeck-*`
identifiers during the monorepo migration so existing web environments continue
to work. Treat renaming them as an operational cutover, not a source-only edit.

If the PDF URLs are private later, also add Supabase service credentials here.
Current entrepreneur uploads use public Supabase URLs, so the first version only
needs the PDF URL.

## First run

Download/cache the model into the Modal Volume:

```bash
uv run modal run --detach modal_app.py::download_model
```

DeepSeek publishes the OCR model weights through the Hugging Face model repo.
This step downloads those weights into your Modal Volume; it does not use
Hugging Face as an OCR inference provider. The code explicitly disables HF token
lookup for this public download.

Serve locally through Modal:

```bash
uv run modal serve modal_app.py
```

Deploy:

```bash
uv run modal deploy modal_app.py
```

## App environment

Add the deployed endpoint to the Next.js environment:

```env
MODAL_OCR_ENDPOINT=https://your-workspace--vcdeck-deepseek-ocr-web.modal.run
MODAL_OCR_SECRET=replace-me
OCR_PROVIDER=modal-deepseek-ocr
OCR_MAX_PAGES=40
```

Use the `*.modal.run` web endpoint printed by `uv run modal deploy modal_app.py`,
not the `modal.com/apps/...` dashboard URL. The Next.js client appends
`/parse-pdf` automatically.

DeepSeek-OCR runs on Modal. The web app does not call Hugging Face Inference for
OCR. If Modal OCR is unavailable, evaluation falls back only to native text
extraction from text-based PDFs.

## Request

```json
{
  "deck_id": "uuid",
  "file_url": "https://...",
  "max_pages": 40
}
```

## Response

```json
{
  "provider": "modal-deepseek-ocr",
  "model": "deepseek-ai/DeepSeek-OCR",
  "page_count": 12,
  "combined_markdown": "...",
  "pages": [
    {
      "page_number": 1,
      "ocr_markdown": "...",
      "raw_output": {},
      "confidence": null,
      "image_metadata": {
        "width": 1600,
        "height": 900
      }
    }
  ]
}
```
