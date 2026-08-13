from __future__ import annotations

import os
import tempfile
from pathlib import Path

import modal
import requests
from fastapi import FastAPI, Header, HTTPException

from src.deepseek_ocr import DEFAULT_MODEL_ID, load_ocr_model, run_deepseek_ocr
from src.normalize import clean_deepseek_markdown, combine_pages
from src.pdf_render import render_pdf_pages
from src.schemas import OcrPageResult, ParseImageRequest, ParsePdfRequest, ParsePdfResponse


APP_NAME = "vcdeck-deepseek-ocr"
MODEL_VOLUME_NAME = "deepseek-ocr-models"
MODEL_ROOT = Path("/models")
PROVIDER = "modal-deepseek-ocr"
LOCAL_ROOT = Path(__file__).parent

app = modal.App(APP_NAME)
model_volume = modal.Volume.from_name(MODEL_VOLUME_NAME, create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0")
    .pip_install(
        "accelerate>=1.1.0",
        "addict>=2.4.0",
        "einops>=0.8.0",
        "easydict>=1.13",
        "fastapi>=0.115.0",
        "huggingface-hub>=0.26.0",
        "img2pdf>=0.5.1",
        "matplotlib>=3.9.0",
        "numpy>=2.0.0",
        "pillow>=10.4.0",
        "pydantic>=2.9.0",
        "pymupdf>=1.24.0",
        "requests>=2.32.0",
        "timm>=1.0.0",
        "tokenizers==0.20.3",
        "torch>=2.5.0",
        "torchvision>=0.20.0",
        "transformers==4.46.3",
    )
    .add_local_dir(LOCAL_ROOT / "src", remote_path="/root/src")
)


def _model_dir() -> Path:
    model_id = os.getenv("DEEPSEEK_OCR_MODEL", DEFAULT_MODEL_ID)
    return MODEL_ROOT / model_id.replace("/", "--")


@app.function(
    image=image,
    volumes={str(MODEL_ROOT): model_volume},
    secrets=[modal.Secret.from_name("vcdeck-ocr")],
    timeout=60 * 60,
)
def download_model() -> str:
    import logging

    from huggingface_hub import snapshot_download

    logging.getLogger("huggingface_hub").setLevel(logging.ERROR)

    target_dir = _model_dir()
    target_dir.mkdir(parents=True, exist_ok=True)

    snapshot_download(
        repo_id=os.getenv("DEEPSEEK_OCR_MODEL", DEFAULT_MODEL_ID),
        local_dir=target_dir,
        token=False,
    )
    model_volume.commit()
    return str(target_dir)


def _parse_pdf_payload(payload: dict) -> dict:
    request = ParsePdfRequest.model_validate(payload)
    model_dir = _model_dir()

    if model_dir.exists():
        os.environ["DEEPSEEK_OCR_MODEL_DIR"] = str(model_dir)

    # Warm-load model before rendering so configuration errors fail early.
    _, _, model_id = load_ocr_model(os.environ.get("DEEPSEEK_OCR_MODEL_DIR"))

    with tempfile.TemporaryDirectory(prefix="vcdeck-ocr-") as tmp:
        tmp_dir = Path(tmp)
        pdf_path = tmp_dir / "input.pdf"
        render_dir = tmp_dir / "pages"
        output_dir = tmp_dir / "outputs"

        response = requests.get(str(request.file_url), timeout=120)
        response.raise_for_status()
        pdf_path.write_bytes(response.content)

        rendered_pages = render_pdf_pages(
            pdf_path,
            render_dir,
            max_pages=request.max_pages,
            zoom=float(os.getenv("PDF_RENDER_ZOOM", "2.0")),
        )

        page_results: list[OcrPageResult] = []
        for rendered_page in rendered_pages:
            ocr_result = run_deepseek_ocr(
                rendered_page.image_path,
                output_dir=output_dir / f"page-{rendered_page.page_number:03d}",
            )
            raw_markdown = ocr_result["markdown"]
            page_results.append(
                OcrPageResult(
                    page_number=rendered_page.page_number,
                    ocr_markdown=clean_deepseek_markdown(raw_markdown),
                    raw_output={
                        **ocr_result["raw_output"],
                        "raw_markdown": raw_markdown,
                    },
                    confidence=ocr_result.get("confidence"),
                    image_metadata={
                        "width": rendered_page.width,
                        "height": rendered_page.height,
                        "render_zoom": float(os.getenv("PDF_RENDER_ZOOM", "2.0")),
                    },
                )
            )

        result = ParsePdfResponse(
            provider=PROVIDER,
            model=model_id,
            deck_id=request.deck_id,
            page_count=len(page_results),
            combined_markdown=combine_pages(page_results),
            pages=page_results,
        )
        return result.model_dump()


def _parse_image_payload(payload: dict) -> dict:
    request = ParseImageRequest.model_validate(payload)
    model_dir = _model_dir()
    if model_dir.exists():
        os.environ["DEEPSEEK_OCR_MODEL_DIR"] = str(model_dir)
    _, _, model_id = load_ocr_model(os.environ.get("DEEPSEEK_OCR_MODEL_DIR"))

    with tempfile.TemporaryDirectory(prefix="vcdeck-ocr-image-") as tmp:
        tmp_dir = Path(tmp)
        image_path = tmp_dir / "input-image"
        output_dir = tmp_dir / "output"
        response = requests.get(str(request.file_url), timeout=120)
        response.raise_for_status()
        image_path.write_bytes(response.content)
        ocr_result = run_deepseek_ocr(image_path, output_dir=output_dir)
        raw_markdown = ocr_result["markdown"]
        page = OcrPageResult(
            page_number=1,
            ocr_markdown=clean_deepseek_markdown(raw_markdown),
            raw_output={**ocr_result["raw_output"], "raw_markdown": raw_markdown},
            confidence=ocr_result.get("confidence"),
            image_metadata={"source_type": "image"},
        )
        return ParsePdfResponse(
            provider=PROVIDER,
            model=model_id,
            deck_id=request.deck_id,
            page_count=1,
            combined_markdown=combine_pages([page]),
            pages=[page],
        ).model_dump()


@app.function(
    image=image,
    gpu=os.getenv("MODAL_OCR_GPU", "L40S"),
    volumes={str(MODEL_ROOT): model_volume},
    secrets=[modal.Secret.from_name("vcdeck-ocr")],
    timeout=60 * 60,
    scaledown_window=10 * 60,
)
@modal.asgi_app()
def web() -> FastAPI:
    api = FastAPI(title="VCDeck DeepSeek OCR")

    @api.post("/parse-pdf")
    def parse_pdf(payload: dict, authorization: str | None = Header(default=None)) -> dict:
        expected_secret = os.getenv("OCR_CALLBACK_SECRET")
        if expected_secret and authorization != f"Bearer {expected_secret}":
            raise HTTPException(status_code=401, detail="Unauthorized")

        return _parse_pdf_payload(payload)

    @api.post("/parse-image")
    def parse_image(payload: dict, authorization: str | None = Header(default=None)) -> dict:
        expected_secret = os.getenv("OCR_CALLBACK_SECRET")
        if expected_secret and authorization != f"Bearer {expected_secret}":
            raise HTTPException(status_code=401, detail="Unauthorized")
        return _parse_image_payload(payload)

    return api
