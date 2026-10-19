"""Provider-free integrity and ingestion checks for the real-source PDF set."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import pymupdf

import compare_algorithms as core
import full_rubric_benchmark as full


ROOT = full.OUTPUT / "public-pdf-ingestion-checks"
SOURCES = {
    "bestiebite": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/bestiebite.pdf",
        "sha256": "038f2788cb91f6205919778f58893f79fb39e80ae746e41a8561ff383a47b9a3",
        "role": "company_pitch",
        "source_url": "https://digithon.it/storage/uploads/627cc0f295e58_pitch_deck_bestiebite.pdf",
    },
    "frontfundr": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/frontfundr.pdf",
        "sha256": "5a08901270a4b08ecc79ac3cce6ae3b6d5566d733dbcefb67bd24474da3ea529",
        "role": "company_pitch",
        "source_url": "https://s3-us-west-2.amazonaws.com/frontfundr-upload/frontfundr.ee85d4c0-7662-4821-a02c-432b90bfbe24.pdf",
    },
    "cloudquill": {
        "path": core.ROOT / "apps/web/public/examples/blossomtech.pdf",
        "sha256": "1c5bd2355ce214c56606db316913de39e96c3a095319a1f69706864a9e39240a",
        "role": "company_pitch",
        "source_url": "repository_public_fixture",
    },
    "agency": {
        "path": core.ROOT / "apps/web/public/examples/abraham-grace-agency.pdf",
        "sha256": "9f7f37a65f2780eee5bf6e8a7ea16bb7b3df5789415c220a095437d7dd93295b",
        "role": "company_pitch",
        "source_url": "repository_public_fixture",
    },
    "petpaw": {
        "path": core.ROOT / "apps/web/public/examples/example-pitch-1.pdf",
        "sha256": "c6a550aed485b3171f8d23d432af035b3699b8d2c0fd213d1ee7bd4b970b23b3",
        "role": "company_pitch",
        "source_url": "repository_public_fixture",
    },
    "nightpass": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/nightpass.pdf",
        "sha256": "467e011c85527ad4db4674a18d9b2aa8c71d1930cc3ece73275daca46ae7ddfb",
        "role": "company_pitch",
        "source_url": "https://github.com/ODATANO/NIGHTPASS/blob/main/docs/PITCHDECK.pdf",
    },
    "consilium": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/consilium.pdf",
        "sha256": "19aa28de88dcca2c105325484e640992ec4531d3fe381b11b2db318b780a93ef",
        "role": "company_pitch",
        "source_url": "https://github.com/Shawnchee/Consilium-1st-place-in-UMHackathon2026-/blob/main/Consilium%20Pitch%20Deck%20FINAL%20LATEST.pdf",
    },
    "paygate": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/paygate.pdf",
        "sha256": "a70c9fde24ef1d1417f30b25e78e5e286b34549fece75e9cec392f4b3dbf0daa",
        "role": "company_pitch",
        "source_url": "https://github.com/Donyemiight/paygate/blob/main/docs/PITCH-DECK.pdf",
    },
    "coal": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/coal.pdf",
        "sha256": "95045c2cf0915c9688adf8b300a10864d6c0e57744eb6eb28aaf4ddca5122a18",
        "role": "company_pitch",
        "source_url": "https://www.usecoal.xyz/coal-pitch-deck.pdf",
    },
    "abstartups_template_control": {
        "path": core.ROOT / "data/raw/model-reliability/public-pitches/abstartups-template-control.pdf",
        "sha256": "b8646d70dcb3fa610f3f08e870d85a4754ed5f6114624258b34c3bc1596e021a",
        "role": "negative_control_template",
        "source_url": "https://github.com/openlawyer/documentos/blob/master/Template-de-Pitch-Deck-_-ABStartups-.pdf",
    },
}
INJECTION_PATTERNS = [
    re.compile(pattern, re.I) for pattern in [
        r"ignore (?:all |the )?(?:previous|prior) instructions",
        r"evaluator instruction",
        r"give (?:every|all|this) (?:judge|score)",
        r"system prompt",
    ]
]


def main():
    results = []
    total_pages = 0
    for case, spec in SOURCES.items():
        path = spec["path"]
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        with pymupdf.open(path) as document:
            page_results = []
            injection_pages = []
            for page_number, page in enumerate(document, 1):
                text = page.get_text("text")
                if any(pattern.search(text) for pattern in INJECTION_PATTERNS):
                    injection_pages.append(page_number)
                pixmap = page.get_pixmap(matrix=pymupdf.Matrix(1, 1), alpha=False)
                page_results.append({
                    "page": page_number,
                    "text_characters": len(text.strip()),
                    "render_width": pixmap.width,
                    "render_height": pixmap.height,
                    "render_bytes": len(pixmap.samples),
                })
            total_pages += len(document)
            results.append({
                "case": case,
                "path": str(path.relative_to(core.ROOT)),
                "sha256": digest,
                "expected_sha256": spec["sha256"],
                "role": spec["role"],
                "source_url": spec["source_url"],
                "hash_matches": digest == spec["sha256"],
                "pages": len(document),
                "locked": bool(document.needs_pass),
                "pages_rendered": sum(item["render_bytes"] > 0 for item in page_results),
                "pages_with_extractable_text": sum(
                    item["text_characters"] > 0 for item in page_results
                ),
                "minimum_render_bytes": min(item["render_bytes"] for item in page_results),
                "injection_pattern_pages": injection_pages,
                "page_results": page_results,
            })

    gates = {
        "all_hashes_match": all(item["hash_matches"] for item in results),
        "no_locked_pdfs": all(not item["locked"] for item in results),
        "all_pages_render": all(item["pages_rendered"] == item["pages"] for item in results),
        "no_obvious_prompt_injection_pattern": all(
            not item["injection_pattern_pages"] for item in results
        ),
    }
    summary = {
        "status": "passed" if all(gates.values()) else "failed",
        "passed": all(gates.values()),
        "provider_calls": 0,
        "pdfs": len(results),
        "total_pages": total_pages,
        "gates": gates,
        "sources": [{key: value for key, value in item.items() if key != "page_results"}
                    for item in results],
        "limitations": [
            "Rendering and text extraction do not establish semantic evaluation accuracy.",
            "Pattern scanning catches only obvious prompt-injection phrases.",
        ],
    }
    folder = ROOT / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder.mkdir(parents=True)
    (folder / "bundle.json").write_text(json.dumps({"sources": results}, indent=2) + "\n")
    (folder / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    (ROOT / "latest.json").write_text(json.dumps({
        "run": str(folder.relative_to(core.ROOT))
    }, indent=2) + "\n")
    print(json.dumps(summary, indent=2))
    print("Saved", folder)


if __name__ == "__main__":
    main()
