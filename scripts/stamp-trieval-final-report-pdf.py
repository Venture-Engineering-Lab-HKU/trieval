#!/usr/bin/env python3
import sys
from pathlib import Path

import fitz


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("Usage: stamp-trieval-final-report-pdf.py INPUT OUTPUT")

    input_path = Path(sys.argv[1]).resolve()
    output_path = Path(sys.argv[2]).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    document = fitz.open(input_path)
    metadata = document.metadata
    metadata.update(
        {
            "title": "What Drives TriEval Pitch-Deck Scores",
            "author": "",
            "subject": "Controlled evaluation of model, judge, prompt, persona, memory, and document representation effects",
            "keywords": "TriEval, pitch deck, evaluation",
            "creator": "TriEval",
            "producer": "TriEval",
            "creationDate": "",
            "modDate": "",
        }
    )
    document.set_metadata(metadata)
    document.save(output_path, garbage=4, deflate=True)
    document.close()


if __name__ == "__main__":
    main()
