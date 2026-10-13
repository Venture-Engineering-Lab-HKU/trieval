"""Offline construction checks for the agent embedded in the notebook.

No application imports or provider calls. Run with the repository .venv Python.
This is not the Phase 2 accuracy/diversity benchmark.
"""
import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import nbformat
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda

ROOT = Path(__file__).resolve().parents[5]
NOTEBOOK = ROOT / "research/notebooks/3_multi_judge_test.ipynb"
NS = {"__name__": "notebook_agent_tests"}
notebook = nbformat.read(NOTEBOOK, 4)
for cell in notebook.cells[1:5]:
    exec(compile(cell.source, str(NOTEBOOK), "exec"), NS)

SOURCE = {"kind": "pdf", "sha256": "source-hash", "evidence_sha256": "evidence-hash",
          "coverage": {"pages_total": 1, "pages_read": 1}, "limits": [],
          "units": [{"id": "page-1", "block": {"type": "text", "text": "Synthetic transport fixture; no venture accuracy claim."}}]}


class FakeHarness:
    """Typed transport double; assertions test graph behavior, not model quality."""
    def __init__(self, mode="success"):
        self.submission = NS["Submission"].model_validate({**NS["INPUT"], "metadata": {"team_id": "PRIVATE_TEAM_MARKER"}})
        self.folder = Path("offline-construction")
        self.calls, self.mode = [], mode

    def totals(self):
        return {"provider_calls": len(self.calls)}

    def ask(self, task, source, schema, instructions, extra=None):
        self.calls.append({"task": task, "instructions": instructions, "extra": copy.deepcopy(extra)})
        if task.startswith("reader/"):
            if self.mode == "readers_fail":
                return None
            return schema.model_validate({"facts": [{"evidence_id": "page-1", "detail": "An offering is proposed.", "kind": "proposal"}], "limitations": []}).model_dump()
        if task.startswith("evidence_check/"):
            if self.mode == "verifier_fail":
                return {"facts": [], "limitations": []}
            return schema.model_validate({"facts": [{**fact, "fact_id": key, "verdict": "supported_by_source"} for key, fact in extra.items()], "limitations": []}).model_dump()
        if task.startswith("category:"):
            checks = [{"requirement_id": key, "status": "not_met", "evidence_id": "page-1", "observation": "No supplied support.", "reason": "Minimum is absent."} for key in extra["requirements"]]
            if self.mode == "missing_requirement" and task == "category:investor_readiness/r0":
                checks.pop()
            if self.mode == "contradiction" and task.startswith("category:investor_readiness/"):
                checks[1]["status"] = "met"
            return schema.model_validate({"checks": checks}).model_dump()
        if task.startswith("judge:"):
            if self.mode == "judge_fail" and task.startswith("judge:J104/"):
                return None
            return schema.model_validate({"observations": [{"evidence_id": "page-1", "detail": "An offering is proposed."}],
                "favorable": "Identifiable offer.", "concern": "The key assumption remains untested.", "consequence": "The decision remains open.",
                "next_test": "Test the key assumption.", "would_change_view": "A supported observation.", "stance": "mixed"}).model_dump()
        raise AssertionError(task)


def graph_run(mode="success"):
    harness = FakeHarness(mode)
    original = NS["prepare_source"]
    NS["prepare_source"] = lambda *args: copy.deepcopy(SOURCE)
    try:
        state = NS["build_agent"](harness).invoke({"readings": {}, "results": {}, "warnings": [], "repair_round": 0}, {"max_concurrency": 4})
        NS["EvaluationReport"].model_validate(state["report"])
        return state, harness
    finally:
        NS["prepare_source"] = original


class ConstructionTests(unittest.TestCase):
    def test_complete_graph_and_ten_judges(self):
        state, harness = graph_run()
        self.assertEqual(state["report"]["status"], "complete")
        self.assertEqual(len(state["report"]["judges"]), 10)
        self.assertEqual(state["report"]["overall_score"], 1.0)
        self.assertEqual(len(harness.calls), 18)

    def test_no_peer_scores_or_app_metadata_in_prompts(self):
        _, harness = graph_run()
        for call in harness.calls:
            payload = json.dumps(call)
            self.assertNotIn("PRIVATE_TEAM_MARKER", payload)
            if call["task"].startswith("judge:"):
                own = call["task"].split(":")[1].split("/")[0]
                for jid, profile in NS["JUDGES"].items():
                    if jid != own:
                        self.assertNotIn(profile["role"], payload)
                self.assertEqual(set(call["extra"]), {"structural_issues_to_recheck"})
            if call["task"].startswith("category:"):
                self.assertNotIn('"score"', payload)
                for group in NS["TEMPLATE"]["groups"]:
                    if group["id"] not in call["task"]:
                        self.assertNotIn(group["name"], payload)

    def test_reader_failure_stops_scoring(self):
        state, harness = graph_run("readers_fail")
        self.assertEqual(state["report"]["status"], "failed")
        self.assertIsNone(state["report"]["overall_score"])
        self.assertEqual(len(harness.calls), 2)

    def test_evidence_verifier_failure_is_bounded(self):
        state, harness = graph_run("verifier_fail")
        self.assertEqual(state["report"]["status"], "failed")
        self.assertEqual(len(harness.calls), 4)

    def test_repair_only_failed_job(self):
        state, harness = graph_run("missing_requirement")
        self.assertEqual(state["report"]["status"], "complete")
        self.assertEqual(len(harness.calls), 19)
        self.assertEqual([c["task"] for c in harness.calls if c["task"].endswith("/r1")], ["category:investor_readiness/r1"])

    def test_unresolved_contradiction_withholds_category_and_overall(self):
        state, harness = graph_run("contradiction")
        self.assertEqual(state["report"]["status"], "partial")
        self.assertIsNone(state["report"]["overall_score"])
        self.assertEqual(len(harness.calls), 19)
        self.assertEqual(sum(c["status"] == "scored" for c in state["report"]["categories"]), 4)

    def test_missing_judge_is_not_fabricated(self):
        state, harness = graph_run("judge_fail")
        self.assertEqual(state["report"]["status"], "partial")
        self.assertEqual(len(harness.calls), 19)
        self.assertIsNone(next(j for j in state["report"]["judges"] if j["id"] == "J104")["opinion"])

    def test_all_weights_and_uncertainty(self):
        state, _ = graph_run()
        results = copy.deepcopy(state["results"])
        first = results["category:investor_readiness"]["checks"]
        for check in first[:4]:
            check["status"] = "met"
        categories, overall = NS["summarize_scores"](results)
        self.assertEqual(categories[0]["score"], 2.6)  # 10*18% + 1*82% = 2.62.
        self.assertEqual(overall, 1.3)  # Uses unrounded category values.
        first[0]["status"] = "unclear"
        categories, overall = NS["summarize_scores"](results)
        self.assertIsNone(categories[0]["score"])
        self.assertIsNone(overall)

    def test_invalid_and_duplicate_citations_rejected(self):
        state, _ = graph_run()
        item = copy.deepcopy(state["results"]["category:investor_readiness"])
        item["checks"][0]["evidence_id"] = "invented-page"
        self.assertTrue(NS["result_problems"]("category:investor_readiness", item, SOURCE))
        item["checks"][0] = item["checks"][1]
        self.assertTrue(NS["result_problems"]("category:investor_readiness", item, SOURCE))

    def test_invalid_template_and_scout_draft_gate(self):
        for mutation in ["negative_weight", "nan_weight", "duplicate_id", "missing_level", "draft"]:
            template = copy.deepcopy(NS["TEMPLATE"])
            criterion = template["groups"][0]["criteria"][0]
            if mutation == "negative_weight":
                criterion["weight"] = -1
            elif mutation == "nan_weight":
                criterion["weight"] = float("nan")
            elif mutation == "duplicate_id":
                template["groups"][0]["criteria"][1]["id"] = criterion["id"]
            elif mutation == "missing_level":
                criterion["requirements"].pop("4")
            else:
                template["version"] = "scout-draft"
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                NS["validate_template"](template, active=True)

    def test_pdf_video_only_and_safe_links(self):
        with self.assertRaises(ValueError):
            NS["Submission"].model_validate({**NS["INPUT"], "kind": "image"})
        for url in ["http://localhost/video.mp4", "https://youtube.com.evil.example/watch?v=ScDKs8m3CdU", "https://youtube.com/watch?v=bad"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                NS["youtube_id"](url)
        self.assertEqual(NS["youtube_id"]("https://www.youtube.com/watch?v=ScDKs8m3CdU"), "ScDKs8m3CdU")

    def test_cost_includes_cache_writes_and_long_context(self):
        usage = {"input_tokens": 1000, "output_tokens": 200, "input_token_details": {"cache_read": 200, "cache_creation": 100}}
        self.assertAlmostEqual(NS["cost_estimate"](usage), (700*.1+200*.01+100*.125+200*.5)/1e6)
        usage["input_tokens"] = 300000
        self.assertAlmostEqual(NS["cost_estimate"](usage), ((299700*.1+200*.01+100*.125)*2+200*.5*1.5)/1e6)
        self.assertIsNone(NS["cost_estimate"](None))

    def test_budget_cap_and_failure_usage_retained(self):
        with tempfile.TemporaryDirectory() as folder:
            harness = NS["Harness"](NS["Submission"].model_validate(NS["INPUT"]), Path(folder), live=False)
            harness.live = True
            harness.counter = NS["MAX_CALLS"]
            self.assertIsNone(harness.ask("capped", SOURCE, NS["Reading"], "test"))
            self.assertEqual(harness.calls, [])
            harness.counter = 0
            raw = AIMessage(content="", usage_metadata={"input_tokens": 50, "output_tokens": 10, "total_tokens": 60})
            class BrokenStructuredReply:
                def with_structured_output(self, *args, **kwargs):
                    return RunnableLambda(lambda _: {"raw": raw, "parsed": None, "parsing_error": ValueError("invalid")})
            harness.llm = BrokenStructuredReply()
            self.assertIsNone(harness.ask("parse-failure", SOURCE, NS["Reading"], "test"))
            self.assertEqual(harness.calls[0]["usage"]["input_tokens"], 50)
            self.assertGreater(harness.calls[0]["estimated_usd"], 0)

    def test_close_ranking_does_not_invent_winner(self):
        state, _ = graph_run()
        left = state["report"]
        right = copy.deepcopy(left)
        right["categories"][0]["score"] += 0.4
        self.assertEqual(NS["compare_category"](left, right, "investor_readiness"), "too_close_to_order")
        right["configuration"]["template_version"] = "other"
        self.assertEqual(NS["compare_category"](left, right, "investor_readiness"), "incomparable_configuration")

    def test_transient_provider_failure_retries_once_only(self):
        import httpx
        with tempfile.TemporaryDirectory() as folder:
            harness = NS["Harness"](NS["Submission"].model_validate(NS["INPUT"]), Path(folder), live=False)
            harness.live = True
            class UnreachableProvider:
                def with_structured_output(self, *args, **kwargs):
                    def fail(_):
                        raise NS["APIConnectionError"](request=httpx.Request("POST", "https://api.openai.com/v1/responses"))
                    return RunnableLambda(fail)
            harness.llm = UnreachableProvider()
            with patch.object(NS["time"], "sleep"):
                self.assertIsNone(harness.ask("transient", SOURCE, NS["Reading"], "test"))
            self.assertEqual(len(harness.calls), 2)
            self.assertEqual(harness.totals()["unpriced_calls"], 2)

    def test_tracing_failure_preserves_valid_answer(self):
        with tempfile.TemporaryDirectory() as folder:
            harness = NS["Harness"](NS["Submission"].model_validate(NS["INPUT"]), Path(folder), live=False)
            harness.live = True
            parsed = NS["Reading"].model_validate({"facts": [{"evidence_id": "page-1", "detail": "Visible offer.", "kind": "proposal"}], "limitations": []})
            raw = AIMessage(content="", usage_metadata={"input_tokens": 50, "output_tokens": 10, "total_tokens": 60})
            class WorkingProvider:
                def with_structured_output(self, *args, **kwargs):
                    return RunnableLambda(lambda _: {"raw": raw, "parsed": parsed, "parsing_error": None})
            class BrokenTrace:
                def span(self, **kwargs):
                    raise ConnectionError("offline tracing")
            harness.llm, harness.trace = WorkingProvider(), BrokenTrace()
            self.assertIsNotNone(harness.ask("trace-failure", SOURCE, NS["Reading"], "test"))
            self.assertEqual(harness.calls[0]["status"], "complete")
            self.assertEqual(harness.trace_errors, ["ConnectionError"])

    def test_bad_or_empty_pdf_returns_explicit_failed_report(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "too-many-pages.pdf"
            with pymupdf.open() as document:
                for _ in range(NS["MAX_PDF_PAGES"] + 1):
                    document.new_page()
                document.save(path)
            harness = FakeHarness()
            harness.submission = NS["Submission"].model_validate({**NS["INPUT"], "source": str(path)})
            state = NS["build_agent"](harness).invoke({"readings": {}, "results": {}, "warnings": [], "repair_round": 0})
            self.assertEqual(state["report"]["status"], "failed")
            self.assertEqual(harness.calls, [])

    def test_cached_video_transcript_checksum_is_required(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as folder:
            parent = Path(folder)
            media = parent / "sample.mp4"
            media.write_bytes(b"synthetic-video-bytes")
            (parent / "speech-whisper-1.json").write_text(json.dumps({"source_sha256": "different-source", "model": "whisper-1"}))
            sub = NS["Submission"].model_validate({"submission_id": "checksum-test", "kind": "video", "source": str(media)})
            old = NS["video_path"]
            NS["video_path"] = lambda _: (media, parent)
            source_hash = NS["digest"](media.read_bytes())
            for t in [0.0, 0.75]:
                NS["Image"].new("RGB", (20, 20)).save(parent / f"phase1-{source_hash[:12]}-{t:.3f}.jpg")
            try:
                probe = type("Probe", (), {"stdout": json.dumps({"format": {"duration": 1}, "streams": [{"codec_type": "video"}, {"codec_type": "audio"}]})})()
                with patch.object(NS["subprocess"], "run", return_value=probe), self.assertRaisesRegex(ValueError, "Transcript does not match"):
                    NS["prepare_source"](sub, FakeHarness())
            finally:
                NS["video_path"] = old


if __name__ == "__main__":
    unittest.main(verbosity=2)
