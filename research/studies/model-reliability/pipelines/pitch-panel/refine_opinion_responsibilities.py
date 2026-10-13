"""Controlled revision of two overlapping judge responsibilities.

Eight unchanged independent opinions per panel are explicitly reused; two are
regenerated from original evidence without peer opinions. One additional public
PDF gets all ten fresh opinions. No numerical scores or production code change.
--fresh regenerates complete PDF/video panels twice, without reusing opinions.
"""
import argparse
import copy
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full
import test_opinion_diversity as experiment

BOUNDARIES = {
    'J107': '''Clarify your commercial responsibility: examine the buyer's commitment decision at the
stated offer/terms, including objections, authorization, paid conversion or renewal conditions. Reaching
another audience or repeating an acquisition campaign alone is a distribution test, not your buying-decision
test. When actual purchasing and buyer authority are already clear, acknowledge that success; do not invent
procurement barriers or require enterprise processes for simple purchases. Identify a source-linked remaining
buyer uncertainty if material; your test should elicit an actual buyer decision, not just collect more leads.''',
    'J110': '''Clarify your measurement responsibility: audit the validity of ONE already reported material
claim. Examine its definition, denominator, records, time basis, sampling or attribution. A proposal simply
to run another growth campaign or collect a longer retention curve expands the dataset but does not by
itself test measurement integrity. Prefer a concrete reconstruction, reconciliation, definition check or
appropriate comparison that reveals whether the claim supports its interpretation. Recognize clearly defined
observations as credible; never invent a data error merely because underlying records were not supplied.''',
}


class RevisionHarness(core.Harness):
    def __init__(self, *args, prior, **kwargs):
        super().__init__(*args, **kwargs)
        self.prior = prior
        self.reused = []

    def ask(self, task, case, schema, instructions, extra=None):
        judge = task.rsplit('/', 1)[-1]
        if judge in experiment.JUDGES:
            if judge in BOUNDARIES:
                instructions += '\n' + BOUNDARIES[judge]
            elif task in self.prior:
                old = self.prior[task]
                assert old['case'] == case
                assert old['evidence_sha256'] == core.digest(self.sources[case]['units'])
                assert old['prompt_sha256'] == core.digest(instructions)
                assert old['schema_sha256'] == core.digest(schema.model_json_schema())
                assert old['extra_sha256'] == core.digest(extra)
                with self.lock:
                    self.reused.append({'task': task, 'prior_response_id': old.get('response_id'),
                                        'result_sha256': core.digest(old['result'])})
                return copy.deepcopy(old['result'])
        return super().ask(task, case, schema, instructions, extra)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--live', action='store_true'); mode.add_argument('--replay', type=Path)
    parser.add_argument('--fresh', action='store_true')
    args = parser.parse_args()
    old = core.read_json(args.replay / 'plan.json') if args.replay else None
    if old: args.fresh = old.get('fresh', False)
    parent = core.ROOT / (old['parent'] if old else core.read_json(experiment.OUTPUT / 'confirmation-latest.json')['run'])
    parent_plan = core.read_json(parent / 'plan.json')
    previous = core.read_json(parent / 'bundle.json')
    protocol = core.read_json(core.BASELINE / 'protocol.json')
    jobs = ([[case, 'decision_contract', repeat] for case in ['cloudquill', 'goodybag'] for repeat in [0, 1]]
            if args.fresh else parent_plan['jobs'] + [['agency', 'decision_contract', 0]])
    sources = experiment.prepare_controls()
    sources.update(full.sources_for(sorted({j[0] for j in jobs} - set(sources)), protocol))
    suffix = 'fresh' if args.fresh else 'boundaries'
    folder = args.replay or experiment.OUTPUT / (datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '-' + suffix)
    folder.mkdir(parents=True, exist_ok=True)
    plan = {'stage': 'fresh_regression' if args.fresh else 'confirmation', 'fresh': args.fresh,
            'variant': 'explicit_responsibilities_v2', 'jobs': jobs,
            'parent': str(parent.relative_to(core.ROOT)), 'parent_bundle_sha256': core.digest((parent / 'bundle.json').read_bytes()),
            'code_sha256': core.digest(Path(__file__).read_bytes()),
            'experiment_sha256': core.digest(Path(experiment.__file__).read_bytes()),
            'harness_sha256': core.digest(Path(core.__file__).read_bytes()),
            'loader_sha256': core.digest(Path(full.__file__).read_bytes()),
            'profiles_sha256': core.digest(protocol['judges']), 'boundaries': BOUNDARIES,
            'model': core.MODEL, 'acceptance': parent_plan['acceptance'],
            'source_hashes': {k: core.digest(v['units']) for k, v in sources.items()},
            'design': ('Forty fresh opinions on an existing PDF/video pair, repeated twice. No opinions reused. This is a development regression test.'
                       if args.fresh else 'Two changed judges per existing panel, eight explicitly reused independent opinions; ten fresh on agency. Development repair, not a held-out confirmation.')}
    saved = None
    if old:
        assert core.digest(plan) == core.digest(old)
        saved = {c['task']: c for c in core.read_json(folder / 'bundle.json')['calls']}
    else:
        core.save(folder / 'plan.json', plan)
        for path in [Path(__file__), Path(experiment.__file__), Path(core.__file__), Path(full.__file__)]:
            (folder / path.name).write_bytes(path.read_bytes())
    core.MAX_CALLS = 100; core.PROJECT = 'trieval-judge-diversity'
    harness = RevisionHarness(protocol, sources, folder, args.live, saved,
                              prior={} if args.fresh else {c['task']: c for c in previous['calls']})
    graph = experiment.panel_graph(harness); rows = []; audits = []
    for case, variant, repeat in jobs:
        batch = graph.invoke({'case': case, 'variant': variant, 'repeat': repeat, 'rows': []})['rows']
        rows.extend(batch)
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending = [pool.submit(experiment.audit, harness, case, f'{variant}/r{repeat}', batch, order) for order in [0, 1]]
            audits.extend(f.result() for f in pending)
        if not args.replay: core.save(folder / 'partial.json', {'rows': rows, 'audits': audits, 'reused': harness.reused})
    with ThreadPoolExecutor(max_workers=2) as pool:
        pending = [pool.submit(experiment.audit, harness, 'tradeoff', 'auditor-controls', experiment.negative_controls(), order) for order in [0, 1]]
        controls = [f.result() for f in pending]
    summary = experiment.summarize(rows, audits, controls, harness.calls)
    summary.update(fresh_opinions=len(rows)-len(harness.reused), reused_opinions=len(harness.reused),
                   development_repair=True)
    if args.replay:
        assert harness.used == set(saved)
        assert core.digest(summary) == core.digest(core.read_json(folder / 'summary.json'))
        print('Exact request and result replay passed; reused opinions remain explicitly identified.'); return
    core.save(folder / 'bundle.json', {'rows': rows, 'audits': audits, 'controls': controls,
                                     'calls': harness.calls, 'reused': harness.reused})
    core.save(folder / 'summary.json', summary)
    full.verify_traces(harness, folder)
    core.save(experiment.OUTPUT / f'{suffix}-latest.json', {'run': str(folder.relative_to(core.ROOT))})
    print(json.dumps(summary, indent=2)); print('Saved', folder, flush=True)


if __name__ == '__main__': main()
