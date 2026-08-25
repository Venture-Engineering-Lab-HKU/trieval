#!/usr/bin/env node

import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const WORKSPACE = path.dirname(ROOT)
const RESULTS = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08/machine_results.json')
const VISION_RESULTS = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08/vision_results.json')
const OUT_DIR = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08')
const ZIP_DIR = path.join(WORKSPACE, 'Cohorts')

function safe(value) {
  return String(value || '').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 140)
}

async function sha(file) {
  const hash = crypto.createHash('sha256')
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', resolve)
    stream.on('error', reject)
  })
  return hash.digest('hex')
}

async function extract(zip, member, destination) {
  await fsp.mkdir(path.dirname(destination), { recursive: true })
  const current = await fsp.stat(destination).catch(() => null)
  if (current?.size > 0) return 'reused'
  await new Promise((resolve, reject) => {
    const child = spawn('unzip', ['-p', zip, member], { stdio: ['ignore', 'pipe', 'pipe'] })
    const output = fs.createWriteStream(destination)
    let stderr = ''
    let closed = false
    let finished = false
    let code = null
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.on('error', reject)
    output.on('error', reject)
    child.stdout.pipe(output)
    const done = () => {
      if (!closed || !finished) return
      if (code === 0) resolve()
      else reject(new Error(`unzip exited ${code}: ${stderr.trim()}`))
    }
    child.on('close', (value) => { code = value; closed = true; done() })
    output.on('finish', () => { finished = true; done() })
  })
  return 'fresh'
}

async function parallel(items, concurrency, mapper) {
  let next = 0
  const workers = Array.from({ length: concurrency }, async () => {
    while (next < items.length) await mapper(items[next++])
  })
  await Promise.all(workers)
}

function html(data) {
  const embedded = JSON.stringify(data).replaceAll('<', '\\u003c')
  return String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>A5/A8 team-page manual review</title>
<style>
:root{color-scheme:light;--ink:#172033;--muted:#667085;--line:#d7dce5;--paper:#fff;--wash:#f4f6fa;--blue:#2156d9;--amber:#b45309;--green:#067647;--red:#b42318}*{box-sizing:border-box}body{margin:0;background:var(--wash);color:var(--ink);font:14px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,sans-serif}header{position:sticky;top:0;z-index:5;background:#101828;color:white;padding:14px 20px;box-shadow:0 2px 8px #0003}.top{display:flex;gap:14px;align-items:center;flex-wrap:wrap}h1{font-size:18px;margin:0;margin-right:auto}.progress{font-variant-numeric:tabular-nums}.bar{width:180px;height:8px;border-radius:8px;background:#344054;overflow:hidden}.bar i{display:block;height:100%;background:#53b1fd;width:0}.filters{display:grid;grid-template-columns:2fr repeat(4,minmax(105px,1fr));gap:8px;margin-top:12px}.filters input,.filters select{width:100%;padding:8px;border:1px solid #475467;border-radius:6px;background:#fff;color:#111827}.layout{display:grid;grid-template-columns:320px minmax(0,1fr);min-height:calc(100vh - 112px)}aside{border-right:1px solid var(--line);background:white;overflow:auto;height:calc(100vh - 112px);position:sticky;top:112px}.queue{list-style:none;margin:0;padding:0}.queue button{display:block;width:100%;border:0;border-bottom:1px solid var(--line);padding:11px 14px;text-align:left;background:#fff;color:var(--ink);cursor:pointer}.queue button:hover,.queue button.active{background:#eef4ff}.queue small{display:block;color:var(--muted);margin-top:3px}.tag{display:inline-block;border-radius:999px;padding:2px 7px;margin-right:4px;background:#e4e7ec;color:#344054;font-size:11px}.tag.pilot{background:#fef0c7;color:#93370d}.tag.done{background:#d1fadf;color:#05603a}.tag.flag{background:#fee4e2;color:#912018}main{padding:20px;max-width:1500px}.notice{background:#fef3f2;border:2px solid #f04438;padding:12px 14px;border-radius:8px;margin-bottom:14px;color:#912018}.deck-head{display:flex;gap:12px;align-items:flex-start;margin-bottom:12px}.deck-head h2{margin:0;font-size:22px}.deck-head .nav{margin-left:auto;display:flex;gap:6px}button.primary,button.secondary,button.good,button.skip{border:0;border-radius:6px;padding:9px 13px;cursor:pointer;font-weight:650}.primary{background:var(--blue);color:white}.secondary{background:#e4e7ec;color:#1d2939}.good{background:var(--green);color:#fff}.skip{background:#fef0c7;color:#93370d}.grid{display:grid;grid-template-columns:minmax(480px,1.3fr) minmax(360px,.7fr);gap:16px}.panel{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:14px;box-shadow:0 1px 3px #10182812}.machine{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.metric{background:#eff8ff;padding:9px;border-radius:7px}.metric b{display:block;font-size:19px}.metric span{color:#175cd3;font-size:12px}.evidence{white-space:pre-wrap;background:#f8fafc;padding:9px;border-radius:6px;margin-top:10px;color:#344054}.page-strip{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}.page-strip figure{margin:0}.page-strip img{display:block;width:100%;border:1px solid var(--line);border-radius:7px}.page-strip figcaption{font-size:12px;color:var(--muted);margin-top:3px}.pdf-wrap{margin-top:12px}.pdf-wrap iframe{width:100%;height:720px;border:1px solid var(--line);border-radius:7px;background:#e4e7ec}.pdf-placeholder{height:110px;display:grid;place-items:center;border:1px dashed #98a2b3;border-radius:7px;background:#f8fafc}.form{display:grid;grid-template-columns:1fr 1fr;gap:11px}.field.full{grid-column:1/-1}.field label{display:block;font-weight:650;margin-bottom:4px}.field input,.field select,.field textarea{width:100%;padding:8px;border:1px solid #98a2b3;border-radius:6px;font:inherit;background:white}.field textarea{min-height:72px;resize:vertical}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.help{font-size:12px;color:var(--muted)}.flags{color:var(--red)}footer{padding:12px 20px;color:var(--muted)}@media(max-width:900px){.layout{display:block}aside{height:250px;position:static;border-right:0}.grid{grid-template-columns:1fr}.filters{grid-template-columns:1fr 1fr}.pdf-wrap iframe{height:520px}}
</style></head><body>
<header><div class="top"><h1>A5/A8 team-page manual review</h1><span class="progress" id="progress">0 / 10 required reviewed</span><div class="bar"><i id="bar"></i></div><button class="primary" id="exportJson">Export JSON</button><button class="secondary" id="exportCsv">Export CSV</button></div>
<div class="filters"><input id="search" placeholder="Search team or deck"><select id="wave"><option value="">All waves</option><option>A5</option><option>A8</option></select><select id="cohort"><option value="">All cohorts</option><option>1</option><option>2</option><option>3</option><option>4</option></select><select id="state"><option value="pilot" selected>Required 10 A8 gate</option><option value="unreviewed">All unreviewed first</option><option value="all">All records</option><option value="reviewed">Reviewed only</option><option value="flagged">Machine absent/low confidence</option></select><select id="sort"><option value="priority">Priority</option><option value="team">Team name</option></select></div></header>
<div class="layout"><aside><ul class="queue" id="queue"></ul></aside><main id="main"></main></div>
<footer>Data stays in this browser until you export it. Re-opening this same HTML file restores saved work from local storage.</footer>
<script>const decks=${embedded};const KEY='a5a8-team-review-v1';let reviews=JSON.parse(localStorage.getItem(KEY)||'{}');let current=null;const q=s=>document.querySelector(s);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function visual(d){return d.vision||{}}function val(d,k,f=''){return reviews[d.deck.deck_id]?.[k]??f}function save(d,patch){reviews[d.deck.deck_id]={...(reviews[d.deck.deck_id]||{}),...patch,updated_at:new Date().toISOString()};localStorage.setItem(KEY,JSON.stringify(reviews));renderQueue();progress()}
function filtered(){let a=[...decks],s=q('#search').value.toLowerCase(),w=q('#wave').value,c=q('#cohort').value,st=q('#state').value;a=a.filter(d=>(!s||(d.deck.team_name+' '+d.deck.source_pdf_filename).toLowerCase().includes(s))&&(!w||d.deck.wave===w)&&(!c||String(d.deck.cohort)===c));if(st==='reviewed')a=a.filter(d=>reviews[d.deck.deck_id]?.status);if(st==='pilot')a=a.filter(d=>d.pilot);if(st==='flagged')a=a.filter(d=>visual(d).n_founding_team==null||visual(d).confidence!=='high');if(st==='unreviewed')a.sort((x,y)=>Number(!!reviews[x.deck.deck_id]?.status)-Number(!!reviews[y.deck.deck_id]?.status));if(q('#sort').value==='team')a.sort((x,y)=>x.deck.team_name.localeCompare(y.deck.team_name)||x.deck.wave.localeCompare(y.deck.wave));else a.sort((x,y)=>Number(y.pilot)-Number(x.pilot)||String(visual(x).confidence).localeCompare(String(visual(y).confidence))||x.deck.cohort-y.deck.cohort||x.deck.team_name.localeCompare(y.deck.team_name));return a}
function renderQueue(){const list=filtered();q('#queue').innerHTML=list.map(d=>{const r=reviews[d.deck.deck_id],v=visual(d),pages=[...(v.team_page_numbers||[]),...(v.advisor_page_numbers||[])];return '<li><button data-id="'+esc(d.deck.deck_id)+'" class="'+(current===d.deck.deck_id?'active':'')+'"><b>'+esc(d.deck.team_name)+' · '+d.deck.wave+'</b><small>Cohort '+d.deck.cohort+' · visual p. '+esc(pages.join(', ')||'abstained')+'</small>'+(d.pilot?'<span class="tag pilot">10-deck gate</span>':'')+(r?.status?'<span class="tag done">'+esc(r.status)+'</span>':'')+(v.n_founding_team==null||v.confidence!=='high'?'<span class="tag flag">review</span>':'')+'</button></li>'}).join('');q('#queue').querySelectorAll('button').forEach(b=>b.onclick=()=>openDeck(b.dataset.id));if(!current&&list[0])openDeck(list[0].deck.deck_id)}
function field(label,id,type='input',full=false,help=''){return '<div class="field '+(full?'full':'')+'"><label for="'+id+'">'+label+'</label>'+(type==='textarea'?'<textarea id="'+id+'"></textarea>':type==='select'?'<select id="'+id+'"><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option><option value="unclear">Unclear</option></select>':'<input id="'+id+'">')+(help?'<div class="help">'+help+'</div>':'')+'</div>'}
function openDeck(id){
  current=id;const d=decks.find(x=>x.deck.deck_id===id),v=visual(d),r=reviews[id]||{};
  const founders=(v.people||[]).filter(x=>x.category==='founding_team').map(x=>x.name_as_printed+' | '+x.title_as_printed).join('\n');
  const advisors=(v.people||[]).filter(x=>x.category==='advisor').map(x=>x.name_as_printed+' | '+x.title_as_printed).join('\n');
  const csuite=(v.c_suite_members||[]).map(x=>x.name_as_printed+' | '+x.title_as_printed).join('\n');
  const images=(d.vision_candidates||[]).map(x=>'<figure><a href="'+encodeURI(x.image_path)+'" target="_blank"><img loading="lazy" src="'+encodeURI(x.image_path)+'" alt="Rendered candidate page '+x.page_number+'"></a><figcaption>Page '+x.page_number+'</figcaption></figure>').join('');
  const firstPage=v.team_page_numbers?.[0]||v.advisor_page_numbers?.[0]||d.vision_candidates?.[0]?.page_number||1;
  q('#main').innerHTML='<div class="notice"><b>Old output withdrawn.</b> The blue values below are new local visual suggestions, not validated answers. Human fields remain blank and are never auto-filled. Check every shown page and the full PDF; if a person appears under an Advisor heading, keep them out of the team/founding-team count even when their card says CEO.</div><div class="deck-head"><div><h2>'+esc(d.deck.team_name)+' · '+d.deck.wave+'</h2><div>Cohort '+d.deck.cohort+' · '+esc(d.deck.source_pdf_filename)+(d.pilot?' · <span class="tag pilot">required 10-A8 accuracy gate</span>':'')+'</div></div><div class="nav"><button class="secondary" id="prev">Previous</button><button class="secondary" id="next">Next</button></div></div><div class="grid"><section><div class="panel"><h3>Local visual suggestion — verify, do not copy blindly</h3><div class="machine"><div class="metric"><b>'+(v.n_founding_team??'—')+'</b><span>founding/team count '+(v.n_founding_team==null?'(abstained)':'')+'</span></div><div class="metric"><b>'+(v.n_advisors??'—')+'</b><span>advisor count '+(v.n_advisors==null?'(abstained)':'')+'</span></div><div class="metric"><b>'+esc(v.confidence||'abstain')+'</b><span>visual-signal confidence</span></div></div><div class="evidence"><b>Team pages:</b> '+esc((v.team_page_numbers||[]).join(', ')||'not classified')+'\n<b>Advisor pages:</b> '+esc((v.advisor_page_numbers||[]).join(', ')||'not classified')+'\n<b>Suggested team/founding people and titles:</b>\n'+esc(founders||'none parsed — inspect image')+'\n\n<b>Suggested advisors/titles:</b>\n'+esc(advisors||'none parsed — inspect image')+'\n\n<b>Suggested C-suite:</b>\n'+esc(csuite||'none parsed')+'\n\n<b>Female field:</b> deliberately blank; visual review required.</div><div class="page-strip">'+images+'</div><div class="pdf-wrap"><div class="pdf-placeholder"><button class="primary" id="loadPdf">Load full PDF ('+d.deck.page_count+' pages)</button></div></div></div></section><section><div class="panel"><h3>Human coding</h3><div class="form">'+field('Team page present','team_page','select')+field('Team page numbers','pages')+field('Total team/founding-team count','founders','input',false,'Unique people shown as the team; do not include advisors.')+field('Advisor count','advisors','input',false,'Enter 0 when none are shown.')+field('Team/founding people and titles','founder_titles','textarea',true,'Exactly one person per line: Name | printed title')+field('C-suite people and titles','csuite','textarea',true,'Only explicit CEO/CTO/etc. or Chief … Officer')+field('Females and titles','females','textarea',true,'One person per line: Name | printed title. Record visual uncertainty in notes.')+field('Advisor people and titles','advisor_titles','textarea',true,'Exactly one person per line; leave blank when advisor count is 0.')+field('Correction notes / reasons','notes','textarea',true,'Explain missed page, image-only text, face/name binding, advisor separation, or other uncertainty.')+'</div><div class="actions"><button class="primary" id="correct">Save reviewed</button><button class="skip" id="skip">Skip / uncertain</button></div><p class="help">No suggestion is copied into these fields. Existing browser-saved edits are preserved. All changes auto-save locally.</p></div></section></div>';
  const set=(x,value)=>{const e=q('#'+x);if(e)e.value=value??''};const keys=['team_page','pages','founders','advisors','founder_titles','csuite','females','advisor_titles','notes'];for(const k of keys)set(k,r[k]??'');
  const draft=()=>{let o={...(reviews[id]||{})};for(const k of keys)o[k]=q('#'+k).value;reviews[id]={...o,updated_at:new Date().toISOString()};localStorage.setItem(KEY,JSON.stringify(reviews))};for(const k of keys)q('#'+k).oninput=draft;
  q('#loadPdf').onclick=()=>{q('.pdf-wrap').innerHTML='<iframe title="Pitch deck" src="'+encodeURI(d.pdf_path)+'#page='+firstPage+'"></iframe><p><a href="'+encodeURI(d.pdf_path)+'" target="_blank">Open PDF in a new window</a></p>'};
  const collect=status=>{let o={status};for(const k of keys)o[k]=q('#'+k).value.trim();if(status==='reviewed'){const lines=x=>x.split(/\r?\n/).map(v=>v.trim()).filter(Boolean).length;if(!['yes','no'].includes(o.team_page))return alert('Choose Yes or No for team page present.');if(o.team_page==='yes'){if(!o.pages)return alert('Enter the team page number(s).');if(!/^\d+$/.test(o.founders)||Number(o.founders)<1)return alert('Enter a positive whole-number team/founding-team count.');if(lines(o.founder_titles)!==Number(o.founders))return alert('The team count must match the number of people/title lines.');}if(!/^\d+$/.test(o.advisors))return alert('Enter a whole-number advisor count, including 0 when none are shown.');if(lines(o.advisor_titles)!==Number(o.advisors))return alert('The advisor count must match the number of advisor/title lines.');}save(d,o);go(1)};q('#correct').onclick=()=>collect('reviewed');q('#skip').onclick=()=>collect('uncertain');q('#prev').onclick=()=>go(-1);q('#next').onclick=()=>go(1);renderQueue();
}
function go(delta){const list=filtered(),i=list.findIndex(d=>d.deck.deck_id===current),n=list[i+delta];if(n)openDeck(n.deck.deck_id)}function progress(){const required=decks.filter(d=>d.pilot),gateDone=required.filter(d=>reviews[d.deck.deck_id]?.status==='reviewed').length,allDone=decks.filter(d=>reviews[d.deck.deck_id]?.status).length;q('#progress').textContent=gateDone+' / '+required.length+' required reviewed · '+allDone+' / '+decks.length+' total';q('#bar').style.width=(gateDone/required.length*100)+'%'}function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
q('#exportJson').onclick=()=>download('a5-a8-team-page-human-review.json',JSON.stringify({exported_at:new Date().toISOString(),reviews},null,2),'application/json');q('#exportCsv').onclick=()=>{const h=['deck_id','team_name','cohort','wave','status','team_page','pages','founders','advisors','founder_titles','csuite','females','advisor_titles','notes','updated_at'],e=v=>'"'+String(v??'').replaceAll('"','""')+'"',rows=decks.filter(d=>reviews[d.deck.deck_id]).map(d=>{let r=reviews[d.deck.deck_id];return [d.deck.deck_id,d.deck.team_name,d.deck.cohort,d.deck.wave,...h.slice(4).map(k=>r[k]??'')].map(e).join(',')});download('a5-a8-team-page-human-review.csv',[h.join(','),...rows].join('\n'),'text/csv')};for(const id of ['search','wave','cohort','state','sort'])q('#'+id).oninput=()=>{current=null;renderQueue()};progress();renderQueue();
</script></body></html>`
}

async function main() {
  const [results, visionResults] = await Promise.all([fsp.readFile(RESULTS, 'utf8').then(JSON.parse), fsp.readFile(VISION_RESULTS, 'utf8').then(JSON.parse)])
  if (results.length !== 313) throw new Error(`Expected 313 machine results; found ${results.length}`)
  if (visionResults.length !== 313) throw new Error(`Expected 313 visual results; found ${visionResults.length}`)
  const visionById = new Map(visionResults.map((result) => [result.deck.deck_id, result]))
  const pdfDir = path.join(OUT_DIR, 'review-assets', 'pdfs')
  await fsp.mkdir(pdfDir, { recursive: true })
  let completed = 0
  await parallel(results, 5, async (result) => {
    const output = path.join(pdfDir, `${safe(result.deck.deck_id)}.pdf`)
    const status = await extract(path.join(ZIP_DIR, result.deck.source_zip), result.deck.source_pdf_path_in_zip, output)
    if (status === 'fresh' && await sha(output) !== result.deck.source_pdf_sha256) throw new Error(`Checksum mismatch: ${result.deck.deck_id}`)
    result.pdf_path = `review-assets/pdfs/${path.basename(output)}`
    completed += 1
    if (completed % 25 === 0) process.stdout.write(`Prepared ${completed}/${results.length} PDFs\n`)
  })
  const pilotIds = new Set(results.filter((result) => result.deck.wave === 'A8')
    .sort((a, b) => {
      const hash = (deck) => { let v = 2166136261; for (const c of `${deck.team_name}|${deck.wave}`) v = Math.imul(v ^ c.charCodeAt(0), 16777619); return v >>> 0 }
      return hash(a.deck) - hash(b.deck)
    }).slice(0, 10).map((result) => result.deck.deck_id))
  results.forEach((result) => {
    const visionResult = visionById.get(result.deck.deck_id)
    result.pilot = pilotIds.has(result.deck.deck_id)
    result.vision = visionResult?.normalized || null
    result.vision_candidates = visionResult?.candidate_pages || []
  })
  const output = path.join(OUT_DIR, 'manual-review.html')
  await fsp.writeFile(output, html(results), 'utf8')
  await fsp.writeFile(path.join(OUT_DIR, 'README.txt'), `Open manual-review.html in Chrome or another modern browser.\nThe earlier machine composition fields are invalidated. New local visual suggestions and rendered evidence pages are shown but never prefilled.\nReview the highlighted 10 A8 decks first and export JSON. Review data is saved in browser localStorage until exported.\n`, 'utf8')
  process.stdout.write(`${output}\n`)
}

await main()
