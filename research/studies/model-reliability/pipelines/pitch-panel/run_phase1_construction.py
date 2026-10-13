"""Execute the notebook from a fresh kernel; never run a formal benchmark.

Default: reopen existing results with no provider calls.
--live: exactly one public PDF and one user-supplied video through the whole agent.
"""
import argparse
import json
import os
from pathlib import Path

import nbformat
from nbclient import NotebookClient

ROOT = Path(__file__).resolve().parents[5]
NOTEBOOK = ROOT / "research/notebooks/3_multi_judge_test.ipynb"
RUNS = ROOT / "data/interim/model-reliability/phase1-agent"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="Authorize the two construction runs with existing providers.")
    args = parser.parse_args()
    if args.live:
        os.environ["TRIEVAL_PHASE1_CONSTRUCTION"] = "1"
        os.environ.pop("TRIEVAL_PHASE1_REPLAY", None)
    else:
        os.environ.pop("TRIEVAL_PHASE1_CONSTRUCTION", None)
        os.environ["TRIEVAL_PHASE1_REPLAY"] = "1"
    os.environ.setdefault("IPYTHONDIR", str(RUNS / "ipython"))
    notebook = nbformat.read(NOTEBOOK, 4)
    client = NotebookClient(notebook, timeout=1200, kernel_name="trieval-evaluation",
                            resources={"metadata": {"path": str(ROOT)}})
    try:
        client.execute()
    finally:
        nbformat.write(notebook, NOTEBOOK)
    nbformat.validate(notebook)
    for cell in notebook.cells:
        for output in cell.get("outputs", []):
            if output.output_type == "error":
                raise AssertionError("Notebook retained an execution error.")
    manifest = json.loads((RUNS / "construction-runs.json").read_text())
    reports = [json.loads((ROOT / row["report"]).read_text()) for row in manifest["runs"]]
    assert {report["submission"]["kind"] for report in reports} == {"pdf", "video"}
    for report in reports:
        assert report["status"] == "complete", (report["run_id"], report["status"])
        assert len(report["categories"]) == 5
        assert sum(len(c["criteria"]) for c in report["categories"]) == 26
        assert len(report["judges"]) == 10 and all(j["opinion"] for j in report["judges"])
        assert report["trace"]["status"] == "verified", report["trace"]
        assert report["usage"]["unpriced_calls"] == 0
        print(f"{report['submission']['submission_id']}: complete; 26 criteria, 10 judges, Opik verified")
    print("Phase 1 construction only. Phase 2 evaluation and Phase 3 preview were not run.")


if __name__ == "__main__":
    main()
