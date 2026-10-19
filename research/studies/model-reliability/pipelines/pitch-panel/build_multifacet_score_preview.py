"""Build a simple, self-contained review page for the multi-facet result."""
from __future__ import annotations

import html
import json
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full


CONFIRMATION = core.ROOT / (
    "data/interim/model-reliability/full-pitch-panel/multifacet-score-experiment/"
    "20261017T184642345469Z"
)
PORTFOLIO = core.ROOT / (
    "data/interim/model-reliability/full-pitch-panel/multifacet-calibration-portfolio/"
    "20261017T184733203664Z"
)
DECIMAL = core.ROOT / (
    "data/interim/model-reliability/full-pitch-panel/decimal-precision-experiment/"
    "20261018T062408376891Z"
)
OUTPUT = core.ROOT / (
    "research/studies/model-reliability/reports/final-product-acceptance-preview.html"
)


def safe_json(value):
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/")


def main():
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(full.TEMPLATE_PATH)
    bundle = core.read_json(CONFIRMATION / "bundle.json")
    summary = core.read_json(CONFIRMATION / "summary.json")
    portfolio = core.read_json(PORTFOLIO / "summary.json")
    decimal_bundle = core.read_json(DECIMAL / "bundle.json")
    decimal_summary = core.read_json(DECIMAL / "summary.json")
    decimal_scores = {
        (row["judge"], row["group"]): row["decimal_score"]
        for row in decimal_bundle["rows"]
        if row["repeat"] == 0
    }
    rows = [{
        "judge": row["judge"],
        "group": row["group"],
        "score": row["score"],
        "decimal_score": decimal_scores[(row["judge"], row["group"])],
        "rationale": row["explanation"]["rationale"],
        "lens_effect": row["answer"]["lens_effect"],
        "main_concern": row["answer"]["main_concern"],
        "score_components": row["answer"]["score_components"],
    } for row in bundle["rows"] if row["repeat"] == 0]
    categories = [{"id": group["id"], "name": group["name"]}
                  for group in template["groups"]]
    judges = {
        judge_id: {
            "id": judge_id,
            "name": judge["name"],
            "role": judge["role"],
            "color": judge["color"],
        }
        for judge_id, judge in protocol["judges"].items()
    }
    category_metrics = {item["group"]: item for item in summary["category_diversity"]}
    payload = {
        "categories": categories,
        "judges": judges,
        "rows": rows,
        "categoryMetrics": category_metrics,
        "overall": summary["overall_score_distribution"],
        "portfolio": portfolio,
        "decimal": decimal_summary,
    }
    title = "Judge score precision comparison"
    document = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title>
<style>
:root{{--bg:#0d110e;--panel:#151b16;--panel2:#1b241b;--line:#344035;--text:#f3f5f1;--muted:#aab5aa;--accent:#c5ff9f;--green:#7ee18b;--amber:#f5c56a;--red:#ff8b7b;--blue:#67aef0}}
*{{box-sizing:border-box}} body{{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}}
button{{font:inherit}} .page{{width:min(1280px,calc(100% - 32px));margin:0 auto;padding:30px 0 64px}}
.eyebrow{{color:var(--accent);font-size:12px;font-weight:800;letter-spacing:.13em;text-transform:uppercase}}
h1{{font-size:clamp(32px,5vw,64px);line-height:1.02;letter-spacing:-.045em;margin:10px 0 14px;max-width:900px}}
.lead{{font-size:19px;color:var(--muted);max-width:840px;margin:0 0 24px}}
.status{{display:flex;align-items:flex-start;gap:14px;padding:18px 20px;border:1px solid #47724b;background:#162b18;border-radius:16px;margin:24px 0}}
.status-mark{{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--accent);color:#10200f;font-weight:900;flex:0 0 auto}}
.status strong{{display:block;font-size:19px;margin-bottom:3px}} .status p{{margin:0;color:#c9d5c8}}
.metrics{{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 34px}}
.metric{{padding:17px;background:var(--panel);border:1px solid var(--line);border-radius:14px}} .metric b{{display:block;font-size:28px;letter-spacing:-.03em}} .metric span{{color:var(--muted);font-size:13px}}
.section{{margin-top:42px}} h2{{font-size:26px;letter-spacing:-.025em;margin:0 0 8px}} .sub{{color:var(--muted);margin:0 0 18px}}
.display-control{{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 16px;margin:0 0 16px;background:var(--panel);border:1px solid var(--line);border-radius:14px}} .display-control span{{color:var(--muted);font-size:14px}} .segmented{{display:flex;padding:3px;background:#0c120d;border:1px solid var(--line);border-radius:11px}} .precision{{border:0;border-radius:8px;padding:8px 13px;background:transparent;color:var(--muted);cursor:pointer;font-weight:800}} .precision.active{{background:var(--accent);color:#10200f}}
.matrix-wrap{{overflow:auto;border:1px solid var(--line);border-radius:18px;background:var(--panel)}} .matrix{{width:100%;min-width:900px;border-collapse:separate;border-spacing:0}} .matrix th,.matrix td{{padding:10px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);text-align:center}} .matrix th:last-child,.matrix td:last-child{{border-right:0}} .matrix tbody tr:last-child th,.matrix tbody tr:last-child td{{border-bottom:0}} .matrix thead th{{position:sticky;top:0;z-index:2;background:#202920;color:#dce6db;font-size:12px;line-height:1.25}} .matrix .judge-cell{{position:sticky;left:0;z-index:1;width:230px;text-align:left;background:#171e18}} .matrix thead .judge-cell{{z-index:3;background:#202920}} .matrix-judge{{display:flex;align-items:center;gap:10px}} .judge-dot{{width:9px;height:9px;border-radius:50%;flex:0 0 auto}} .matrix-judge b{{display:block}} .matrix-judge small{{display:block;color:var(--muted);font-size:11px;margin-top:1px;font-weight:500}} .matrix-score{{position:relative;isolation:isolate;width:100%;min-width:92px;overflow:hidden;border:1px solid #405041;border-radius:10px;padding:10px 8px;background:#182018;color:var(--text);font-size:18px;font-weight:900;cursor:pointer;font-variant-numeric:tabular-nums}} .matrix-score::before{{content:"";position:absolute;inset:0 auto 0 0;width:var(--fill);background:rgba(197,255,159,.15);z-index:-1}} .matrix-score:hover,.matrix-score:focus-visible{{border-color:var(--accent);outline:2px solid transparent}} .matrix-score.selected{{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}} .matrix-help{{display:flex;justify-content:space-between;gap:14px;margin:10px 2px 0;color:var(--muted);font-size:12px}} .matrix-help b{{color:var(--text)}}
.inspect-head{{margin:30px 0 12px;padding-top:24px;border-top:1px solid var(--line)}} .inspect-head h3{{font-size:21px;margin:0 0 4px}} .inspect-head p{{margin:0;color:var(--muted);font-size:14px}}
.tabs{{display:flex;gap:9px;overflow:auto;padding:2px 0 14px}} .tab{{white-space:nowrap;border:1px solid var(--line);color:var(--text);background:transparent;border-radius:999px;padding:10px 15px;cursor:pointer;font-weight:700}}
.tab[aria-selected="true"]{{background:var(--accent);color:#0d180c;border-color:var(--accent)}}
.review{{display:grid;grid-template-columns:minmax(440px,1fr) minmax(360px,.9fr);border:1px solid var(--line);border-radius:20px;overflow:hidden;background:var(--panel)}}
.judge-list{{padding:14px 18px}} .judge-row{{width:100%;display:grid;grid-template-columns:1fr 42px;gap:16px;align-items:center;text-align:left;color:var(--text);border:0;border-bottom:1px solid var(--line);background:transparent;padding:13px 8px;cursor:pointer}}
.judge-row:last-child{{border-bottom:0}} .judge-row.active{{background:#1d2b1e;border-radius:10px;border-bottom-color:transparent}}
.judge-name{{font-weight:800}} .judge-role{{display:block;color:var(--muted);font-size:13px;margin-top:2px}} .score{{display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:#263126;font-size:20px;font-weight:900}}
.detail{{padding:28px;border-left:1px solid var(--line);background:#121812}} .detail-head{{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}} .detail h3{{font-size:24px;margin:0}} .detail-role{{color:var(--muted);margin-top:2px}} .big-score{{font-size:64px;line-height:.9;font-weight:900;letter-spacing:-.06em;color:var(--accent)}} .big-score small{{font-size:14px;color:var(--muted);letter-spacing:0}}
.formula{{display:grid;grid-template-columns:1fr auto;gap:8px 18px;margin:26px 0;padding:16px;border:1px solid var(--line);border-radius:12px;background:var(--panel2)}} .formula span{{color:var(--muted)}} .formula b{{font-variant-numeric:tabular-nums}} .formula .total{{border-top:1px solid var(--line);padding-top:9px;color:var(--text);font-weight:800}}
.label{{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--accent);font-weight:900;margin:20px 0 6px}} .detail p{{margin:0;color:#dce3da}}
.proof{{display:grid;grid-template-columns:1fr auto 1fr;gap:16px;align-items:stretch}} .proof-card{{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px}} .proof-score{{font-size:46px;font-weight:900;color:var(--accent)}} .versus{{align-self:center;color:var(--muted);font-weight:800}} .proof-card p{{color:var(--muted);margin:10px 0 0}}
.comparison{{display:grid;grid-template-columns:1fr 1fr;gap:14px}} .comparison-card{{padding:22px;background:var(--panel);border:1px solid var(--line);border-radius:16px}} .comparison-card.recommended{{border-color:#56845a;background:#18251a}} .comparison-card h3{{margin:0 0 16px;font-size:21px}} .comparison-stat{{display:flex;justify-content:space-between;gap:18px;padding:10px 0;border-top:1px solid var(--line)}} .comparison-stat span{{color:var(--muted)}} .comparison-stat b{{font-variant-numeric:tabular-nums}} .decision{{margin-top:14px;padding:18px 20px;background:#162b18;border:1px solid #47724b;border-radius:14px}} .decision b{{color:var(--accent)}}
.frequency{{display:grid;grid-template-columns:repeat(10,1fr);gap:8px}} .freq{{min-width:0;padding:12px 5px;text-align:center;border-radius:12px;background:var(--panel);border:1px solid var(--line)}} .freq .n{{font-size:20px;font-weight:900}} .freq .k{{color:var(--muted);font-size:11px}}
.scale{{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}} .scale-card{{padding:16px;background:var(--panel);border:1px solid var(--line);border-radius:14px}} .scale-card b{{display:block;text-transform:capitalize;margin-bottom:8px}} .scale-card .range{{font-size:27px;font-weight:900;color:var(--accent)}} .scale-card p{{font-size:13px;color:var(--muted);margin:7px 0 0}}
.note{{margin-top:18px;padding:15px 17px;border-left:3px solid var(--amber);background:#211d13;color:#d9d0b9}}
details{{margin-top:28px;border-top:1px solid var(--line);padding-top:18px;color:var(--muted)}} summary{{cursor:pointer;color:var(--text);font-weight:800}} a{{color:var(--accent)}}
.footer{{margin-top:34px;color:var(--muted);font-size:13px}}
@media(max-width:900px){{.metrics{{grid-template-columns:1fr 1fr}}.review{{grid-template-columns:1fr}}.detail{{border-left:0;border-top:1px solid var(--line)}}.proof{{grid-template-columns:1fr}}.versus{{text-align:center}}.comparison{{grid-template-columns:1fr}}.frequency{{grid-template-columns:repeat(5,1fr)}}.scale{{grid-template-columns:1fr 1fr}}}}
@media(max-width:560px){{.page{{width:min(100% - 20px,1280px);padding-top:18px}}.metrics{{grid-template-columns:1fr}}.display-control{{align-items:stretch;flex-direction:column}}.segmented{{display:grid;grid-template-columns:1fr 1fr}}.matrix-help{{display:block}}.matrix-help span{{display:block;margin-top:4px}}.judge-list{{padding:8px}}.detail{{padding:20px}}.scale{{grid-template-columns:1fr}}}}
</style>
</head>
<body>
<main class="page">
  <div class="eyebrow">Final precision comparison · scoring architecture v2</div>
  <h1>Do decimals improve the result?</h1>
  <p class="lead">This page compares the exact same 50 judge decisions as whole numbers and with one decimal. Nothing else changes: not the evidence, profiles, severity, priorities, or score ceilings.</p>
  <div class="status"><div class="status-mark">✓</div><div><strong>Decimals make differences easier to see, but they do not create the differences.</strong><p>The judge ordering is unchanged. One decimal breaks many visible ties, while whole numbers remain the more honest primary judgment for this evidence scale.</p></div></div>
  <div class="metrics">
    <div class="metric"><b>7 → 28</b><span>distinct displayed values</span></div>
    <div class="metric"><b>39 → 7</b><span>same-category tied judge pairs</span></div>
    <div class="metric"><b>82%</b><span>fewer exact ties with one decimal</span></div>
    <div class="metric"><b>0</b><span>rank reversals or score drift</span></div>
  </div>

  <section class="section">
    <h2>All 50 results</h2>
    <p class="sub">Each row is one judge; each column is one evaluation category. Switch the display to compare the exact same decisions.</p>
    <div class="display-control"><span id="displayExplanation">Showing the final whole-number judgment.</span><div class="segmented" aria-label="Score precision"><button class="precision active" data-mode="whole">Whole numbers</button><button class="precision" data-mode="decimal">1 decimal</button></div></div>
    <div class="matrix-wrap">
      <table class="matrix" id="scoreMatrix">
        <caption style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">Judge scores by evaluation category</caption>
      </table>
    </div>
    <div class="matrix-help"><b>Read across a row to see how one judge evaluates every category.</b><span>Select any score to inspect its calculation and explanation below.</span></div>
    <div class="inspect-head" id="reviewSection"><h3>Inspect one result</h3><p>The selected cell is shown below with the judge’s evidence priorities and reasoning.</p></div>
    <div class="tabs" id="tabs"></div>
    <div class="review">
      <div class="judge-list" id="judgeList"></div>
      <div class="detail" id="detail"></div>
    </div>
  </section>

  <section class="section">
    <h2>Does personality actually affect the score?</h2>
    <p class="sub">Yes. This is the clearest same-evidence comparison in Investor Readiness.</p>
    <div class="proof">
      <div class="proof-card"><div class="eyebrow">Priya · technical diligence</div><div class="proof-score" id="priyaScore">5</div><b>Priorities: moat + team</b><p>The moat anchor is only 2/4, so her priority is partially met. Her stricter severity adjustment is −0.41.</p></div>
      <div class="versus">same evidence</div>
      <div class="proof-card"><div class="eyebrow">Omar · founder resilience</div><div class="proof-score" id="omarScore">9</div><b>Priorities: team + fundraising plan</b><p>Those anchors are 3/4 and 4/4, so his priorities are satisfied. His early-stage tolerance adds +0.38.</p></div>
    </div>
  </section>

  <section class="section">
    <h2>What changed when decimals were added?</h2>
    <p class="sub">Only the displayed precision. The comparison below uses all 225 judge pairs within the same category.</p>
    <div class="comparison">
      <div class="comparison-card recommended"><h3>Whole numbers · recommended primary view</h3><div class="comparison-stat"><span>Distinct values</span><b>7</b></div><div class="comparison-stat"><span>Tied judge pairs</span><b>39 of 225</b></div><div class="comparison-stat"><span>Largest exact repeat</span><b>28%</b></div><div class="comparison-stat"><span>Interpretation</span><b>Judgment band</b></div></div>
      <div class="comparison-card"><h3>One decimal · useful audit view</h3><div class="comparison-stat"><span>Distinct values</span><b>28</b></div><div class="comparison-stat"><span>Tied judge pairs</span><b>7 of 225</b></div><div class="comparison-stat"><span>Largest exact repeat</span><b>10%</b></div><div class="comparison-stat"><span>Interpretation</span><b>Calculation detail</b></div></div>
    </div>
    <div class="decision"><b>Recommendation: keep whole numbers in the main product and offer one decimal as an optional audit view.</b> Decimals reveal calculation differences already present, but they add no new evidence or personality signal. They also imply more certainty than the 0–4 evidence anchors support.</div>
  </section>

  <section class="section">
    <h2>Exact frequency on the mixed deck</h2>
    <p class="sub">Whole-number judgment bands for one score per judge and category: 50 scores total and no hidden average.</p>
    <div class="frequency" id="mixedFrequency"></div>
    <div class="note"><b>Why no 1, 2, or 10 here?</b> This deck is neither broken nor exceptional. Forcing extreme scores into this deck would create fake variety. The ordered controls below prove that the tails are available when evidence actually warrants them.</div>
  </section>

  <section class="section">
    <h2>Full-scale control test</h2>
    <p class="sub">Every one of the 50 judge/category combinations was tested at five ordered evidence levels. All 50 moved monotonically; all ten score values appeared.</p>
    <div class="scale" id="scale"></div>
    <div class="frequency" id="portfolioFrequency" style="margin-top:14px"></div>
  </section>

  <details>
    <summary>What changed, and what research supports it?</summary>
    <p>Direct numeric LLM ratings commonly compress into a narrow band. The replacement separates shared evidence quality, fixed judge-specific criterion importance, rater severity, and a deterministic priority threshold. This follows the direction of calibrated multidimensional rubrics and many-facet rater modeling rather than asking a persona prompt to improvise a number.</p>
    <p>The decimal comparison does not rerun or rescore the judges. It displays the stored pre-round calculation to one decimal, using the same limits. This can expose close calculations, but it cannot create additional evidence or personality signal.</p>
    <p>Relevant research: <a href="https://aclanthology.org/2026.findings-acl.657/">range bias in direct LLM scoring</a>, <a href="https://aclanthology.org/2024.acl-long.745/">LLM-Rubric calibration</a>, <a href="https://aclanthology.org/2024.lrec-main.237/">AutoCalibrate</a>, and <a href="https://arxiv.org/abs/2608.27463">many-facet rater severity modeling</a>.</p>
  </details>
  <p class="footer">Evidence: synthetic Stockwise control deck · 10 judges · 5 categories · 50 complete model explanations · 150 deterministic score recalculations · no production graph changed.</p>
</main>
<script>
const DATA={safe_json(payload)};
const label=id=>id.split('_').map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(' ');
let category=DATA.categories[0].id, judge='J101', displayMode='whole';
const scoreRows=()=>DATA.rows.filter(r=>r.group===category).sort((a,b)=>a.judge.localeCompare(b.judge));
const shownScore=row=>displayMode==='decimal'?Number(row.decimal_score).toFixed(1):String(row.score);
function renderPrecision(){{
  document.querySelectorAll('.precision').forEach(button=>button.classList.toggle('active',button.dataset.mode===displayMode));
  displayExplanation.textContent=displayMode==='decimal'?'Showing one decimal from the same pre-round calculation.':'Showing the final whole-number judgment.';
  const priya=DATA.rows.find(r=>r.judge==='J103'&&r.group==='investor_readiness');
  const omar=DATA.rows.find(r=>r.judge==='J109'&&r.group==='investor_readiness');
  priyaScore.textContent=shownScore(priya);omarScore.textContent=shownScore(omar);
}}
function renderTabs(){{
  tabs.innerHTML=DATA.categories.map(c=>`<button class="tab" aria-selected="${{c.id===category}}" data-id="${{c.id}}">${{c.name}}</button>`).join('');
  tabs.querySelectorAll('button').forEach(b=>b.onclick=()=>{{category=b.dataset.id;judge=scoreRows()[0].judge;render();}});
}}
function renderMatrix(){{
  const judgeIds=Object.keys(DATA.judges).sort();
  const head=`<thead><tr><th class="judge-cell" scope="col">Judge</th>${{DATA.categories.map(c=>`<th scope="col">${{c.name}}</th>`).join('')}}</tr></thead>`;
  const body=judgeIds.map(judgeId=>{{
    const j=DATA.judges[judgeId];
    const cells=DATA.categories.map(c=>{{
      const row=DATA.rows.find(r=>r.judge===judgeId&&r.group===c.id);
      const value=shownScore(row),selected=judgeId===judge&&c.id===category;
      const fill=Number(displayMode==='decimal'?row.decimal_score:row.score)*10;
      return `<td><button class="matrix-score ${{selected?'selected':''}}" style="--fill:${{fill}}%" data-judge="${{judgeId}}" data-group="${{c.id}}" aria-label="${{j.name}}, ${{c.name}}: ${{value}} out of 10">${{value}}</button></td>`;
    }}).join('');
    return `<tr><th class="judge-cell" scope="row"><span class="matrix-judge"><span class="judge-dot" style="background:${{j.color}}"></span><span><b>${{j.name}}</b><small>${{j.role}}</small></span></span></th>${{cells}}</tr>`;
  }}).join('');
  scoreMatrix.innerHTML=head+`<tbody>${{body}}</tbody>`;
  scoreMatrix.querySelectorAll('.matrix-score').forEach(button=>button.onclick=()=>{{
    category=button.dataset.group;judge=button.dataset.judge;render();reviewSection.scrollIntoView({{block:'start'}});
  }});
}}
function renderList(){{
  judgeList.innerHTML=scoreRows().map(r=>{{const j=DATA.judges[r.judge];return `<button class="judge-row ${{r.judge===judge?'active':''}}" data-id="${{r.judge}}"><span><span class="judge-name" style="color:${{j.color}}">${{j.name}}</span><span class="judge-role">${{j.role}}</span></span><span class="score">${{shownScore(r)}}</span></button>`}}).join('');
  judgeList.querySelectorAll('button').forEach(b=>b.onclick=()=>{{judge=b.dataset.id;renderMatrix();renderList();renderDetail();}});
}}
function signed(n){{return `${{n>=0?'+':''}}${{Number(n).toFixed(2)}}`}}
function renderDetail(){{
  const r=scoreRows().find(x=>x.judge===judge),j=DATA.judges[judge],c=r.score_components;
  detail.innerHTML=`<div class="detail-head"><div><h3 style="color:${{j.color}}">${{j.name}}</h3><div class="detail-role">${{j.role}}</div></div><div class="big-score">${{shownScore(r)}}<small>/10</small></div></div>
  <div class="formula"><span>Evidence through fixed priorities</span><b>${{c.profile_weighted_evidence_position.toFixed(2)}}</b><span>Personality severity</span><b>${{signed(c.rater_severity)}}</b><span>Priority ${{c.priority_attainment}}</span><b>${{signed(c.priority_attainment_adjustment)}}</b><span class="total">${{displayMode==='decimal'?'One-decimal display':'Whole-number judgment'}}</span><b class="total">${{shownScore(r)}}</b></div>
  <div class="label">What this judge cares about</div><p><b>${{label(c.decisive_criterion_id)}}</b> first, then <b>${{label(c.secondary_criterion_id)}}</b>.</p>
  <div class="label">Why this score</div><p>${{r.rationale}}</p>
  <div class="label">How personality changed the reading</div><p>${{r.lens_effect}}</p>
  <div class="label">Main concern</div><p>${{r.main_concern}}</p>`;
}}
function frequency(el,counts){{el.innerHTML=Array.from({{length:10}},(_,i)=>{{const n=i+1;return `<div class="freq"><div class="n">${{n}}</div><div class="k">${{counts[String(n)]||0}} times</div></div>`}}).join('')}}
function renderScale(){{
  const text={{broken:'all anchors 0/4',weak:'all anchors 1/4',mixed:'all anchors 2/4',strong:'all anchors 3/4',exceptional:'all anchors 4/4'}};
  scale.innerHTML=DATA.portfolio.case_order.map(id=>{{const d=DATA.portfolio.case_distributions[id],keys=Object.keys(d.counts).map(Number);return `<div class="scale-card"><b>${{id}}</b><div class="range">${{Math.min(...keys)}}–${{Math.max(...keys)}}</div><p>${{text[id]}}</p></div>`}}).join('');
}}
function render(){{renderTabs();renderMatrix();renderList();renderDetail();renderPrecision()}}
document.querySelectorAll('.precision').forEach(button=>button.onclick=()=>{{displayMode=button.dataset.mode;renderMatrix();renderList();renderDetail();renderPrecision();}});
frequency(mixedFrequency,DATA.overall.counts);frequency(portfolioFrequency,DATA.portfolio.overall_score_distribution.counts);renderScale();render();
</script>
</body>
</html>'''
    OUTPUT.write_text(document)
    print(OUTPUT)


if __name__ == "__main__":
    main()
