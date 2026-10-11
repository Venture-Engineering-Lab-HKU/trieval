"""Offline checks for readers and the actual editable notebook graph.

Run: .venv/bin/python research/notebooks/test_evaluation_lab.py
These checks do not establish human grading agreement.
"""
import ast
from functools import partial
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock

import nbformat
from langgraph.graph import StateGraph, START, END
import evaluation_lab as lab
from video_inputs import youtube_id

RUBRIC = {"problem": "Customer problem", "solution": "Proposed solution", "evidence": "Support for claims"}
PROMPT = "Evaluate only supplied evidence."
FILES = {
    "pdf": "apps/web/public/examples/abraham-grace-agency.pdf",
    "image": "data/interim/a5-a8/team-page-coding-2026-08/review-assets/pages/P040_A8-p001.png",
    "text": "data/raw/a5-a8/source-workspace/ocr_text/tidtor_w5/page-01.txt",
    "word": "data/raw/a5-a8/source-workspace/instructions/Tidtor_example.docx",
}


def notebook_graph():
    notebook = nbformat.read(Path(__file__).with_name("1_agent_test.ipynb"), as_version=4)
    namespace = {"StateGraph": StateGraph, "START": START, "END": END, "partial": partial,
                 "lab": lab, "RUBRIC": RUBRIC, "PROMPT": PROMPT}
    for cell in notebook.cells:
        if cell.cell_type == "code":
            for node in ast.parse(cell.source).body:
                if isinstance(node, ast.FunctionDef) and node.name == "build_graph":
                    exec(compile(ast.Module(body=[node], type_ignores=[]), "notebook graph", "exec"), namespace)
                    return namespace["build_graph"]
    raise AssertionError("The notebook must contain the editable graph definition.")


def reply(items=(), report=""):
    return Mock(id="offline", status="completed", output_text=report,
                output=[Mock(**{"model_dump.return_value": item}) for item in items],
                usage=Mock(**{"model_dump.return_value": {"input_tokens": 0, "output_tokens": 0}}))


class WorkbenchChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sources = {name: lab.load_source(path) for name, path in FILES.items()}
        cls.build_graph = staticmethod(notebook_graph())

    def setUp(self):
        self.source = self.sources["text"]
        self.reference = self.source["units"][0]["id"]
        self.report = lab.Evaluation(summary="Offline fixture", criteria=[
            lab.CriterionResult(criterion=key, score=1, reason="Fixture", evidence=[self.reference])
            for key in RUBRIC], strengths=[], concerns=[], actions=[], limitations=[])
        self.call = {"type": "function_call", "name": "read_source", "call_id": "offline",
                     "arguments": '{"start":1,"count":1}'}

    def test_existing_file_readers(self):
        for name, source in self.sources.items():
            with self.subTest(format=name):
                self.assertTrue(source["units"])
                self.assertEqual(len(source["units"]), len({u["id"] for u in source["units"]}))
                self.assertEqual(source["sha256"], lab.hashlib.sha256((lab.ROOT / FILES[name]).read_bytes()).hexdigest())
        for name in ["pdf", "image"]:
            self.assertTrue(any(b["type"] == "input_image" for u in self.sources[name]["units"] for b in u["content"]))
        self.assertIn("Worked Example", str(self.sources["word"]))
        self.assertIn("tidtor", str(self.sources["text"]).lower())

    def test_invalid_inputs(self):
        with self.assertRaises(ValueError):
            lab.text_units("  ")
        for request in ['{"start":0,"count":1}', '{"start":1,"count":999}', '{"start":2,"count":1}']:
            with self.subTest(request=request), self.assertRaises(ValueError):
                lab.read_source(self.source, request)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "unsupported.wav"
            path.write_bytes(b"rejection fixture")
            with self.assertRaises(ValueError):
                lab.load_source(path)
            path = Path(folder) / "broken.pdf"
            path.write_bytes(b"rejection fixture")
            with self.assertRaises(lab.pymupdf.FileDataError):
                lab.load_source(path)

    def test_references_and_coverage(self):
        lab.validate_report(self.report, self.source, [self.reference], RUBRIC)
        with self.assertRaises(ValueError):
            lab.validate_report(self.report, self.source, [], RUBRIC)
        self.report.criteria[0].evidence = ["invented-page"]
        with self.assertRaises(ValueError):
            lab.validate_report(self.report, self.source, [self.reference], RUBRIC)
        self.report.criteria = self.report.criteria[:-1]
        with self.assertRaises(ValueError):
            lab.validate_report(self.report, self.source, [self.reference], RUBRIC)

    def test_agent_reads_and_repairs(self):
        client = Mock()
        client.responses.create.side_effect = [reply([self.call]), reply(report="bad JSON"), reply(report=self.report.model_dump_json())]
        result = self.build_graph(self.source, client).invoke(lab.initial_state())
        self.assertEqual((result["status"], result["calls"], result["seen"]), ("complete", 3, [self.reference]))

    def test_repeated_invalid_reports_stop(self):
        client = Mock()
        client.responses.create.side_effect = [reply([self.call]), reply(report="bad JSON"), reply(report="bad JSON")]
        result = self.build_graph(self.source, client).invoke(lab.initial_state())
        self.assertEqual(result["status"], "failed")
        self.assertIsNone(result["report"])
        self.assertEqual(result["calls"], 3)

    def test_repeated_tools_stop(self):
        client = Mock()
        client.responses.create.return_value = reply([self.call])
        result = self.build_graph(self.source, client).invoke(lab.initial_state(), {"recursion_limit": 40})
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["calls"], lab.MAX_MODEL_CALLS)

    def test_notebook_loads_only_selected_input(self):
        notebook = nbformat.read(Path(__file__).with_name("1_agent_test.ipynb"), as_version=4)
        client, viewer, selected_lab = Mock(), Mock(), Mock()
        selected_lab.EXAMPLES = lab.EXAMPLES
        for choice, path in lab.EXAMPLES.items():
            with self.subTest(choice=choice):
                selected_lab.reset_mock()
                namespace = {"lab": selected_lab, "view": viewer, "SOURCE": choice, "client": client}
                exec(notebook.cells[2].source, namespace)
                selected_lab.load_source.assert_called_once_with(path, client)
                selected_lab.load_inputs.assert_not_called()

    def test_provider_failure_is_visible(self):
        client = Mock()
        client.responses.create.side_effect = RuntimeError("Simulated outage")
        result = lab.run_graph(self.build_graph(self.source, client), self.source, "offline-test", RUBRIC, PROMPT)
        self.assertEqual(result["status"], "failed")
        self.assertIsNone(result["report"])
        self.assertIn("RuntimeError", result["error"])

    def test_tool_schema_and_youtube_urls(self):
        self.assertEqual(lab.reading_tool(self.source)["parameters"]["properties"]["count"]["maximum"], 1)
        self.assertEqual(youtube_id("https://www.youtube.com/watch?v=ScDKs8m3CdU"), "ScDKs8m3CdU")
        self.assertEqual(youtube_id("https://youtu.be/YNAOXokK--o"), "YNAOXokK--o")
        for url in ["http://youtube.com/watch?v=ScDKs8m3CdU", "https://youtube.com.evil.test/watch?v=ScDKs8m3CdU", "https://youtube.com/playlist?list=abc"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                youtube_id(url)


if __name__ == "__main__":
    unittest.main(verbosity=2)
