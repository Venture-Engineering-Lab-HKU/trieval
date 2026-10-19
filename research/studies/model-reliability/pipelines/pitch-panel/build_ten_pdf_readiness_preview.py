"""Build the self-contained live ten-PDF opinion-variation result page."""
from __future__ import annotations

import json
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full


RUN = full.OUTPUT / "ten-pdf-opinion-gate/20261018T112725854761Z"
INGESTION = full.OUTPUT / (
    "public-pdf-ingestion-checks/20261018T082743715072Z/summary.json"
)
OUTPUT = core.ROOT / (
    "research/studies/model-reliability/reports/ten-pdf-decimal-readiness-preview.html"
)


def main() -> None:
    summary = core.read_json(RUN / "summary.json")
    bundle = core.read_json(RUN / "bundle.json")
    ingestion = core.read_json(INGESTION)
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    payload = {
        "summary": summary,
        "sources": ingestion["sources"],
        "rows": [row for row in bundle["rows"] if row["repeat"] == 0],
        "judges": {
            judge_id: {"name": profile["name"], "role": profile["role"]}
            for judge_id, profile in protocol["judges"].items()
        },
        "categories": [
            {"id": group["id"], "name": group["name"]}
            for group in template["groups"]
        ],
    }
    data = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).replace(
        "</", "<\\/"
    )
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ten-PDF judge opinion result</title>
<style>
:root{{--paper:#f4f7fb;--surface:#fff;--ink:#142033;--muted:#5e6d82;--line:#ccd5e1;--blue:#1b4d8f;--blue-soft:#deebfb;--mint:#08775c;--mint-soft:#dff4ed;--amber:#96620b;--amber-soft:#fff0cc;--shadow:0 18px 50px rgba(27,77,143,.10);--heat-1:#f0f3f8;--heat-2:#e6edf7;--heat-3:#d8e5f7;--heat-4:#c9dcf5;--heat-5:#b8d3f1;--heat-6:#a3c6ec;--heat-7:#87b5e2;--heat-8:#659dd2;--heat-9:#3e7ebb;--heat-10:#205997}}
*{{box-sizing:border-box}}html{{scroll-behavior:smooth}}body{{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}}button,select{{font:inherit}}main{{width:min(1240px,calc(100% - 36px));margin:0 auto;padding:34px 0 72px}}
.mast{{display:grid;grid-template-columns:1.5fr .5fr;gap:24px;align-items:stretch}}.mast-copy{{padding:24px 0 28px;display:grid;gap:14px;align-content:center}}.eyebrow{{font:750 .74rem/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--blue)}}h1,h2,h3,p{{margin:0}}h1{{font:800 clamp(2.35rem,6vw,5.5rem)/.96 ui-rounded,"Arial Rounded MT Bold",-apple-system,sans-serif;letter-spacing:-.055em;text-wrap:balance;max-width:900px}}h2{{font:800 clamp(1.55rem,3vw,2.4rem)/1.05 ui-rounded,"Arial Rounded MT Bold",-apple-system,sans-serif;letter-spacing:-.03em}}h3{{font-size:1rem}}.lede{{font-size:1.08rem;color:var(--muted);max-width:760px}}
.verdict{{background:var(--mint);color:#fff;padding:26px;display:flex;flex-direction:column;justify-content:space-between;min-height:240px;box-shadow:var(--shadow)}}.verdict b{{font:850 3rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:-.04em}}.verdict span{{font-weight:750}}.verdict p{{max-width:30ch}}
.strip{{display:grid;grid-template-columns:repeat(5,1fr);gap:1px;background:var(--line);border:1px solid var(--line);margin:24px 0}}.stat{{background:var(--surface);padding:18px;min-height:116px}}.stat strong{{display:block;font:800 2rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--blue);font-variant-numeric:tabular-nums}}.stat span{{display:block;color:var(--muted);font-size:.86rem;margin-top:9px;line-height:1.25}}
section{{background:var(--surface);border:1px solid var(--line);box-shadow:var(--shadow);padding:26px;margin-top:20px}}.section-head{{display:flex;justify-content:space-between;gap:20px;align-items:end;margin-bottom:20px}}.section-copy{{display:grid;gap:7px}}.sub{{color:var(--muted);max-width:750px}}.toolbar{{display:flex;flex-wrap:wrap;gap:8px;align-items:center}}select,button{{border:1px solid var(--blue);background:#fff;color:var(--blue);padding:9px 12px;font-weight:700;cursor:pointer}}button[aria-pressed="true"]{{background:var(--blue);color:#fff}}select:focus-visible,button:focus-visible{{outline:3px solid #f1b844;outline-offset:2px}}
.table-wrap{{overflow-x:auto}}table{{border-collapse:collapse;width:100%;font-size:.88rem}}th,td{{padding:11px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}}th{{font:750 .7rem/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);background:#eef3f9;position:sticky;top:0;z-index:1}}.matrix th:not(:first-child),.matrix td:not(:first-child){{text-align:center}}.matrix td:not(:first-child){{font:850 1rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;min-width:150px}}.matrix td:first-child{{min-width:210px}}small{{display:block;color:var(--muted);font-size:.72rem;line-height:1.25;margin-top:4px}}.source-note{{display:flex;gap:12px;align-items:center;margin-top:14px;padding:12px 14px;background:var(--blue-soft);color:var(--blue)}}.source-note strong{{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}}
.evidence-grid{{display:grid;grid-template-columns:1fr 1fr;gap:18px}}.evidence-card{{border:1px solid var(--line);padding:20px;display:grid;gap:12px;align-content:start}}.evidence-card strong{{font:850 2.8rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--blue)}}.evidence-card.pass{{background:var(--mint-soft);border-color:#a8d8ca}}.evidence-card.pass strong{{color:var(--mint)}}.bar-list{{display:grid;gap:8px;margin-top:6px}}.bar-row{{display:grid;grid-template-columns:28px 1fr 34px;gap:9px;align-items:center;font:750 .78rem/1 ui-monospace,SFMono-Regular,Menlo,monospace}}.bar-track{{height:13px;background:#e6edf5}}.bar-fill{{display:block;height:100%;background:var(--blue)}}
.judge-grid{{display:grid;grid-template-columns:repeat(2,1fr);gap:1px;background:var(--line);border:1px solid var(--line)}}.judge-row{{background:#fff;padding:14px 16px;display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center}}.judge-row b{{display:block}}.judge-row .range{{font:800 .9rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--blue)}}.judge-row .mean{{font:850 1.55rem/1 ui-monospace,SFMono-Regular,Menlo,monospace;text-align:right}}.judge-row .mean small{{white-space:nowrap}}
.rules{{display:grid;gap:0;border-top:1px solid var(--line)}}.rule{{display:grid;grid-template-columns:1.25fr .35fr 1.7fr;gap:16px;padding:13px 0;border-bottom:1px solid var(--line)}}.pass-text{{color:var(--mint);font-weight:850;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}}.caution{{background:var(--amber-soft);border-left:4px solid var(--amber);padding:14px 16px;margin-top:18px;color:#624208}}
.conclusion{{background:var(--ink);color:#fff}}.conclusion .eyebrow{{color:#8fc5ff}}.conclusion p{{max-width:850px;margin-top:12px;color:#d9e2ef;font-size:1.04rem}}details{{margin-top:18px;border-top:1px solid var(--line);padding-top:14px}}summary{{font-weight:750;cursor:pointer}}details p{{color:var(--muted);margin-top:10px;max-width:900px}}
@media(max-width:900px){{.mast{{grid-template-columns:1fr}}.strip{{grid-template-columns:repeat(2,1fr)}}.evidence-grid,.judge-grid{{grid-template-columns:1fr}}.section-head{{align-items:start;flex-direction:column}}}}@media(max-width:560px){{main{{width:min(100% - 20px,1240px);padding-top:20px}}section{{padding:18px}}.strip{{grid-template-columns:1fr}}.rule{{grid-template-columns:1fr;gap:4px}}h1{{font-size:2.65rem}}}}
@media(prefers-reduced-motion:reduce){{html{{scroll-behavior:auto}}}}@media print{{body{{background:#fff}}main{{width:100%;padding:0}}section,.verdict{{box-shadow:none;break-inside:avoid}}button,select{{display:none}}}}
</style></head><body><main>
<header class="mast"><div class="mast-copy"><p class="eyebrow">Live ten-PDF result · 18 October 2026</p><h1>Yes—the judge profiles change the scores.</h1><p class="lede">The factual evidence is now fixed for an identical PDF. Ten judges then apply ten documented priorities to that same evidence. The result is stable on repeat and materially different across judges.</p></div><aside class="verdict"><div><b>PASS</b><p>Opinion-variation gate</p></div><p><span>Honest conclusion:</span> the research candidate now shows real profile-driven separation without targeting a consensus score.</p></aside></header>
<div class="strip"><div class="stat"><strong>360/360</strong><span>live provider calls succeeded</span></div><div class="stat"><strong>75.3%</strong><span>average pairwise judge disagreement</span></div><div class="stat"><strong>10/10</strong><span>unique judge score fingerprints</span></div><div class="stat"><strong>0</strong><span>maximum cached repeat drift</span></div><div class="stat"><strong>67</strong><span>distinct decimal values in 450 company scores</span></div></div>

<section><div class="section-head"><div class="section-copy"><p class="eyebrow">Inspect every result</p><h2>One PDF. Ten opinions. Five categories.</h2><p class="sub">Choose any tested PDF and switch between the authoritative whole score and the one-decimal audit value.</p></div><div class="toolbar"><label for="caseSelect" class="eyebrow">PDF</label><select id="caseSelect"></select><button id="whole" aria-pressed="true">Whole score</button><button id="decimal" aria-pressed="false">Decimal audit</button></div></div><div class="table-wrap"><table class="matrix"><thead id="matrixHead"></thead><tbody id="matrixBody"></tbody></table></div><div class="source-note" id="sourceNote"></div></section>

<section><div class="section-head"><div class="section-copy"><p class="eyebrow">What the numbers say</p><h2>Variation is broad, not manufactured in every panel.</h2><p class="sub">Agreement remains possible when the evidence is clear. The test asks whether profiles separate overall—not whether every category must contain every score.</p></div></div><div class="evidence-grid"><article class="evidence-card pass"><h3>Profile effect</h3><strong>79.3%</strong><p>357 of 450 authoritative company scores differ from the score produced by the shared evidence baseline alone.</p><p><b>416/450</b> rows changed because the profile selected different evidence priorities.</p></article><article class="evidence-card"><h3>Whole-score distribution</h3><strong>1–9</strong><p>Nine distinct integers appear. No single number exceeds 27.1% of company results.</p><div class="bar-list" id="distribution"></div></article><article class="evidence-card"><h3>Panel separation</h3><strong>36/45</strong><p>80% of company/category panels contain at least four distinct scores across the ten judges.</p><p>The median panel contains <b>four</b> distinct scores; the widest contains <b>seven</b>.</p></article><article class="evidence-card"><h3>Pairwise separation</h3><strong>44.4%</strong><p>Even the most similar pair of judges disagrees on 20 of the same 45 panels. The average pair disagrees on 33.9 panels.</p><p>The most different pair disagrees on <b>97.8%</b> of panels.</p></article></div></section>

<section><div class="section-head"><div class="section-copy"><p class="eyebrow">Judge fingerprints</p><h2>The profiles do not collapse into one evaluator.</h2><p class="sub">Means are not “correctness.” They expose the persistent stance each documented profile takes across the same nine company PDFs.</p></div></div><div class="judge-grid" id="judgeGrid"></div></section>

<section><div class="section-head"><div class="section-copy"><p class="eyebrow">Stability without consensus</p><h2>Cache the facts; keep the opinions separate.</h2></div></div><div class="evidence-grid"><article class="evidence-card"><h3>Cold-start evidence audit</h3><strong>99.2%</strong><p>258 of 260 criterion anchors were identical or within one ordinal level across two fully independent evidence extractions. Exact agreement was 85.0%.</p></article><article class="evidence-card pass"><h3>Identical-source behavior</h3><strong>100%</strong><p>All 500 judge/category series repeated exactly after the canonical evidence was keyed by PDF hash, rubric hash, and evidence-policy version.</p></article></div><p class="caution"><b>Important:</b> the product scale remains 1–10, so zero is not a valid rating. A 10 remains possible, but only when the PDF supplies exceptional evidence on both priorities selected by that judge. This set reached 9; the system does not inject a 10 merely to make the histogram look wider.</p></section>

<section><div class="section-head"><div class="section-copy"><p class="eyebrow">Acceptance rules</p><h2>Every opinion gate passed.</h2></div></div><div class="rules" id="rules"></div></section>

<section class="conclusion"><p class="eyebrow">Conclusion</p><h2>The scoring method is ready for owner-approved integration.</h2><p>The live ten-PDF evidence supports the intended behavior: stable facts, profile-owned priorities, substantial numerical disagreement, and no consensus target. This does not claim that production integration is complete—the repository’s production-agent freeze remains in force, so no graph, checkpoint, migration, or web UI was changed.</p></section>
<details><summary>Method and scope</summary><p>Ten public PDFs (nine company decks plus one incomplete template control), 179 pages, two independent source reads, a fact-verification pass, and three independent evidence-anchor passes per category produced 360 successful provider calls. The canonical evidence policy resolved all 100 source/category records. The displayed matrix uses the first canonical record and the exact cache behavior specified for an identical source. Judge scores are deterministic functions of shared evidence, fixed profile priorities, documented rater severity, and priority attainment. No aggregate score and no human consensus target are used.</p></details>
</main><script>
const DATA={data};
const labels={{bestiebite:'BestieBite',frontfundr:'FrontFundr',cloudquill:'CloudQuill',agency:'Agency',petpaw:'PetPaw',nightpass:'Nightpass',consilium:'Consilium',paygate:'PayGate',coal:'Coal',abstartups_template_control:'ABStartups template control'}};
let activeCase='bestiebite',precision='whole';
const sourceByCase=Object.fromEntries(DATA.sources.map(source=>[source.case,source]));
const select=document.getElementById('caseSelect');
select.innerHTML=DATA.sources.map(source=>`<option value="${{source.case}}">${{labels[source.case]||source.case}}${{source.role==='company_pitch'?'':' · control'}}</option>`).join('');
function heat(score){{return `var(--heat-${{Math.max(1,Math.min(10,score))}})`}}
function renderMatrix(){{
  const rows=DATA.rows.filter(row=>row.case===activeCase);
  document.getElementById('matrixHead').innerHTML='<tr><th>Judge profile</th>'+DATA.categories.map(group=>`<th>${{group.name}}</th>`).join('')+'</tr>';
  document.getElementById('matrixBody').innerHTML=Object.entries(DATA.judges).map(([id,judge])=>{{
    const cells=DATA.categories.map(group=>{{
      const row=rows.find(item=>item.judge===id&&item.group===group.id);
      const whole=row.score;
      const value=precision==='decimal'?row.answer.audit_pre_round_score.toFixed(1):whole;
      return `<td style="background:${{heat(whole)}}">${{value}}</td>`;
    }}).join('');
    return `<tr><td><b>${{judge.name}}</b><small>${{judge.role}}</small></td>${{cells}}</tr>`;
  }}).join('');
  const source=sourceByCase[activeCase];
  document.getElementById('sourceNote').innerHTML=`<strong>${{source.pages}} pages</strong><span>${{source.role==='company_pitch'?'Company pitch':'Incomplete template control'}} · source SHA-256 ${{source.sha256.slice(0,12)}}…</span>`;
}}
select.addEventListener('change',event=>{{activeCase=event.target.value;renderMatrix()}});
['whole','decimal'].forEach(id=>document.getElementById(id).addEventListener('click',()=>{{precision=id;document.getElementById('whole').setAttribute('aria-pressed',id==='whole');document.getElementById('decimal').setAttribute('aria-pressed',id==='decimal');renderMatrix()}}));
const counts=DATA.summary.company_score_distribution.counts;const maxCount=Math.max(...Object.values(counts));
document.getElementById('distribution').innerHTML=Array.from({{length:10}},(_,index)=>index+1).map(score=>{{const count=counts[String(score)]||0;return `<div class="bar-row"><span>${{score}}</span><span class="bar-track"><span class="bar-fill" style="width:${{100*count/maxCount}}%"></span></span><span>${{count}}</span></div>`}}).join('');
const judgeStats=DATA.summary.judge_opinion_separation.judges;
document.getElementById('judgeGrid').innerHTML=Object.entries(judgeStats).map(([id,item])=>`<div class="judge-row"><div><b>${{item.name}}</b><small>${{item.role}}</small><span class="range">${{item.minimum}}–${{item.maximum}} · ${{item.distribution.distinct_scores}} values</span></div><div class="mean">${{item.mean.toFixed(1)}}<small>mean</small></div></div>`).join('');
const ruleCopy={{live_provider_run_complete:'Live provider run',all_independent_canonical_records_publishable:'Canonical evidence',cold_start_anchor_within_one_at_least_99_percent:'Cold-start anchor stability',all_cache_keys_match_source_template_and_policy:'Cache identity',cached_same_source_scores_are_exactly_repeatable:'Same-source repeatability',all_ten_judges_have_unique_score_fingerprints:'Unique judge fingerprints',every_judge_pair_disagrees_on_at_least_35_percent_of_panels:'Minimum pair disagreement',mean_judge_pair_disagreement_at_least_60_percent:'Average pair disagreement',at_least_75_percent_of_company_panels_use_four_or_more_scores:'Panel breadth',company_scores_cover_at_least_eight_integers:'Scale coverage',no_company_score_owns_more_than_35_percent_overall:'No overall score collapse',negative_control_nonvisual_has_no_diligence_or_high_conviction:'Negative control'}};
const ruleDetail={{live_provider_run_complete:'360/360 calls completed.',all_independent_canonical_records_publishable:'100/100 source/category records publishable.',cold_start_anchor_within_one_at_least_99_percent:'99.2% within one ordinal anchor.',all_cache_keys_match_source_template_and_policy:'All 50 cached records match the exact source, rubric, and policy.',cached_same_source_scores_are_exactly_repeatable:'500/500 series exact; maximum drift 0.',all_ten_judges_have_unique_score_fingerprints:'10 distinct 45-panel score vectors.',every_judge_pair_disagrees_on_at_least_35_percent_of_panels:'Minimum observed disagreement 44.4%.',mean_judge_pair_disagreement_at_least_60_percent:'Observed average disagreement 75.3%.',at_least_75_percent_of_company_panels_use_four_or_more_scores:'Observed 80.0%.',company_scores_cover_at_least_eight_integers:'Observed 9 integers: 1 through 9.',no_company_score_owns_more_than_35_percent_overall:'Largest share is 27.1%.',negative_control_nonvisual_has_no_diligence_or_high_conviction:'Control maximum is 5 outside visual quality.'}};
document.getElementById('rules').innerHTML=Object.entries(DATA.summary.gates).map(([key,value])=>`<div class="rule"><b>${{ruleCopy[key]||key}}</b><span class="pass-text">${{value?'PASS':'FAIL'}}</span><span>${{ruleDetail[key]||''}}</span></div>`).join('');
renderMatrix();
</script></body></html>'''
    OUTPUT.write_text(html)
    print(OUTPUT)


if __name__ == "__main__":
    main()
