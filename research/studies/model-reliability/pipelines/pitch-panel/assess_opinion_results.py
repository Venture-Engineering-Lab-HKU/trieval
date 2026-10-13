"""Offline acceptance calculations for the frozen opinion-diversity benchmark.

Usage: python assess_opinion_results.py RUN_DIRECTORY
Prints and saves aggregate component gates. Never declares production readiness.
"""
import argparse
from pathlib import Path

import compare_algorithms as core

STANCE = {'concerned': 0, 'mixed': 1, 'encouraging': 2, 'insufficient_evidence': None}


def assess(folder):
    folder = folder.resolve()
    plan = core.read_json(folder / 'plan.json')
    summary = core.read_json(folder / 'summary.json')
    bundle = core.read_json(folder / 'bundle.json')
    traces = core.read_json(folder / 'opik_verification.json')
    thresholds = plan['acceptance']
    panels = [p for p in summary['panels'] if p['variant'] == 'decision_contract']
    opinions = len(panels) * 10
    measures = {key: sum(p[key] for p in panels) for key in
                ['grounded_both_orders', 'useful_both_orders', 'scope_matched_both_orders']}
    gates = {
        'all_expected_opinions_present': all(r['answer'] is not None for r in bundle['rows'])
                                         and len(bundle['rows']) == 10 * len(plan['jobs']),
        'no_provider_failures': summary['provider_failures'] == 0,
        'all_auditors_returned_complete_answers': all(a['result'] is not None
                                                     for a in bundle['audits'] + bundle['controls']),
        'auditor_detects_false_claims_and_paraphrased_duplicates': len(summary['auditor_controls']) == 2
                         and all(all(c['checks'].values()) for c in summary['auditor_controls']),
        'grounding': measures['grounded_both_orders'] / opinions >= thresholds['grounded_fraction_at_least'],
        'useful_tests': measures['useful_both_orders'] / opinions >= thresholds['useful_fraction_at_least'],
        'specialist_relevance': measures['scope_matched_both_orders'] / opinions >= thresholds['scope_matched_fraction_at_least'],
        'limited_redundancy': all(len(p['duplicate_pairs_either_order']) <= thresholds['duplicate_pairs_per_panel_at_most'] for p in panels),
        'traces_match_usage_and_cost': traces['found'] == traces['expected'] == len(bundle['calls'])
                                      and not traces['discrepancies'],
    }
    contrasts = []
    if plan['stage'] == 'confirmation':
        for original, changed, judge, direction in [
            ('tradeoff', 'margin_fixed', 'J102', 'improves'),
            ('tradeoff', 'retention_failed', 'J106', 'worsens'),
        ]:
            for repeat in [0, 1]:
                before = next(p['stances'][judge] for p in panels if p['case'] == original and p['repeat'] == repeat)
                after = next(p['stances'][judge] for p in panels if p['case'] == changed and p['repeat'] == repeat)
                a, b = STANCE[before], STANCE[after]
                passed = a is not None and b is not None and (b > a if direction == 'improves' else b < a)
                contrasts.append({'judge': judge, 'change': changed, 'repeat': repeat,
                                  'before': before, 'after': after, 'expected': direction, 'passed': passed})
        gates['target_judges_respond_to_material_evidence_changes'] = all(c['passed'] for c in contrasts)
    duplicate_pairs = sum(len(p['duplicate_pairs_either_order']) for p in panels)
    order_sensitive_pairs = sum(len(p['audit_order_sensitive_duplicate_pairs'] or []) for p in panels)
    repeats = []
    for case in sorted({p['case'] for p in panels}):
        pair = [p for p in panels if p['case'] == case]
        if len(pair) == 2:
            disagreements = [j for j in pair[0]['stances'] if pair[0]['stances'][j] != pair[1]['stances'][j]]
            repeats.append({'case': case, 'changed_judge_stances': disagreements})
    return {'stage': plan['stage'], 'candidate_opinions': opinions, 'model_review_counts': measures,
            'duplicate_pairs_either_order': duplicate_pairs, 'order_sensitive_duplicate_pairs': order_sensitive_pairs,
            'gates': gates, 'counterfactual_checks': contrasts, 'repeat_stance_changes': repeats,
            'opinion_component_passed': all(gates.values()), 'production_ready': False,
            'scope': 'Opinion component only; surrogate profile-only comparator, not a live production A/B test.',
            'limitations': ['Same model generates and audits reviews; controls reduce but do not eliminate shared bias.',
                           'Passing these small-sample gates does not establish human agreement or scoring accuracy.',
                           'No score or rank is manufactured from a judge stance. Shared legitimate concerns are allowed.'],
            'provenance': {'run': str(folder.relative_to(core.ROOT)),
                           'plan_sha256': core.digest((folder / 'plan.json').read_bytes()),
                           'bundle_sha256': core.digest((folder / 'bundle.json').read_bytes()),
                           'analysis_sha256': core.digest(Path(__file__).read_bytes())}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    args = parser.parse_args()
    result = assess(args.run)
    core.save(args.run / 'acceptance.json', result)
    print(__import__('json').dumps(result, indent=2))


if __name__ == '__main__': main()
