"""Offline fault and concurrent-request tests; no provider calls or credentials."""
import copy
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

import compare_algorithms as core
import full_rubric_benchmark as full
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
                else:
                    context=__import__('json').loads(extra)
                    self.assert_isolated(case,[v['detail'] for v in context['facts']])
                    result={'criteria':[{'criterion_id':c['id'],'status':'assessable','level':2,'evidence_kind':'description',
                             'evidence_ids':[ref],'observation':case,'reason':'A simulated score for isolation testing.'}
                             for c in context['category']['criteria']],
                            'perspective':case,'main_concern':case,'next_test':case}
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
        self.assertEqual(len(provider.requests),265)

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


if __name__=='__main__':unittest.main(verbosity=2)
