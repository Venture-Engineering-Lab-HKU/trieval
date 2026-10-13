"""Replay a saved full-template or opinion run with its frozen research code.

Usage: python replay_frozen_run.py RUN_DIRECTORY
Always passes --replay. No credentials or provider calls are used.
"""
import argparse
import importlib
import runpy
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    folder = parser.parse_args().run.resolve()
    root = Path(__file__).resolve().parents[5]
    assert folder.is_relative_to(root / 'data/interim'), 'Expected a local ignored research run'
    assert (folder / 'plan.json').is_file() and (folder / 'bundle.json').is_file()
    entry = next((folder / name for name in ['runner.py', 'refine_opinion_responsibilities.py',
                                             'test_opinion_diversity.py'] if (folder / name).is_file()), None)
    if entry is None: raise ValueError('This run has no supported frozen entry point')
    sys.path[:0] = [str(folder), str(Path(__file__).parent)]
    core = importlib.import_module('compare_algorithms')
    # A copied helper's directory depth changes; restore only workspace locations.
    # Prompts, functions and source files stay frozen, and request hashes are checked.
    core.ROOT = root
    core.CACHE = root / 'data/interim/evaluation-agent-notebook'
    core.BASELINE = core.CACHE / 'judge-fixes' / core.BASELINE.name
    core.OUTPUT = root / 'data/interim/model-reliability/pitch-panel-algorithms'
    full = importlib.import_module('full_rubric_benchmark')
    full.OUTPUT = root / 'data/interim/model-reliability/full-pitch-panel'
    sys.argv = [str(entry), '--replay', str(folder)]
    runpy.run_path(str(entry), run_name='__main__')


if __name__ == '__main__': main()
