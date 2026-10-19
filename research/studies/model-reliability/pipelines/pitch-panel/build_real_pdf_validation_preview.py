"""Build a self-contained, owner-readable real-source validation status page."""
from __future__ import annotations

import html
import json
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full


INGESTION = full.OUTPUT / (
    "public-pdf-ingestion-checks/20261018T065756279181Z"
)
RESCORE = full.OUTPUT / (
    "saved-real-evidence-v2-rescore/20261018T065731524871Z"
)
BLOCKED = full.OUTPUT / (
    "real-pdf-multifacet-validation/20261018T065519144078Z"
)
OUTPUT = core.ROOT / (
    "research/studies/model-reliability/reports/real-pdf-validation-preview.html"
)


def safe_json(value):
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/")


def main():
    ingestion = core.read_json(INGESTION / "summary.json")
    rescore = core.read_json(RESCORE / "summary.json")
    bundle = core.read_json(RESCORE / "bundle.json")
    blocked = core.read_json(BLOCKED / "summary.json")
    protocol = core.read_json(core.BASELINE / "protocol.json")
    template = core.read_json(
        core.ROOT / "data/interim/model-reliability/full-pitch-panel/"
        "20261013T093653813598Z-requirements/full-rubric.json"
    )
    payload = {
        "categories": [{"id": item["id"], "name": item["name"]}
                       for item in template["groups"]],
        "judges": {judge_id: {
            "name": judge["name"], "role": judge["role"], "color": judge["color"]
        } for judge_id, judge in protocol["judges"].items()},
        "rows": [row for row in bundle["rows"] if row["repeat"] == 0],
        "ingestion": ingestion,
        "rescore": rescore,
        "blocked": blocked,
    }
    document = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Scoring v2 · real-source validation status</title>
<style>
:root{{--bg:#0d110e;--panel:#151b16;--panel2:#1c241d;--line:#354036;--text:#f3f5f1;--muted:#aab5aa;--accent:#c5ff9f;--pass:#7ee18b;--warn:#f5c56a;--stop:#ff8b7b}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}}button{{font:inherit}}.page{{width:min(1240px,calc(100% - 32px));margin:auto;padding:30px 0 64px}}.eyebrow{{font-size:12px;font-weight:900;letter-spacing:.13em;text-transform:uppercase;color:var(--accent)}}h1{{font-size:clamp(34px,5vw,62px);line-height:1.02;letter-spacing:-.045em;margin:10px 0 14px;max-width:980px}}.lead{{font-size:19px;color:var(--muted);max-width:900px;margin:0}}.verdict{{display:grid;grid-template-columns:auto 1fr;gap:14px;margin:26px 0;padding:19px 20px;border:1px solid #755e31;background:#292314;border-radius:16px}}.verdict-mark{{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--warn);color:#2c210b;font-weight:900}}.verdict strong{{display:block;font-size:20px}}.verdict p{{margin:4px 0 0;color:#ddd4bc}}.metrics{{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:20px 0 38px}}.metric{{padding:17px;background:var(--panel);border:1px solid var(--line);border-radius:14px}}.metric b{{display:block;font-size:29px;letter-spacing:-.03em}}.metric span{{color:var(--muted);font-size:13px}}section{{margin-top:42px}}h2{{font-size:27px;letter-spacing:-.025em;margin:0 0 7px}}.sub{{color:var(--muted);margin:0 0 17px}}.status-grid{{display:grid;grid-template-columns:repeat(3,1fr);gap:13px}}.status-card{{padding:20px;border-radius:16px;border:1px solid var(--line);background:var(--panel)}}.status-card.pass{{border-color:#406c45}}.status-card.warn{{border-color:#755e31}}.status-card.stop{{border-color:#7b4841}}.pill{{display:inline-block;padding:5px 9px;border-radius:999px;font-size:11px;font-weight:900;letter-spacing:.08em;text-transform:uppercase}}.pass .pill{{background:#18351d;color:var(--pass)}}.warn .pill{{background:#342b16;color:var(--warn)}}.stop .pill{{background:#381d1a;color:var(--stop)}}.status-card h3{{margin:13px 0 7px;font-size:19px}}.status-card p{{margin:0;color:var(--muted)}}.table-wrap{{overflow:auto;border:1px solid var(--line);border-radius:16px;background:var(--panel)}}table{{width:100%;border-collapse:collapse;min-width:760px}}th,td{{padding:13px 14px;text-align:left;border-bottom:1px solid var(--line)}}thead th{{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em;background:#202920}}tbody tr:last-child th,tbody tr:last-child td{{border-bottom:0}}.yes{{color:var(--pass);font-weight:900}}.tabs{{display:flex;gap:9px;margin-bottom:12px}}.tab{{border:1px solid var(--line);background:transparent;color:var(--text);padding:9px 14px;border-radius:999px;font-weight:800;cursor:pointer}}.tab.active{{background:var(--accent);color:#10200f;border-color:var(--accent)}}.matrix{{min-width:920px}}.matrix th,.matrix td{{text-align:center;padding:9px}}.matrix .judge{{text-align:left;min-width:225px}}.judge-name{{display:block;font-weight:900}}.judge-role{{display:block;color:var(--muted);font-size:11px}}.score{{display:block;border:1px solid #405041;background:linear-gradient(90deg,rgba(197,255,159,.16) 0 var(--fill),#182018 var(--fill) 100%);border-radius:9px;padding:8px;font-size:18px;font-weight:900;font-variant-numeric:tabular-nums}}.finding{{margin-top:15px;padding:17px 19px;border-left:3px solid var(--warn);background:#211d13;color:#ded5bf}}.finding b{{color:var(--text)}}.next{{padding:20px;border:1px solid #47724b;background:#162b18;border-radius:16px}}.next h3{{margin:0 0 7px;color:var(--accent)}}.next p{{margin:0;color:#cad6c9}}code{{color:var(--accent);overflow-wrap:anywhere}}details{{margin-top:30px;border-top:1px solid var(--line);padding-top:17px}}summary{{font-weight:900;cursor:pointer}}details p{{color:var(--muted)}}.footer{{margin-top:32px;color:var(--muted);font-size:12px}}
@media(max-width:850px){{.metrics{{grid-template-columns:1fr 1fr}}.status-grid{{grid-template-columns:1fr}}}}@media(max-width:520px){{.page{{width:calc(100% - 20px);padding-top:20px}}.metrics{{grid-template-columns:1fr}}}}
</style></head><body><main class="page">
<div class="eyebrow">Scoring v2 · real-source checkpoint</div><h1>The PDF inputs are ready. The fresh evaluation is not.</h1>
<p class="lead">Three public pitch decks were prepared and checked end to end at the file level. The live semantic evaluation produced no model outputs because the configured API account has no credits remaining. Saved real-source evidence still lets us inspect the v2 score layer without pretending the fresh gate ran.</p>
<div class="verdict"><div class="verdict-mark">!</div><div><strong>Current decision: do not advance to production integration yet.</strong><p>The offline evidence says judge variation is present, but upstream evidence anchors are less repeatable than the target. The new three-PDF run must be resumed after API credits are restored.</p></div></div>
<div class="metrics"><div class="metric"><b>3 PDFs</b><span>public sources prepared</span></div><div class="metric"><b>56 pages</b><span>all rendered successfully</span></div><div class="metric"><b>300</b><span>historical real-source scores recalculated</span></div><div class="metric"><b>0</b><span>fresh model outputs completed</span></div></div>

<section><h2>What passed, what warned, what stopped</h2><p class="sub">These are separate claims with separate evidence.</p><div class="status-grid">
<article class="status-card pass"><span class="pill">Passed</span><h3>PDF ingestion</h3><p>All 56 pages opened and rendered. Every file hash matched its recorded source; none was locked; no obvious evaluator-instruction phrase was found.</p></article>
<article class="status-card warn"><span class="pill">Warning</span><h3>Saved-evidence v2 rescore</h3><p>Judge scores remained varied and the p90 repeat spread was 1 point. But only 78.85% of shared criterion anchors repeated exactly; the upstream evidence layer needs attention.</p></article>
<article class="status-card stop"><span class="pill">Blocked</span><h3>Fresh semantic run</h3><p>The provider diagnostic returned <b>429 insufficient_quota</b>. All 12 initial reader calls failed before producing output, so no fresh score is valid.</p></article>
</div></section>

<section><h2>Three-PDF ingestion result</h2><p class="sub">This establishes file integrity and complete rendering—not evaluation accuracy.</p><div class="table-wrap"><table><thead><tr><th>Deck</th><th>Pages</th><th>Rendered</th><th>Text pages</th><th>Hash</th><th>Injection scan</th></tr></thead><tbody id="sourceRows"></tbody></table></div></section>

<section><h2>Saved real-source score matrices</h2><p class="sub">Scoring v2 applied offline to three repeats of compatible historical evidence. CloudQuill is a PDF; Goodybag is a video. These are diagnostic results, not the fresh PDF gate.</p><div class="tabs" id="tabs"></div><div class="table-wrap"><table class="matrix"><thead id="matrixHead"></thead><tbody id="matrixBody"></tbody></table></div><div class="finding" id="caseFinding"></div></section>

<section><h2>Repeatability diagnosis</h2><p class="sub">The numerical scoring formula is deterministic. Remaining score movement comes from different evidence anchors being extracted on different runs.</p><div class="table-wrap"><table><thead><tr><th>Saved source</th><th>Exact criterion anchors</th><th>Median score spread</th><th>P90 score spread</th><th>Maximum score spread</th></tr></thead><tbody id="stabilityRows"></tbody></table></div><div class="finding"><b>Honest interpretation:</b> the p90 score-spread gate is met at 1 point, but the 78.85% exact-anchor repeat rate is below the existing 90% synthetic target. We should improve or human-adjudicate borderline evidence anchors rather than conceal that movement with score rounding.</div></section>

<section><div class="next"><h3>The run is ready to resume</h3><p>After API credits are restored, rerun the frozen three-PDF plan. It covers two independent source passes, ten judges, five categories, explanations, and grounding/profile audits. Until then, the real-source automated gate remains incomplete.</p></div></section>

<details><summary>Methods and limitations</summary><p>Fresh inputs: BestieBite (19 pages), FrontFundr (17), and CloudQuill (20). File checks were provider-free. The offline score matrices inherit a completed October 13 requirement-level evidence run for CloudQuill and Goodybag; no new model claims were made. There are no qualified-human reference scores. The same model family performed the planned automated audits, so human validation remains separate.</p><p>Failed provider attempts cost $0 and are retained as infrastructure failures, not judgments. No private submission, production graph, checkpoint, or migration was changed.</p></details>
<p class="footer">Research checkpoint · 18 October 2026 · whole-number judge-owned scores · no panel average or consensus score.</p>
</main><script>
const DATA={safe_json(payload)};let selected='cloudquill';
const names={{bestiebite:'BestieBite',frontfundr:'FrontFundr',cloudquill:'CloudQuill',goodybag:'Goodybag'}};
sourceRows.innerHTML=DATA.ingestion.sources.map(source=>`<tr><th>${{names[source.case]}}</th><td>${{source.pages}}</td><td class="yes">${{source.pages_rendered}} / ${{source.pages}}</td><td>${{source.pages_with_extractable_text}} / ${{source.pages}}</td><td class="yes">Matched</td><td class="yes">No obvious pattern</td></tr>`).join('');
function renderTabs(){{tabs.innerHTML=DATA.rescore.cases.map(id=>`<button class="tab ${{id===selected?'active':''}}" data-id="${{id}}">${{names[id]}}</button>`).join('');tabs.querySelectorAll('button').forEach(button=>button.onclick=()=>{{selected=button.dataset.id;renderMatrices();}})}}
function renderMatrix(){{const rows=DATA.rows.filter(row=>row.case===selected);matrixHead.innerHTML=`<tr><th class="judge">Judge</th>${{DATA.categories.map(category=>`<th>${{category.name}}</th>`).join('')}}</tr>`;matrixBody.innerHTML=Object.keys(DATA.judges).sort().map(judgeId=>{{const judge=DATA.judges[judgeId];return `<tr><th class="judge"><span class="judge-name" style="color:${{judge.color}}">${{judge.name}}</span><span class="judge-role">${{judge.role}}</span></th>${{DATA.categories.map(category=>{{const row=rows.find(item=>item.judge===judgeId&&item.group===category.id);return `<td><span class="score" style="--fill:${{row.score*10}}%">${{row.score}}</span></td>`}}).join('')}}</tr>`}}).join('');const metric=DATA.rescore.per_case[selected];caseFinding.innerHTML=`<b>${{names[selected]}}:</b> ${{metric.overall_score_distribution.distinct_scores}} distinct integers across three repeats, largest exact-score share ${{Math.round(metric.overall_score_distribution.dominant_fraction*100)}}%, p90 repeat spread ${{metric.p90_score_repeat_spread}}, maximum spread ${{metric.maximum_score_repeat_spread}}.`}}
function renderMatrices(){{renderTabs();renderMatrix()}}renderMatrices();
stabilityRows.innerHTML=DATA.rescore.cases.map(id=>{{const item=DATA.rescore.per_case[id];return `<tr><th>${{names[id]}}</th><td>${{(item.exact_criterion_level_repeat_fraction*100).toFixed(1)}}%</td><td>${{item.median_score_repeat_spread}}</td><td>${{item.p90_score_repeat_spread}}</td><td>${{item.maximum_score_repeat_spread}}</td></tr>`}}).join('');
</script></body></html>'''
    OUTPUT.write_text(document)
    print(OUTPUT)


if __name__ == "__main__":
    main()
