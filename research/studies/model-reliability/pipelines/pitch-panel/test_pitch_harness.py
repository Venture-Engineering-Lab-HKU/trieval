"""Offline fault and concurrent-request tests; no provider calls or credentials."""
import copy
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

import compare_algorithms as core
import full_rubric_benchmark as full
import judge_owned_report as judge_report
import run_pitch_challenges as challenges
import run_profile_causality as causality
import run_full_product_acceptance as acceptance
import run_score_method_experiment as score_method
import run_multifacet_score_experiment as multifacet
import run_multifacet_calibration_portfolio as calibration_portfolio
import run_decimal_precision_experiment as decimal_precision
import rescore_saved_real_evidence as saved_rescore
import run_saved_real_decimal_experiment as saved_decimal
import canonical_evidence
import finalize_ten_pdf_opinion_gate as opinion_gate
import test_opinion_diversity as diversity
import refine_opinion_responsibilities as revision


class FakeProvider:
    """An instrumented four-slot provider with request-specific source facts."""
    def __init__(self,fail_reader=None,fail_judge=None):
        self.protocol=core.read_json(core.BASELINE/'protocol.json')
        self.sources={f'pitch-{i}':{'units':[{'id':f'page-{i}','block':{'type':'text','text':f'Private marker {i}'}}]} for i in range(5)}
        self.slots=threading.Semaphore(4);self.lock=threading.Lock()
        self.active=0;self.peak=0;self.requests=[];self.fail_reader=fail_reader;self.fail_judge=fail_judge

    def ask(self,task,case,schema,instructions,extra=None):
        with self.slots:
            with self.lock:
                self.active+=1;self.peak=max(self.peak,self.active);self.requests.append((task,case))
            try:
                time.sleep(.002)
                if self.fail_reader==case and '/reader-1' in task:return None
                if self.fail_judge and self.fail_judge in task:return None
                ref=self.sources[case]['units'][0]['id']
                if '/reader-' in task:
                    result={'facts':[{'kind':'description','evidence_id':ref,'detail':case}]}
                elif '/verify-facts' in task:
                    candidates=__import__('json').loads(extra)['candidates']
                    self.assert_isolated(case,[v['detail'] for v in candidates.values()])
                    result={'facts':[{**fact,'candidate_id':key,'status':'supported'} for key,fact in candidates.items()]}
                elif '/evidence-' in task:
                    context=__import__('json').loads(extra)
                    self.assert_isolated(case,[v['detail'] for v in context['facts']])
                    result={'criteria':[{
                        'criterion_id':c['id'],'status':'assessable','level':2,'evidence_kind':'description',
                        'evidence_ids':[ref],'observation':case,'reason':'A shared simulated evidence decision.'}
                        for c in context['category']['criteria']]}
                else:
                    context=__import__('json').loads(extra)
                    self.assert_isolated(case,[v['detail'] for v in context['facts']])
                    judge_id=next((part for part in task.split('/') if part.startswith('J10')),'J101')
                    score={'J101':8,'J102':4,'J103':5,'J104':7,'J105':4,
                           'J106':6,'J107':3,'J108':6,'J109':5,'J110':4}[judge_id]
                    verdict=next(name for name,(low,high) in {
                        'reject':(1,2),'hold':(3,4),'watch':(5,6),
                        'diligence':(7,8),'high_conviction':(9,10)}.items() if low<=score<=high)
                    result={'category_verdict':verdict,'policy_result':'passed',
                            'category_score':score,'decisive_policy_test':'Apply the isolated category contract.',
                            'score_rationale':'The same simulated evidence has different significance under this isolated judge profile.',
                            'score_evidence_ids':[ref],
                            'perspective':case,'lens_effect':'The isolated judge profile guided the simulated review.',
                            'confidence':'medium','main_concern':case,'next_test':case}
                return schema.model_validate(result).model_dump()
            finally:
                with self.lock:self.active-=1

    @staticmethod
    def assert_isolated(case,details):
        if any(d!=case for d in details):raise AssertionError('Evidence crossed request boundaries')


class HarnessSafetyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.template=core.read_json(full.TEMPLATE_PATH)

    def test_five_concurrent_requests_use_four_slots_without_crossing_evidence(self):
        provider=FakeProvider();judges=list(provider.protocol['judges'])
        graph=full.compile_panel(provider,self.template,judges)
        with ThreadPoolExecutor(max_workers=5) as pool:
            results=list(pool.map(lambda i:graph.invoke({'case':f'pitch-{i}','repeat':0,'rows':[]}),range(5)))
        self.assertLessEqual(provider.peak,4)
        for i,result in enumerate(results):
            rows=result['rows'];self.assertEqual(len(rows),50)
            self.assertEqual({(r['judge'],r['group']) for r in rows},
                             {(j,g['id']) for j in judges for g in self.template['groups']})
            self.assertTrue(all(r['case']==f'pitch-{i}' and r['answer']['perspective']==f'pitch-{i}' for r in rows))
        self.assertEqual(len(provider.requests),315)

    def test_reader_timeout_prevents_scoring(self):
        provider=FakeProvider(fail_reader='pitch-0')
        result=full.compile_panel(provider,self.template,list(provider.protocol['judges'])).invoke({'case':'pitch-0','repeat':0,'rows':[]})
        self.assertFalse(result['facts']['valid']);self.assertEqual(result['rows'],[])
        self.assertEqual(len(provider.requests),2)

    def test_one_failed_judge_never_becomes_zero_or_a_fabricated_opinion(self):
        provider=FakeProvider(fail_judge='/J103/')
        result=full.compile_panel(provider,self.template,list(provider.protocol['judges'])).invoke({'case':'pitch-0','repeat':0,'rows':[]})
        missing=[r for r in result['rows'] if r['judge']=='J103']
        self.assertEqual(len(missing),5)
        self.assertTrue(all(r['score'] is None and r['answer'] is None and r['errors'] for r in missing))
        self.assertTrue(all(r['score'] is not None for r in result['rows'] if r['judge']!='J103'))

    def test_missing_audit_cannot_publish_a_score(self):
        provider=FakeProvider();result=full.compile_panel(provider,self.template,['J101']).invoke({'case':'pitch-0','repeat':0,'rows':[]})
        summary=full.summarize(result['rows'],[],[],['J101'],1)
        self.assertEqual(summary['categories_passing_model_audit'],0)
        self.assertTrue(all(r['publishable_score'] is None for r in result['rows']))

    def test_supported_criteria_cannot_publish_without_supported_score_rationale(self):
        provider=FakeProvider();result=full.compile_panel(provider,self.template,['J101']).invoke(
            {'case':'pitch-0','repeat':0,'rows':[]})
        row=copy.deepcopy(result['rows'][0])
        audit={'case':row['case'],'repeat':row['repeat'],'group':row['group'],'result':{
            'items':[{'criterion_id':item['criterion_id'],'status':'supported','reason':'fixture'}
                     for item in row['answer']['criteria']],
            'scores':[]}}
        full.summarize([row],[audit],[],['J101'],1)
        self.assertEqual(row['score_audit'],'not_run')
        self.assertFalse(row['audit_passed']);self.assertIsNone(row['publishable_score'])

    def test_negative_template_weights_are_rejected_even_when_total_is_100(self):
        template=copy.deepcopy(self.template)
        template['groups'][0]['weight']=-20;template['groups'][1]['weight']=60
        self.assertTrue(full.template_errors(template))

    def test_unrecognized_source_citation_is_rejected(self):
        provider=FakeProvider();group=self.template['groups'][0]
        result=full.compile_panel(provider,self.template,['J101']).invoke({'case':'pitch-0','repeat':0,'rows':[]})
        answer=next(r['answer'] for r in result['rows'] if r['group']==group['id'])
        answer['criteria'][0]['evidence_ids']=['page-from-another-submission']
        self.assertTrue(full.structural_errors(answer,group,provider.sources['pitch-0']))

    def test_each_judge_receives_only_its_own_scoring_profile(self):
        class RecordingProvider(FakeProvider):
            def __init__(self):
                super().__init__();self.prompts=[]

            def ask(self,task,case,schema,instructions,extra=None):
                if '/J10' in task:
                    self.prompts.append((task,instructions,__import__('json').loads(extra)['judge_profile']))
                return super().ask(task,case,schema,instructions,extra)

        provider=RecordingProvider()
        full.compile_panel(provider,self.template,['J101','J102']).invoke({'case':'pitch-0','repeat':0,'rows':[]})
        self.assertEqual(len(provider.prompts),10)
        for task,prompt,profile in provider.prompts:
            expected='J101' if '/J101/' in task else 'J102'
            other='J102' if expected=='J101' else 'J101'
            self.assertEqual(profile['id'],expected)
            self.assertIn(expected,prompt)
            self.assertNotIn(other,prompt)

    def test_same_evidence_levels_preserve_distinct_judge_owned_scores(self):
        provider=FakeProvider()
        rows=full.compile_panel(provider,self.template,['J101','J102']).invoke(
            {'case':'pitch-0','repeat':0,'rows':[]})['rows']
        first_group=self.template['groups'][0]
        selected=[row for row in rows if row['group']==first_group['id']]
        self.assertEqual({item['level'] for row in selected for item in row['answer']['criteria']},{2})
        self.assertEqual([row['score'] for row in selected],[8,4])
        diagnostic=full.diagnostic_weighted_anchor_score(
            {criterion['id']:2 for criterion in first_group['criteria']},first_group)
        self.assertEqual(diagnostic,5.5)
        self.assertNotIn(diagnostic,[row['score'] for row in selected])

    def test_missing_direct_category_score_is_rejected(self):
        provider=FakeProvider();group=self.template['groups'][0]
        result=full.compile_panel(provider,self.template,['J101']).invoke(
            {'case':'pitch-0','repeat':0,'rows':[]})
        answer=next(r['answer'] for r in result['rows'] if r['group']==group['id'])
        answer['category_score']=None
        self.assertIn('category score/source completeness conflict',
                      full.structural_errors(answer,group,provider.sources['pitch-0']))

    def test_decimal_score_and_score_outside_verdict_band_are_rejected(self):
        provider=FakeProvider();group=self.template['groups'][0]
        answer=next(r['answer'] for r in full.compile_panel(provider,self.template,['J101']).invoke(
            {'case':'pitch-0','repeat':0,'rows':[]})['rows'] if r['group']==group['id'])
        answer['category_score']=7.5
        self.assertIn('invalid judge-owned category score',
                      full.structural_errors(answer,group,provider.sources['pitch-0']))
        answer['category_score']=6
        self.assertIn('score/verdict band conflict',
                      full.structural_errors(answer,group,provider.sources['pitch-0']))


class JudgeOwnedReportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.template=core.read_json(full.TEMPLATE_PATH)
        cls.protocol=core.read_json(core.BASELINE/'protocol.json')
        cls.scoring=judge_report.load_scoring_config()

    def rows(self):
        rows=[]
        for judge,score in [('J101',8),('J102',4)]:
            for group in self.template['groups']:
                criteria=[{'criterion_id':criterion['id'],'status':'assessable','level':2,
                           'evidence_kind':'reported_result','evidence_ids':['page-1'],
                           'observation':'A source-grounded simulated observation.',
                           'reason':'The selected anchor matches the simulated evidence.'}
                          for criterion in group['criteria']]
                rows.append({'case':'pitch','repeat':0,'judge':judge,'group':group['id'],
                             'answer':{'category_verdict':'diligence' if score==8 else 'hold',
                                       'policy_result':'passed','category_score':score,
                                       'decisive_policy_test':'Apply the judge-specific category boundary.',
                                       'score_rationale':f'{judge} values the same evidence through a different decision standard.',
                                       'score_evidence_ids':['page-1'],
                                       'criteria':criteria,'perspective':'Independent judgment.',
                                       'lens_effect':f'{judge} applied its own risk and evidence stance.',
                                       'confidence':'medium','main_concern':'Material uncertainty.',
                                       'next_test':'Collect stronger direct evidence.'},
                             'errors':[],'score':score,
                             'audit_passed':True,'publishable_score':None,
                             'score_audit':'supported',
                             'criterion_audit':{c['id']:'supported' for c in group['criteria']}})
        return rows

    def build(self,rows=None):
        return judge_report.build_report(case='pitch',repeat=0,template=self.template,
                   profiles=self.protocol['judges'],scoring_config=self.scoring,
                   judge_ids=['J101','J102'],rows=self.rows() if rows is None else rows,
                   source={'kind':'PDF','coverage':'All 1 PDF pages','sha256':'fixture'})

    def test_report_has_judge_category_scores_without_panel_aggregation(self):
        report=self.build()
        self.assertEqual(judge_report.report_errors(report,self.template,['J101','J102']),[])
        encoded=__import__('json').dumps(report)
        for key in judge_report.FORBIDDEN_AGGREGATE_KEYS:self.assertNotIn(f'"{key}"',encoded)
        self.assertEqual(report['score_policy']['aggregation'],'none')
        self.assertIn('directly chooses',report['score_policy']['derivation'])
        first=report['matrix']['category_rows'][0]['cells']
        self.assertEqual([(cell['judge_id'],cell['score']) for cell in first],[('J101',8),('J102',4)])
        evidence_levels=[item['evidence_level'] for item in report['judge_evaluations'][0]['categories'][0]['criteria']]
        self.assertEqual(set(evidence_levels),{2})
        self.assertNotIn('anchor_score',encoded)

    def test_missing_judge_category_is_unavailable_not_zero(self):
        rows=self.rows();rows.pop(0)
        report=self.build(rows)
        category=report['judge_evaluations'][0]['categories'][0]
        self.assertEqual(category['score_status'],'unavailable')
        self.assertIsNone(category['score']);self.assertIsNone(category['provisional_score'])

    def test_source_failure_still_produces_a_complete_unavailable_report(self):
        reports=full.build_reports([],self.template,self.protocol,self.scoring,
                                  {'pitch':{'kind':'PDF'}},['J101'],['pitch'],1)
        self.assertEqual(len(reports),1)
        categories=reports[0]['judge_evaluations'][0]['categories']
        self.assertEqual(len(categories),5)
        self.assertTrue(all(item['score_status']=='unavailable' and item['score'] is None for item in categories))

    def test_failed_audit_exposes_only_a_labelled_provisional_score(self):
        rows=self.rows();rows[0]['audit_passed']=False
        report=self.build(rows);category=report['judge_evaluations'][0]['categories'][0]
        self.assertIsNone(category['score']);self.assertEqual(category['provisional_score'],8)
        self.assertEqual(category['score_status'],'needs_review')
        self.assertIn('8†',judge_report.render_markdown(report))

    def test_judge_traits_are_visible_and_distinct(self):
        report=self.build();profiles=[item['judge'] for item in report['judge_evaluations']]
        self.assertEqual((profiles[0]['strictness'],profiles[0]['risk_tolerance']),(2,5))
        self.assertEqual((profiles[1]['strictness'],profiles[1]['risk_tolerance']),(5,1))
        self.assertNotEqual(profiles[0]['decision_style'],profiles[1]['decision_style'])
        self.assertTrue(profiles[0]['rewards']);self.assertTrue(profiles[1]['penalizes'])
        self.assertTrue(profiles[0]['advancement_policy']);self.assertTrue(profiles[1]['advancement_policy'])
        self.assertEqual(set(profiles[0]['category_decision_contracts']),judge_report.CATEGORY_IDS)
        self.assertEqual(self.scoring['score_method']['score_type'],'whole_number')


class ProfileBehaviorGateTests(unittest.TestCase):
    def test_between_profile_gap_must_exceed_one_point_and_repeat_noise(self):
        rows=[]
        for case in ['calibration-forecast','calibration-loi']:
            rows.extend({'case':case,'judge':'J101','score':score} for score in [6.1,6.3,6.2])
            rows.extend({'case':case,'judge':'J102','score':score} for score in [3.8,3.9,3.7])
        checks=challenges.profile_direction_checks(rows)
        self.assertEqual(len(checks),2);self.assertTrue(all(item['passed'] for item in checks))
        self.assertTrue(all(item['between_profile_gap']>item['max_within_profile_repeat_spread'] for item in checks))

    def test_clustered_scores_fail_the_profile_behavior_gate(self):
        rows=[]
        for case in ['calibration-forecast','calibration-loi']:
            rows.extend({'case':case,'judge':'J101','score':score} for score in [3.2,3.4,3.3])
            rows.extend({'case':case,'judge':'J102','score':score} for score in [3.1,3.3,3.2])
        self.assertTrue(all(not item['passed'] for item in challenges.profile_direction_checks(rows)))

    def test_panel_variation_reports_range_without_an_aggregate_score(self):
        rows=[]
        for case in ['calibration-forecast','calibration-loi','calibration-paid']:
            rows.extend({'case':case,'judge':judge,'repeat':0,'score':score}
                        for judge,score in [('J101',6.5),('J102',2.5),('J103',4.0)])
        summary=challenges.panel_variation_summary(rows)
        self.assertEqual(len(summary),3)
        self.assertTrue(all(item['range']==4 and item['distinct_scores']==3 for item in summary))
        self.assertTrue(all('average' not in item and 'overall_score' not in item for item in summary))

    def test_repeatability_checks_every_judge_against_itself(self):
        rows=[]
        for case in ['calibration-forecast','calibration-loi','calibration-paid']:
            for judge,scores in [('J101',[3.0,3.5,3.5]),('J102',[2.0,1.5,1.5])]:
                rows.extend({'case':case,'judge':judge,'repeat':repeat,'score':score}
                            for repeat,score in enumerate(scores))
        summary=challenges.repeatability_summary(rows)
        self.assertEqual(len(summary),6)
        self.assertTrue(all(item['passed'] for item in summary))
        self.assertEqual(max(item['spread'] for item in summary),0.5)

    def test_repeatability_rejects_missing_or_unstable_series(self):
        rows=[{'case':'calibration-forecast','judge':'J101','repeat':0,'score':2.0},
              {'case':'calibration-forecast','judge':'J101','repeat':1,'score':4.0},
              {'case':'calibration-forecast','judge':'J101','repeat':2,'score':5.0}]
        summary=challenges.repeatability_summary(rows)
        self.assertEqual(len(summary),1)
        self.assertFalse(summary[0]['passed'])

    def test_anonymous_profile_causality_requires_direction_noise_and_neutral_order(self):
        rows=[]
        for case in causality.CASES:
            values={'early_stage':[5.0,5.5,5.0],
                    'financial':[2.5,3.0,3.0],
                    'neutral':[4.0,4.0,4.5]}
            for profile,scores in values.items():
                rows.extend({'case':case,'profile':profile,'repeat':repeat,'score':score}
                            for repeat,score in enumerate(scores))
        checks=causality.causal_checks(rows)
        self.assertEqual(len(checks),2)
        self.assertTrue(all(item['passed'] for item in checks))

    def test_anonymous_profile_causality_rejects_identity_independent_clustering(self):
        rows=[]
        for case in causality.CASES:
            for profile in causality.PROFILE_KEYS:
                rows.extend({'case':case,'profile':profile,'repeat':repeat,'score':score}
                            for repeat,score in enumerate([3.0,3.2,3.1]))
        self.assertTrue(all(not item['passed'] for item in causality.causal_checks(rows)))

    def test_full_acceptance_metrics_keep_repeatability_and_panel_diversity_separate(self):
        template={'groups':[{'id':'category','criteria':[{'id':'criterion'}]}]}
        rows=[]
        for judge,scores in [('J101',[6.0,6.5,6.0]),('J102',[3.0,3.0,3.5])]:
            for repeat,score in enumerate(scores):
                rows.append({'judge':judge,'group':'category','repeat':repeat,'score':score,
                             'answer':{'criteria':[{'criterion_id':'criterion','level':2}]}})
        metrics=acceptance.acceptance_metrics(rows,template,['J101','J102'])
        self.assertEqual(metrics['maximum_score_repeat_spread'],0.5)
        self.assertEqual(metrics['exact_criterion_level_repeat_fraction'],1)
        self.assertEqual(metrics['category_panel_spreads'][0]['repeat_spreads'],[3.0,3.5,2.5])

    def test_clustered_whole_number_scores_fail_practical_diversity_gate(self):
        template={'groups':[{'id':category,'criteria':[]} for category in judge_report.CATEGORY_IDS]}
        rows=[]
        judges=[f'J{i}' for i in range(10)]
        for category in judge_report.CATEGORY_IDS:
            for judge,score in zip(judges,[7,7,7,7,7,7,7,7,6,8]):
                rows.append({'judge':judge,'group':category,'repeat':0,'score':score,'answer':{'criteria':[]}})
        metrics=acceptance.acceptance_metrics(rows,template,judges,repeats=1)
        contract=core.read_json(acceptance.CONTRACT_PATH)
        gates=score_method.diversity_gates(metrics,contract)
        self.assertFalse(gates['all_category_repeats_use_broad_scale'])
        self.assertFalse(gates['all_category_repeats_avoid_single_score_dominance'])
        self.assertFalse(gates['all_category_repeats_avoid_adjacent_pair_collapse'])
        self.assertFalse(gates['all_categories_have_practical_separation'])

    def test_separated_profiles_pass_practical_diversity_gate(self):
        template={'groups':[{'id':category,'criteria':[]} for category in judge_report.CATEGORY_IDS]}
        rows=[]
        judges=[f'J{i}' for i in range(10)]
        for category in judge_report.CATEGORY_IDS:
            for judge,score in zip(judges,[3,4,5,6,7,8,4,5,6,7]):
                rows.append({'judge':judge,'group':category,'repeat':0,'score':score,'answer':{'criteria':[]}})
        metrics=acceptance.acceptance_metrics(rows,template,judges,repeats=1)
        contract=core.read_json(acceptance.CONTRACT_PATH)
        self.assertTrue(all(score_method.diversity_gates(metrics,contract).values()))

    def test_adjacent_pair_clustering_fails_even_with_four_distinct_scores(self):
        template={'groups':[{'id':category,'criteria':[]} for category in judge_report.CATEGORY_IDS]}
        rows=[]
        judges=[f'J{i}' for i in range(10)]
        for category in judge_report.CATEGORY_IDS:
            for judge,score in zip(judges,[4,5,6,6,6,6,7,7,7,7]):
                rows.append({'judge':judge,'group':category,'repeat':0,'score':score,'answer':{'criteria':[]}})
        metrics=acceptance.acceptance_metrics(rows,template,judges,repeats=1)
        contract=core.read_json(acceptance.CONTRACT_PATH)
        gates=score_method.diversity_gates(metrics,contract)
        self.assertEqual(metrics['category_diversity'][0]['minimum_repeat_distinct_scores'],4)
        self.assertFalse(gates['all_category_repeats_avoid_adjacent_pair_collapse'])

    def test_score_distribution_reports_repetition_without_hiding_absent_tail_scores(self):
        distribution=acceptance.score_distribution([4,5,6,6,6,7,7,7,7,8])
        self.assertEqual(distribution['counts'],{'4':1,'5':1,'6':3,'7':4,'8':1})
        self.assertEqual(distribution['dominant_fraction'],.4)
        self.assertEqual(distribution['maximum_adjacent_pair_fraction'],.7)
        self.assertNotIn('9',distribution['counts'])
        self.assertNotIn('10',distribution['counts'])

    def test_multifacet_severity_moves_lenient_and_strict_profiles_in_opposite_directions(self):
        calibration=core.read_json(multifacet.CALIBRATION_PATH)
        lenient={'strictness':1,'risk_tolerance':5}
        strict={'strictness':5,'risk_tolerance':1}
        self.assertGreater(multifacet.rater_severity(lenient,calibration),1.5)
        self.assertLess(multifacet.rater_severity(strict,calibration),-1.5)

    def test_multifacet_score_is_derived_and_clamped_without_model_number(self):
        calibration=core.read_json(multifacet.CALIBRATION_PATH)
        high=multifacet.derive_score(9.2,1.5,'exceeded',calibration)
        low=multifacet.derive_score(1.4,-1.5,'failed',calibration)
        middle=multifacet.derive_score(6.3,-.8,'satisfied',calibration)
        capped=multifacet.derive_score(9.2,1.5,'exceeded',calibration,ceiling=9)
        self.assertEqual(high['score'],10)
        self.assertEqual(low['score'],1)
        self.assertEqual(middle['score'],6)
        self.assertEqual(capped['score'],9)

    def test_multifacet_ten_requires_two_exceptional_selected_criteria_and_strong_fit(self):
        criteria=[{'criterion_id':'a','level':4},{'criterion_id':'b','level':4}]
        self.assertEqual(multifacet.evidence_ceiling(criteria,'a','b','exceeded'),10)
        self.assertEqual(multifacet.evidence_ceiling(criteria,'a','b','satisfied'),9)
        criteria[1]['level']=3
        self.assertEqual(multifacet.evidence_ceiling(criteria,'a','b','exceeded'),9)

    def test_multifacet_priority_attainment_is_deterministic(self):
        criteria=lambda decisive,secondary:[
            {'criterion_id':'a','level':decisive},
            {'criterion_id':'b','level':secondary},
        ]
        self.assertEqual(multifacet.priority_attainment(criteria(0,4),'a','b'),'failed')
        self.assertEqual(multifacet.priority_attainment(criteria(1,1),'a','b'),'failed')
        self.assertEqual(multifacet.priority_attainment(criteria(2,4),'a','b'),'partial')
        self.assertEqual(multifacet.priority_attainment(criteria(3,1),'a','b'),'partial')
        self.assertEqual(multifacet.priority_attainment(criteria(3,3),'a','b'),'satisfied')
        self.assertEqual(multifacet.priority_attainment(criteria(4,4),'a','b'),'exceeded')

    def test_multifacet_fixed_priorities_cover_every_judge_and_category(self):
        calibration=core.read_json(multifacet.CALIBRATION_PATH)
        template=core.read_json(full.TEMPLATE_PATH)
        allowed={group['id']:{item['id'] for item in group['criteria']}
                 for group in template['groups']}
        profiles=core.read_json(full.judge_report.PROFILE_PATH)['judges']
        for judge_id in profiles:
            self.assertEqual(set(calibration['fixed_profile_priorities'][judge_id]),set(allowed))
            for group_id,criterion_ids in allowed.items():
                priorities=multifacet.fixed_priorities(judge_id,group_id,calibration)
                self.assertIn(priorities['decisive'],criterion_ids)
                self.assertIn(priorities['secondary'],criterion_ids)
                self.assertNotEqual(priorities['decisive'],priorities['secondary'])

    def test_multifacet_calibration_portfolio_reaches_full_scale_monotonically(self):
        template=core.read_json(full.TEMPLATE_PATH)
        profiles=core.read_json(full.judge_report.PROFILE_PATH)['judges']
        calibration=core.read_json(multifacet.CALIBRATION_PATH)
        contract=core.read_json(acceptance.CONTRACT_PATH)
        rows=calibration_portfolio.build_portfolio_rows(template,profiles,calibration)
        summary=calibration_portfolio.summarize(rows,contract)
        self.assertTrue(summary['passed'])
        self.assertEqual(summary['overall_score_distribution']['distinct_scores'],10)
        self.assertEqual(summary['monotonic_judge_category_fraction'],1.0)
        self.assertEqual(min(row['score'] for row in rows),1)
        self.assertEqual(max(row['score'] for row in rows),10)

    def test_multifacet_profile_changes_criterion_importance_without_changing_levels(self):
        calibration=core.read_json(multifacet.CALIBRATION_PATH)
        group={'criteria':[{'id':'weak','weight':50},{'id':'strong','weight':50}]}
        shared=[{'criterion_id':'weak','level':1},{'criterion_id':'strong','level':4}]
        weak_first,shared_position=multifacet.profile_evidence_position(
            shared,group,'weak','strong',calibration)
        strong_first,second_shared=multifacet.profile_evidence_position(
            shared,group,'strong','weak',calibration)
        self.assertEqual(shared_position,second_shared)
        self.assertGreater(strong_first,weak_first)

    def test_decimal_precision_changes_only_display_granularity(self):
        self.assertEqual(decimal_precision.one_decimal(5.13,1,10,9),5.1)
        self.assertEqual(decimal_precision.one_decimal(8.6028,1,10,9),8.6)
        self.assertEqual(decimal_precision.one_decimal(9.488,1,10,9),9.0)
        self.assertEqual(decimal_precision.one_decimal(.163,1,10,9),1.0)
        self.assertEqual(decimal_precision.one_decimal(10.4,1,10,10),10.0)

    def test_decimal_display_contract_avoids_double_rounding_ambiguity(self):
        display=decimal_precision.display_scores(3.4777,1,10,9)
        self.assertEqual(display['category_score'],3)
        self.assertEqual(display['audit_pre_round_score'],3.5)
        self.assertIn('Do not round',display['audit_precision_note'])

    def test_decimal_comparison_splits_ties_without_rank_inversion(self):
        rows=[
            {'whole_score':7,'decimal_score':6.7,'raw_score':6.6545},
            {'whole_score':7,'decimal_score':6.9,'raw_score':6.8773},
            {'whole_score':8,'decimal_score':8.0,'raw_score':8.0403},
        ]
        comparison=decimal_precision.category_comparison(rows)
        self.assertEqual(comparison['whole']['tied_pairs'],1)
        self.assertEqual(comparison['one_decimal']['tied_pairs'],0)
        self.assertEqual(comparison['whole_number_ties_split_by_decimal'],1)
        self.assertEqual(comparison['rank_inversions'],0)

    def test_score_method_stability_gates_apply_only_to_confirmation_run(self):
        contract=core.read_json(acceptance.CONTRACT_PATH)
        stable={'maximum_score_repeat_spread':1,
                'p90_score_repeat_spread':1,
                'median_score_repeat_spread':0}
        unstable={'maximum_score_repeat_spread':2,
                  'p90_score_repeat_spread':2,
                  'median_score_repeat_spread':1}
        self.assertEqual(score_method.stability_gates(unstable,contract,repeats=1),{})
        self.assertTrue(all(score_method.stability_gates(stable,contract,repeats=3).values()))
        self.assertTrue(all(not value for value in
                            score_method.stability_gates(unstable,contract,repeats=3).values()))

    def test_percentile_uses_observed_upper_tail_without_interpolation(self):
        self.assertEqual(acceptance.percentile([0,0.5,1,1.5],.9),1.5)


class IndependentOpinionTests(unittest.TestCase):
    def test_judges_never_receive_peer_answers_and_failed_judge_stays_missing(self):
        class Provider:
            protocol=core.read_json(core.BASELINE/'protocol.json')
            sources={'pitch':{'units':[{'id':'page-1'}]}}
            requests=[]

            def ask(self,task,case,schema,instructions,extra=None):
                self.requests.append((task,instructions,extra))
                if task.endswith('/J103'):return None
                return {'private_output_marker':task}

        provider=Provider()
        result=diversity.panel_graph(provider).invoke({'case':'pitch','variant':'decision_contract','repeat':0,'rows':[]})
        self.assertEqual(len(result['rows']),10)
        self.assertEqual(len(provider.requests),10)
        self.assertTrue(all(extra is None and 'private_output_marker' not in prompt
                            for _,prompt,extra in provider.requests))
        self.assertIsNone(next(r['answer'] for r in result['rows'] if r['judge']=='J103'))

    def test_missing_opinion_auditor_cannot_receive_quality_credit(self):
        rows=[{'case':'pitch','variant':'decision_contract','repeat':0,'judge':j,'answer':None}
              for j in diversity.JUDGES]
        result=diversity.summarize(rows,[],[],[])
        panel=result['panels'][0]
        self.assertEqual(panel['grounded_both_orders'],0)
        self.assertEqual(panel['useful_both_orders'],0)
        self.assertEqual(panel['scope_matched_both_orders'],0)

    def test_opinion_citation_cannot_reference_another_submission(self):
        answer=diversity.negative_controls()[0]['answer']
        schema=diversity.schema_for({'units':[{'id':'page-4'}]})
        schema.model_validate(answer)
        altered=copy.deepcopy(answer);altered['observations'][0]['evidence_id']='another-submission'
        from pydantic import ValidationError
        with self.assertRaises(ValidationError):schema.model_validate(altered)

    def test_reused_opinion_rejects_changed_source_and_modified_judges_are_never_reused(self):
        import tempfile
        from pathlib import Path
        protocol=core.read_json(core.BASELINE/'protocol.json')
        sources={'pitch':{'units':[{'id':'page-4'}]}}
        schema=diversity.schema_for(sources['pitch']);task='pitch/decision_contract/r0/J101'
        answer=diversity.negative_controls()[0]['answer']
        record={'case':'pitch','evidence_sha256':core.digest(sources['pitch']['units']),
                'prompt_sha256':core.digest('original instructions'),'schema_sha256':core.digest(schema.model_json_schema()),
                'extra_sha256':core.digest(None),'result':answer}
        with tempfile.TemporaryDirectory() as tmp:
            harness=revision.RevisionHarness(protocol,sources,Path(tmp),prior={task:record})
            self.assertEqual(harness.ask(task,'pitch',schema,'original instructions'),answer)
            self.assertEqual(len(harness.calls),0)
            self.assertEqual(len(harness.reused),1)
            harness.sources['pitch']['units'][0]['id']='different-page'
            with self.assertRaises(AssertionError):harness.ask(task,'pitch',schema,'original instructions')
            with self.assertRaisesRegex(RuntimeError,'Provider calls disabled'):
                harness.ask('pitch/decision_contract/r0/J107','pitch',schema,'original instructions')


class SavedRealEvidenceRescoreTests(unittest.TestCase):
    def test_zero_level_uses_the_first_requirement_as_absence_evidence(self):
        group={'criteria':[{'id':'traction'},{'id':'team'}]}
        parent_row={
            'levels':{'traction':0,'team':3},
            'answer':{'checks':[
                {'requirement_id':'traction/L1','evidence_id':'page-2',
                 'observation':'No achieved traction is reported.','reason':'Only a forecast is shown.'},
                {'requirement_id':'team/L3','evidence_id':'page-7',
                 'observation':'Named operators have relevant experience.','reason':'Roles and history are specific.'},
            ]},
        }
        criteria=saved_rescore.shared_criteria(parent_row,group)
        self.assertEqual(criteria[0]['level'],0)
        self.assertEqual(criteria[0]['evidence_ids'],['page-2'])
        self.assertEqual(criteria[1]['level'],3)
        self.assertEqual(criteria[1]['evidence_ids'],['page-7'])

    def test_saved_decimal_comparison_exposes_ties_and_double_rounding(self):
        rows=[
            {'case':'pitch','repeat':0,'judge':'J101','group':'risk',
             'whole_score':3,'category_score':3,'decimal_score':3.4,'raw_score':3.39},
            {'case':'pitch','repeat':0,'judge':'J102','group':'risk',
             'whole_score':3,'category_score':3,'decimal_score':3.5,'raw_score':3.49},
        ]
        result=saved_decimal.comparison(rows)
        self.assertEqual(result['whole']['tied_pairs'],1)
        self.assertEqual(result['one_decimal']['tied_pairs'],0)
        self.assertEqual(result['whole_number_ties_split_by_decimal'],1)
        self.assertTrue(result['authoritative_whole_score_preserved'])
        self.assertEqual(result['decimal_re_round_disagreement_count'],1)
        self.assertEqual(result['rank_inversions'],0)


class CanonicalEvidenceTests(unittest.TestCase):
    @staticmethod
    def decision(level, evidence_ids=None, observation='Observed claim'):
        return {'criterion_id':'traction','status':'assessable','level':level,
                'evidence_kind':'reported_result','evidence_ids':evidence_ids or ['page-1'],
                'observation':observation,'reason':'The anchor requirements are met.'}

    def canonical(self,passes):
        return canonical_evidence.canonicalize(
            [{'criteria':[item]} if item else None for item in passes],
            ['traction'],'source-hash','template-hash')

    def test_two_of_three_majority_is_independent_of_pass_order(self):
        votes=[self.decision(3),self.decision(2),self.decision(3)]
        left=self.canonical(votes)
        right=self.canonical(list(reversed(votes)))
        self.assertTrue(left['publishable'])
        self.assertEqual(left['canonical_criteria'],right['canonical_criteria'])
        self.assertEqual(left['canonical_criteria'][0]['level'],3)

    def test_three_way_ordinal_split_uses_median_and_retains_audit_flag(self):
        result=self.canonical([self.decision(1),self.decision(2),self.decision(3)])
        self.assertTrue(result['publishable'])
        self.assertFalse(result['needs_human_review'])
        self.assertEqual(result['canonical_criteria'][0]['level'],2)
        self.assertEqual(result['criteria'][0]['resolution'],'ordinal_median')
        self.assertIn('no_anchor_majority',result['criteria'][0]['audit_flags'])

    def test_disjoint_majority_citations_are_preserved_as_an_audit_flag(self):
        result=self.canonical([
            self.decision(3,['page-1']),self.decision(3,['page-2']),self.decision(2,['page-1'])
        ])
        self.assertTrue(result['publishable'])
        self.assertTrue(result['criteria'][0]['citation_disagreement'])
        self.assertEqual(result['canonical_criteria'][0]['evidence_ids'],['page-1','page-2'])

    def test_changed_source_or_template_invalidates_canonical_cache(self):
        result=self.canonical([self.decision(3),self.decision(3),self.decision(2)])
        self.assertTrue(canonical_evidence.cache_matches(
            result,'source-hash','template-hash'))
        self.assertFalse(canonical_evidence.cache_matches(
            result,'changed-source','template-hash'))
        self.assertFalse(canonical_evidence.cache_matches(
            result,'source-hash','changed-template'))


class OpinionGateMetricTests(unittest.TestCase):
    @staticmethod
    def rows():
        patterns={
            'J101':[1,2,3,4],
            'J102':[2,3,4,5],
            'J103':[1,3,5,7],
        }
        keys=[('a','g1'),('a','g2'),('b','g1'),('b','g2')]
        return [
            {'case':case,'group':group,'judge':judge,'repeat':0,'score':score}
            for judge,scores in patterns.items()
            for (case,group),score in zip(keys,scores)
        ]

    def test_judge_metric_fingerprints_remain_distinct_on_identical_panels(self):
        protocol=core.read_json(core.BASELINE/'protocol.json')
        result=opinion_gate.judge_metrics(
            self.rows(),['a','b'],[{'id':'g1'},{'id':'g2'}],
            ['J101','J102','J103'],protocol,
        )
        self.assertEqual(result['unique_fingerprints'],3)
        self.assertEqual(result['pair_count'],3)
        self.assertGreater(result['minimum_pair_disagreement_fraction'],0)

    def test_panel_metric_counts_each_source_category_once(self):
        result=opinion_gate.panel_metrics(
            self.rows(),['a','b'],[{'id':'g1'},{'id':'g2'}],
            ['J101','J102','J103'],
        )
        self.assertEqual(result['panel_count'],4)
        self.assertEqual(len(result['panels']),4)
        self.assertTrue(all(item['count']==3 for item in result['panels']))


if __name__=='__main__':unittest.main(verbosity=2)
