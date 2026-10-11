import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import React from 'react'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'

const { csvCell,csvTable }=loadWebSource('lib/exports/csv.ts')
const { readExportPages }=loadWebSource('lib/exports/read-pages.ts')
const { storedScoreMax,commonScoreMax }=loadWebSource('lib/evaluation/reports/score-scale.ts')
const { projectPlatformAnalytics }=loadWebSource('lib/workspace/analytics/platform-analytics-model.ts')
for(const value of ['=HYPERLINK("https://example.invalid")','+SUM(1,2)','-1+2','@SUM(1)','  =1+1','\ttext','\rtext','\ntext','\u0000=1']) test('spreadsheet formula/control text is neutralized: '+JSON.stringify(value),()=>{
  assert.ok(csvCell(value).startsWith('"\''));assert.equal(csvCell(value).slice(2,-1).replace(/""/g,'"'),value)
})
test('numeric negatives, nulls, quotes, commas and multiline text retain CSV data semantics',()=>{
  assert.equal(csvCell(-5),'"-5"');assert.equal(csvCell(0),'"0"');assert.equal(csvCell(null),'""');assert.equal(csvCell('Quote "x",\nline'),'"Quote ""x"",\nline"')
  assert.equal(csvTable(['name','=1','with,comma'],[['safe','@bad',-5]]),'name,"\'=1","with,comma"\n"safe","\'@bad","-5"')
})
test('all active CSV writers import the shared protective serializer',()=>{
  for(const file of ['lib/workspace/comparison/export.ts','lib/workspace/submissions/submission-export.ts','lib/evaluation/admin-results/export.ts','app/admin/shortlist/page.tsx','app/api/exports/evaluations/route.ts']){
    const source=readFileSync(new URL('../src/'+file,import.meta.url),'utf8');assert.match(source,/@\/lib\/exports\/csv/);assert.doesNotMatch(source,/replace\(\/"\/g/)
  }
})
test('export reads all 1201 rows across finite 500-row pages',async()=>{
  const rows=Array.from({length:1201},(_,i)=>({id:String(i)})),calls=[]
  assert.deepEqual(await readExportPages(async(from,to)=>{calls.push([from,to]);return{data:rows.slice(from,to+1),count:rows.length,error:null}},'id'),rows)
  assert.deepEqual(calls,[[0,499],[500,999],[1000,1499]])
})
for(const count of [null,-1,1.5,10001]) test('unknown/invalid/oversized export coverage rejects the whole file: '+count,async()=>{
  await assert.rejects(readExportPages(async()=>({data:[],count,error:null}),'id'))
})
test('truncated, duplicate, malformed and changing export pages never produce partial success',async()=>{
  for(const page of [{data:[{id:'1'}],count:2,error:null},{data:[{id:'1'},{id:'1'}],count:2,error:null},{data:[{}],count:1,error:null},{data:[],count:0,error:{message:'Denied'}}]) await assert.rejects(readExportPages(async()=>page,'id'))
  await assert.rejects(readExportPages(async from=>({data:from?[{id:'500'}]:Array.from({length:500},(_,i)=>({id:String(i)})),count:from?502:501,error:null}),'id'),/changed/)
})
test('stored provider provenance identifies 0–100 independently of observed scores',()=>{
  for(const reviewer_provider of ['openai-direct-pdf-lab','gemini-direct-pdf-lab']) assert.equal(storedScoreMax([{model_snapshot:{reviewer_provider}}]),100)
  for(const metadata of [null,{},[],{model_snapshot:{reviewer_provider:'legacy'}},{model_snapshot:{score_max:0}},{model_snapshot:{reviewer_provider:'openai-direct-pdf-lab',score_max:10}}]) assert.equal(storedScoreMax(metadata),null)
  assert.equal(storedScoreMax({model_snapshot:{score_max:5}}),5)
})
for(const rows of [[{score_max:100,overall_score:80},{score_max:10,overall_score:8}],[{overall_score:8}],[{score_max:10,overall_score:11}]]) test('mixed, unknown and out-of-range scores cannot be averaged: '+JSON.stringify(rows),()=>assert.equal(commonScoreMax(rows),null))
test('mixed-scale projections keep raw scores/counts/decisions but withhold incomparable averages',()=>{
  const reports=[{report_id:'a',deck_id:'da',score_max:100,average_score:80,pass_rate:1,decision:'recommended',created_at:'2026-10-01'},{report_id:'b',deck_id:'db',score_max:10,average_score:8,pass_rate:0,decision:'partial',created_at:'2026-10-02'}]
  const result=projectPlatformAnalytics({totalDecks:2,totalJobs:2,totalReports:2,reports,reviewerEvals:[],jobs:[]})
  assert.equal(result.averageScore,null);assert.deepEqual(result.scoreTrend,[]);assert.equal(result.passRate,50);assert.deepEqual(result.recentReports.map(r=>r.average_score),[80,8]);assert.match(result.scoreScaleNote,/withheld/)
})
test('verified direct scores use a 0–100 chart axis, never a guessed 5/10 axis',()=>{
  const plots=loadWebSource('components/analytics/platform/platform-analytics-plots.tsx')
  const nodes=value=>Array.isArray(value)?value.flatMap(nodes):React.isValidElement(value)?[value,...nodes(value.props.children)]:[]
  for(const plot of [plots.ScoreTrendPlot,plots.CriteriaPlot]) assert.ok(nodes(plot({data:[],scoreMax:100})).some(node=>JSON.stringify(node.props.domain)==='[0,100]'))
})
test('legacy CSV 100-point conversion requires a declared compatible scale, not a guessed multiplier',()=>{
  const { legacyScore100 }=loadWebSource('lib/workspace/comparison/export.ts')
  assert.equal(legacyScore100(6,[{min_score:0,max_score:10,weight:100}]),60)
  assert.equal(legacyScore100(4,[{min_score:0,max_score:5,weight:100}]),80)
  for(const metrics of [null,[],[{id:'unknown'}],[{min_score:1,max_score:10,weight:100}],[{min_score:0,max_score:10,weight:50}],[{min_score:0,max_score:5,weight:50},{min_score:0,max_score:10,weight:50}]]) assert.equal(legacyScore100(6,metrics),'')
})
test('shared result summaries recognize direct 0–100 provenance even when configured metrics use 0–10',()=>{
  const { adminDeckEvaluationSummaries }=loadWebSource('lib/evaluation/reports/summary-read.ts')
  const result=adminDeckEvaluationSummaries([{deck_id:'d1',average_score:80,pass_count:1,reviewer_count:1,created_at:'2026-10-11',evaluation_jobs:{model_snapshot:{reviewer_provider:'openai-direct-pdf-lab'},rubric_snapshot:{metrics:[{max_score:10}]}}}],[])
  assert.equal(result.get('d1').scale_max,100);assert.equal(result.get('d1').average_score,80)
})
test('bulk export requires explicit team scope for non-system administrators',async()=>{
  let reads=0
  const route=loadWebSource('app/api/exports/evaluations/route.ts',{'@/lib/workspace/cohort-utils':{assertCohortOwnership:async()=>true},'@/lib/server-auth':{adminRoles:()=>[],requireRole:async()=>({role:'team_admin',user:{id:'a'},supabase:{from(){reads++;throw new Error('Unexpected query')}}})}})
  assert.equal((await route.GET({url:'https://example.invalid/api/exports/evaluations'})).status,400);assert.equal(reads,0)
})
test('bulk export rejects missing exact coverage, instead of returning a truncated CSV',async()=>{
  const fixture=scriptedDatabase([{table:'evaluations',data:[],count:null}])
  const route=loadWebSource('app/api/exports/evaluations/route.ts',{'@/lib/workspace/cohort-utils':{assertCohortOwnership:async()=>true},'@/lib/server-auth':{adminRoles:()=>[],requireRole:async()=>({role:'super_admin',user:{id:'a'},supabase:fixture.db})}})
  assert.equal((await route.GET({url:'https://example.invalid/api/exports/evaluations'})).status,503)
})
