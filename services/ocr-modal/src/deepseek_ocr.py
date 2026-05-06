from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any


DEFAULT_MODEL_ID = "deepseek-ai/DeepSeek-OCR"
DEFAULT_PROMPT = "<image>\n<|grounding|>Convert the document to markdown."


@lru_cache(maxsize=1)
def load_ocr_model(model_dir: str | None = None) -> tuple[Any, Any, str]:
    import torch
    from transformers import AutoModel, AutoTokenizer

    model_id = os.getenv("DEEPSEEK_OCR_MODEL", DEFAULT_MODEL_ID)
    model_path = model_dir or os.getenv("DEEPSEEK_OCR_MODEL_DIR") or model_id

    tokenizer = AutoTokenizer.from_pretrained(
        model_path,
        trust_remote_code=True,
    )
    model = AutoModel.from_pretrained(
        model_path,
        trust_remote_code=True,
        use_safetensors=True,
        torch_dtype=torch.bfloat16,
        device_map="auto",
    )
    model = model.eval()
    return model, tokenizer, model_id


def run_deepseek_ocr(image_path: Path, *, output_dir: Path) -> dict[str, Any]:
    model, tokenizer, model_id = load_ocr_model()
    output_dir.mkdir(parents=True, exist_ok=True)

    prompt = os.getenv("DEEPSEEK_OCR_PROMPT", DEFAULT_PROMPT)

    if not hasattr(model, "infer"):
        raise RuntimeError(
            "Loaded DeepSeek-OCR model does not expose an infer() method. "
            "Check the installed model revision and transformers trust_remote_code support."
        )

    result = model.infer(
        tokenizer,
        prompt=prompt,
        image_file=str(image_path),
        output_path=str(output_dir),
        base_size=int(os.getenv("DEEPSEEK_OCR_BASE_SIZE", "1024")),
        image_size=int(os.getenv("DEEPSEEK_OCR_IMAGE_SIZE", "640")),
        crop_mode=os.getenv("DEEPSEEK_OCR_CROP_MODE", "1") != "0",
        save_results=False,
        eval_mode=True,
    )

    if isinstance(result, str):
        markdown = result
        raw: dict[str, Any] = {"text": result}
    elif isinstance(result, dict):
        markdown = str(
            result.get("markdown")
            or result.get("text")
            or result.get("result")
            or result
        )
        raw = result
    else:
        markdown = str(result)
        raw = {"result": markdown}

    return {
        "model": model_id,
        "markdown": markdown.strip(),
        "raw_output": raw,
        "confidence": None,
    }
