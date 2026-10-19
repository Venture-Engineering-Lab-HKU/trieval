"""Build a self-contained HTML view of a completed synthetic personality gate."""
from __future__ import annotations

import argparse
import html
import json
from pathlib import Path

import compare_algorithms as core
import judge_owned_report as judge_report


OUTPUT = core.ROOT / "research/studies/model-reliability/reports/judge-personality-variation-preview.html"
SCENARIOS = {
    "calibration-forecast": {
        "short": "Forecast only",
        "title": "No customers; a 1,000-customer goal",
        "source": "The pitch states that there are no customers, pilots, paid users, or signed commitments. Reaching 1,000 paying customers next year is explicitly a goal.",
        "reading": "All ten judges selected evidence level 0. Any score difference therefore comes from how their profiles value the same absence of traction.",
    },
    "calibration-loi": {
        "short": "Nonbinding LOIs",
        "title": "Three shops intend to try it",
        "source": "Three named neighborhood shops signed nonbinding letters of intent. No shop has used or paid for the product.",
        "reading": "All ten judges selected evidence level 1. The panel differs over how much early intent matters before activation or payment.",
    },
    "calibration-paid": {
        "short": "Paid retention",
        "title": "40 paying shops; 75% retained at month three",
        "source": "Forty shops pay $30 monthly. Thirty of the original 40 remain active and paying after three months, based on billing and activity records; no independent audit is supplied.",
        "reading": "All ten judges selected evidence level 3. Stronger achieved evidence narrows the panel, which is expected rather than a failure of personality.",
    },
}


def build_data(folder: Path):
    plan = core.read_json(folder / "plan.json")
    bundle = core.read_json(folder / "bundle.json")
    summary = core.read_json(folder / "summary.json")
    protocol = core.read_json(core.BASELINE / "protocol.json")
    scoring = judge_report.load_scoring_config()
    if not bundle.get("complete") or summary.get("provider_failures") != 0:
        raise ValueError("The selected run is not a complete provider-successful gate")
    if not summary.get("profile_behavior_gate_passed"):
        raise ValueError("The selected run did not pass the profile behavior gate")
    judge_ids = list(protocol["judges"])
    if set(judge_ids) != {row["judge"] for row in bundle["rows"] if row["repeat"] == 0}:
        raise ValueError("The selected run does not contain all ten judges")

    judges = []
    for judge_id in judge_ids:
        profile = judge_report.judge_context(judge_id, protocol["judges"][judge_id], scoring)
        profile["color"] = protocol["judges"][judge_id]["color"]
        judges.append(profile)

    scenarios = []
    for case, copy in SCENARIOS.items():
        rows = [row for row in bundle["rows"] if row["case"] == case and row["repeat"] == 0]
        rows_by_judge = {row["judge"]: row for row in rows}
        if set(rows_by_judge) != set(judge_ids):
            raise ValueError(f"Missing judges for {case}")
        results = []
        levels = set()
        for judge_id in judge_ids:
            row = rows_by_judge[judge_id]
            answer = row["answer"]
            level = answer["criteria"][0]["level"]
            levels.add(level)
            results.append({
                "judge_id": judge_id,
                "score": row["score"],
                "evidence_level": level,
                "score_rationale": answer["score_rationale"],
                "lens_effect": answer["lens_effect"],
                "main_concern": answer["main_concern"],
                "next_test": answer["next_test"],
                "evidence_ids": answer["score_evidence_ids"],
            })
        if len(levels) != 1:
            raise ValueError(f"Evidence levels diverged in {case}")
        diagnostic = next(item for item in summary["panel_variation"] if item["case"] == case)
        repeats = {
            judge_id: [row["score"] for row in sorted(bundle["rows"], key=lambda item: item["repeat"])
                       if row["case"] == case and row["judge"] == judge_id]
            for judge_id in ["J101", "J102"]
        } if case != "calibration-paid" else {}
        scenarios.append({"id": case, **copy, "evidence_level": levels.pop(),
                          "range": diagnostic["range"], "distinct_scores": diagnostic["distinct_scores"],
                          "results": results, "repeats": repeats})

    return {
        "meta": {
            "date": "17 October 2026",
            "model": plan["model"],
            "run": str(folder.relative_to(core.ROOT)),
            "calls": summary["calls"],
            "estimated_usd": summary["estimated_usd"],
            "provider_failures": summary["provider_failures"],
            "checks_passed": summary["passed"],
            "checks_total": summary["checks"],
            "human_labels": summary["human_labels"],
        },
        "direction_checks": summary["profile_direction_checks"],
        "judges": judges,
        "scenarios": scenarios,
    }


def render(data):
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Live synthetic evaluation of personality-driven score variation across ten TriEval judges.">
  <title>TriEval · Judge personality score variation</title>
  <style>
    :root {{ color-scheme: light; --paper:#f7f9f4; --surface:#fff; --ink:#0e0f0c; --muted:#596156; --line:#d9dfd2; --deep:#163300; --lime:#9fe870; --soft:#e2f6d5; --blue:#2365a2; --amber:#ad6b12; --good:#1d6b46; --shadow:0 18px 55px rgba(22,51,0,.10); }}
    @media (prefers-color-scheme:dark) {{ :root {{ color-scheme:dark; --paper:#10130f; --surface:#181d17; --ink:#f4f7f1; --muted:#aab5a6; --line:#333c31; --deep:#cfffad; --lime:#9fe870; --soft:#243421; --blue:#78b7ee; --amber:#f0b663; --good:#8ee0b4; --shadow:0 18px 55px rgba(0,0,0,.28); }} }}
    :root[data-theme="light"] {{ color-scheme:light; --paper:#f7f9f4; --surface:#fff; --ink:#0e0f0c; --muted:#596156; --line:#d9dfd2; --deep:#163300; --lime:#9fe870; --soft:#e2f6d5; --blue:#2365a2; --amber:#ad6b12; --good:#1d6b46; --shadow:0 18px 55px rgba(22,51,0,.10); }}
    :root[data-theme="dark"] {{ color-scheme:dark; --paper:#10130f; --surface:#181d17; --ink:#f4f7f1; --muted:#aab5a6; --line:#333c31; --deep:#cfffad; --lime:#9fe870; --soft:#243421; --blue:#78b7ee; --amber:#f0b663; --good:#8ee0b4; --shadow:0 18px 55px rgba(0,0,0,.28); }}
    * {{ box-sizing:border-box; }}
    html {{ scroll-behavior:smooth; }}
    body {{ margin:0; background:var(--paper); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; line-height:1.5; }}
    button {{ font:inherit; }}
    button:focus-visible, [tabindex]:focus-visible {{ outline:3px solid var(--lime); outline-offset:3px; }}
    .topbar {{ position:sticky; top:0; z-index:20; display:flex; align-items:center; justify-content:space-between; gap:18px; padding:14px clamp(18px,4vw,60px); background:color-mix(in srgb,var(--paper) 90%,transparent); border-bottom:1px solid var(--line); backdrop-filter:blur(16px); }}
    .brand {{ display:flex; align-items:center; gap:10px; font-weight:900; letter-spacing:-.035em; }}
    .brand::before {{ content:""; width:15px; height:15px; border-radius:50%; background:var(--lime); box-shadow:inset 0 0 0 5px var(--deep); }}
    .theme {{ border:1px solid var(--line); border-radius:999px; padding:8px 13px; background:var(--surface); color:var(--ink); cursor:pointer; }}
    main {{ width:min(1420px,calc(100% - 36px)); margin:0 auto; padding:clamp(42px,7vw,94px) 0 72px; }}
    .eyebrow {{ margin:0; color:var(--deep); font:800 .74rem/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.12em; text-transform:uppercase; }}
    h1,h2,h3,p {{ margin-top:0; }}
    h1,h2,h3 {{ text-wrap:balance; }}
    h1 {{ max-width:930px; margin:14px 0 22px; font-family:"Arial Black",Arial,sans-serif; font-size:clamp(2.65rem,7vw,6.6rem); line-height:.93; letter-spacing:-.075em; }}
    .lede {{ max-width:720px; color:var(--muted); font-size:clamp(1.05rem,2vw,1.34rem); }}
    .verdict {{ display:grid; grid-template-columns:minmax(0,1.45fr) repeat(3,minmax(120px,.48fr)); gap:1px; margin-top:42px; overflow:hidden; border:1px solid var(--deep); border-radius:26px; background:var(--deep); box-shadow:var(--shadow); }}
    .verdict > div {{ min-height:132px; padding:25px; background:var(--surface); }}
    .verdict .pass {{ background:var(--deep); color:var(--paper); }}
    .pass strong {{ display:block; margin-bottom:7px; color:var(--lime); font:900 clamp(1.7rem,4vw,3rem)/1 "Arial Black",Arial,sans-serif; letter-spacing:-.05em; }}
    .pass p {{ max-width:570px; margin:0; }}
    .metric strong {{ display:block; font:900 2.4rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:-.08em; }}
    .metric span {{ display:block; margin-top:10px; color:var(--muted); font-size:.83rem; }}
    .section-head {{ display:flex; justify-content:space-between; align-items:end; gap:24px; margin:76px 0 20px; }}
    h2 {{ margin-bottom:5px; font-size:clamp(1.75rem,3vw,3rem); line-height:1; letter-spacing:-.045em; }}
    .section-head p {{ max-width:620px; margin:0; color:var(--muted); }}
    .scenario-tabs {{ display:flex; gap:8px; flex-wrap:wrap; }}
    .scenario-tab {{ border:1px solid var(--line); border-radius:999px; padding:10px 15px; background:var(--surface); color:var(--ink); cursor:pointer; font-weight:750; }}
    .scenario-tab[aria-pressed="true"] {{ border-color:var(--deep); background:var(--deep); color:var(--paper); }}
    .lab {{ overflow:hidden; border:1px solid var(--line); border-radius:28px; background:var(--surface); box-shadow:var(--shadow); }}
    .scenario-summary {{ display:grid; grid-template-columns:minmax(0,1fr) auto; gap:28px; padding:28px 30px; border-bottom:1px solid var(--line); background:linear-gradient(115deg,var(--soft),var(--surface) 72%); }}
    .scenario-summary h3 {{ margin:7px 0 8px; font-size:clamp(1.45rem,3vw,2.4rem); letter-spacing:-.04em; }}
    .scenario-summary p {{ max-width:720px; margin-bottom:0; color:var(--muted); }}
    .scenario-stats {{ display:flex; align-items:center; gap:24px; }}
    .scenario-stat {{ min-width:92px; text-align:right; }}
    .scenario-stat strong {{ display:block; font:900 2rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .scenario-stat span {{ color:var(--muted); font-size:.74rem; text-transform:uppercase; letter-spacing:.08em; }}
    .lab-grid {{ display:grid; grid-template-columns:minmax(520px,1.28fr) minmax(330px,.72fr); }}
    .lanes {{ padding:26px 30px 32px; border-right:1px solid var(--line); }}
    .scale {{ display:grid; grid-template-columns:170px 1fr 50px; align-items:end; margin-bottom:10px; color:var(--muted); font:700 .69rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .ticks {{ display:flex; justify-content:space-between; }}
    .lane {{ display:grid; grid-template-columns:170px 1fr 50px; align-items:center; gap:12px; width:100%; padding:9px 0; border:0; border-bottom:1px solid var(--line); background:transparent; color:var(--ink); text-align:left; cursor:pointer; }}
    .lane:last-child {{ border-bottom:0; }}
    .lane:hover .track, .lane[aria-pressed="true"] .track {{ background:var(--soft); }}
    .lane[aria-pressed="true"] .judge-label strong {{ color:var(--deep); }}
    .judge-label {{ min-width:0; }}
    .judge-label strong,.judge-label span {{ display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }}
    .judge-label span {{ color:var(--muted); font-size:.74rem; }}
    .track {{ position:relative; height:24px; border-radius:999px; background:color-mix(in srgb,var(--line) 55%,transparent); transition:background .15s ease; }}
    .track::before {{ content:""; position:absolute; inset:0 10px; background:repeating-linear-gradient(90deg,var(--line) 0 1px,transparent 1px 11.11%); }}
    .dot {{ position:absolute; top:50%; left:calc(10px + (var(--position) * (100% - 20px))); width:17px; height:17px; border:3px solid var(--surface); border-radius:50%; background:var(--judge-color); box-shadow:0 0 0 1px color-mix(in srgb,var(--judge-color) 80%,var(--ink)); transform:translate(-50%,-50%); }}
    .score {{ text-align:right; font:900 1.08rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .inspector {{ padding:30px; }}
    .identity {{ display:flex; align-items:center; gap:14px; }}
    .avatar {{ display:grid; width:48px; height:48px; place-items:center; border-radius:50%; background:var(--judge-color); color:#fff; font:900 .82rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .identity h3 {{ margin:0 0 2px; font-size:1.35rem; }}
    .identity p {{ margin:0; color:var(--muted); font-size:.84rem; }}
    .big-score {{ margin:26px 0 22px; font:900 clamp(3.4rem,7vw,5.7rem)/.85 "Arial Black",Arial,sans-serif; letter-spacing:-.08em; }}
    .big-score small {{ color:var(--muted); font:700 .8rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:0; }}
    .tag-row {{ display:flex; flex-wrap:wrap; gap:6px; margin-bottom:24px; }}
    .tag {{ border-radius:999px; padding:5px 9px; background:var(--soft); color:var(--deep); font-size:.72rem; font-weight:750; }}
    .detail {{ padding:16px 0; border-top:1px solid var(--line); }}
    .detail strong {{ display:block; margin-bottom:5px; color:var(--deep); font-size:.72rem; letter-spacing:.09em; text-transform:uppercase; }}
    .detail p {{ margin:0; font-size:.91rem; }}
    .repeat-grid {{ display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-top:18px; }}
    .repeat-card {{ border:1px solid var(--line); border-radius:18px; padding:18px; background:var(--paper); }}
    .repeat-card h3 {{ margin-bottom:5px; }}
    .repeat-card p {{ color:var(--muted); font-size:.82rem; }}
    .chips {{ display:flex; gap:7px; }}
    .chip {{ display:grid; min-width:45px; height:38px; place-items:center; border-radius:10px; background:var(--surface); border:1px solid var(--line); font:850 .9rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .method {{ display:grid; grid-template-columns:1fr 1fr; gap:18px; margin-top:76px; }}
    .method article {{ padding:26px; border:1px solid var(--line); border-radius:24px; background:var(--surface); }}
    .method h3 {{ margin-bottom:8px; font-size:1.25rem; }}
    .method p,.method li {{ color:var(--muted); }}
    .method ul {{ margin:0; padding-left:20px; }}
    .provenance {{ margin-top:28px; padding-top:20px; border-top:1px solid var(--line); color:var(--muted); font:650 .72rem/1.65 ui-monospace,SFMono-Regular,Menlo,monospace; word-break:break-word; }}
    @media (max-width:980px) {{ .verdict {{ grid-template-columns:1fr 1fr 1fr; }} .verdict .pass {{ grid-column:1/-1; }} .lab-grid {{ grid-template-columns:1fr; }} .lanes {{ border-right:0; border-bottom:1px solid var(--line); }} }}
    @media (max-width:680px) {{ main {{ width:min(100% - 24px,1420px); padding-top:34px; }} .verdict {{ grid-template-columns:1fr; }} .verdict .pass {{ grid-column:auto; }} .scenario-summary {{ grid-template-columns:1fr; padding:22px; }} .scenario-stats {{ justify-content:flex-start; }} .scenario-stat {{ text-align:left; }} .lanes,.inspector {{ padding:22px; }} .scale,.lane {{ grid-template-columns:96px 1fr 38px; gap:8px; }} .judge-label span {{ display:none; }} .repeat-grid,.method {{ grid-template-columns:1fr; }} }}
    @media print {{ .topbar,.scenario-tabs {{ display:none; }} main {{ width:100%; padding:20px; }} .lab,.verdict {{ box-shadow:none; }} .lab-grid {{ grid-template-columns:1fr; }} .lanes {{ border-right:0; }} }}
    @media (prefers-reduced-motion:reduce) {{ html {{ scroll-behavior:auto; }} * {{ transition:none!important; }} }}
  </style>
</head>
<body>
  <header class="topbar"><div class="brand">TriEval · evidence lab</div><button class="theme" id="themeButton" type="button">Toggle theme</button></header>
  <main>
    <p class="eyebrow">Live synthetic behavioral evaluation · {html.escape(data['meta']['date'])}</p>
    <h1>The judges are no longer voting in unison.</h1>
    <p class="lede">All ten judges read the same evidence and selected the same evidence level in each scenario. Their direct category scores still diverged—and converged again when the proof became strong.</p>
    <section class="verdict" aria-label="Evaluation verdict">
      <div class="pass"><strong>PASS</strong><p>Personality affected score direction on both ambiguous controls. The between-profile gap exceeded repeat noise, with no fixed numerical offsets.</p></div>
      <div class="metric"><strong>2.0</strong><span>forecast range</span></div>
      <div class="metric"><strong>2.5</strong><span>LOI range</span></div>
      <div class="metric"><strong>1.0</strong><span>paid-proof range</span></div>
    </section>

    <header class="section-head">
      <div><h2>Same evidence. Ten investment opinions.</h2><p>Switch scenarios, then select any judge to inspect exactly why their profile moved the score.</p></div>
      <nav class="scenario-tabs" id="scenarioTabs" aria-label="Evidence scenario"></nav>
    </header>

    <section class="lab" aria-live="polite">
      <header class="scenario-summary">
        <div><p class="eyebrow" id="scenarioKicker"></p><h3 id="scenarioTitle"></h3><p id="scenarioSource"></p></div>
        <div class="scenario-stats"><div class="scenario-stat"><strong id="levelValue"></strong><span>shared level</span></div><div class="scenario-stat"><strong id="distinctValue"></strong><span>distinct scores</span></div><div class="scenario-stat"><strong id="rangeValue"></strong><span>point range</span></div></div>
      </header>
      <div class="lab-grid">
        <div class="lanes"><div class="scale"><span>Judge</span><div class="ticks"><span>1</span><span>3</span><span>5</span><span>7</span><span>9</span><span>10</span></div><span></span></div><div id="scoreLanes"></div><div class="repeat-grid" id="repeatGrid"></div></div>
        <aside class="inspector" id="inspector"></aside>
      </div>
    </section>

    <section class="method">
      <article><p class="eyebrow">What this proves</p><h3>Profiles change decisions under ambiguity.</h3><ul><li>Forecast-only: 4 distinct scores despite unanimous evidence level 0.</li><li>Nonbinding LOIs: 5 distinct scores despite unanimous evidence level 1.</li><li>Maya–Daniel median gap: 2.0 points in both ambiguous controls.</li><li>Same-profile repeat spread stayed at or below 1.0 point.</li></ul></article>
      <article><p class="eyebrow">What this does not prove</p><h3>This is a behavior gate, not production accuracy.</h3><ul><li>The sources are assistant-authored synthetic controls.</li><li>No human reference labels were used.</li><li>The paid case converging to a 1.0-point range is desirable: strong evidence leaves less room for personality.</li><li>A real pitch run still requires source-specific privacy approval.</li></ul></article>
    </section>
    <p class="provenance">Run: {html.escape(data['meta']['run'])}<br>Model: {html.escape(data['meta']['model'])} · {data['meta']['calls']} calls · {data['meta']['provider_failures']} provider failures · estimated cost ${data['meta']['estimated_usd']:.8f}<br>All {data['meta']['checks_passed']} / {data['meta']['checks_total']} evidence-anchor checks passed. This report contains no panel average, consensus score, ranking, or overall score.</p>
  </main>
  <script>
    const DATA={payload};
    const state={{scenarioId:DATA.scenarios[0].id,judgeId:"J101"}};
    const $=id=>document.getElementById(id);
    const esc=value=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
    const initials=name=>name.split(" ").map(part=>part[0]).join("").slice(0,2).toUpperCase();
    const scenario=()=>DATA.scenarios.find(item=>item.id===state.scenarioId);
    const judge=id=>DATA.judges.find(item=>item.id===id);
    const result=(scene,id)=>scene.results.find(item=>item.judge_id===id);
    function renderTabs() {{
      $("scenarioTabs").innerHTML=DATA.scenarios.map(item=>`<button class="scenario-tab" type="button" data-scenario="${{item.id}}" aria-pressed="${{item.id===state.scenarioId}}">${{esc(item.short)}}</button>`).join("");
    }}
    function renderLanes(scene) {{
      $("scoreLanes").innerHTML=DATA.judges.map(item=>{{ const row=result(scene,item.id); const position=(row.score-1)/9; return `<button class="lane" type="button" data-judge="${{item.id}}" aria-pressed="${{item.id===state.judgeId}}"><span class="judge-label"><strong>${{esc(item.name)}}</strong><span>${{esc(item.role)}}</span></span><span class="track"><span class="dot" style="--position:${{position}};--judge-color:${{item.color}}"></span></span><span class="score">${{row.score.toFixed(1)}}</span></button>`; }}).join("");
    }}
    function renderRepeats(scene) {{
      const entries=Object.entries(scene.repeats||{{}}); $("repeatGrid").innerHTML=entries.length?entries.map(([id,values])=>{{ const item=judge(id); return `<article class="repeat-card"><h3>${{esc(item.name)}} · repeat check</h3><p>${{id==="J101"?"Risk-tolerant early-stage lens":"Conservative financial lens"}}</p><div class="chips">${{values.map(value=>`<span class="chip">${{value.toFixed(1)}}</span>`).join("")}}</div></article>`; }}).join(""):"";
    }}
    function renderInspector(scene) {{
      const item=judge(state.judgeId), row=result(scene,state.judgeId);
      $("inspector").style.setProperty("--judge-color",item.color);
      $("inspector").innerHTML=`<div class="identity"><span class="avatar">${{initials(item.name)}}</span><div><h3>${{esc(item.name)}}</h3><p>${{esc(item.role)}} · strictness ${{item.strictness}}/5 · risk ${{item.risk_tolerance}}/5</p></div></div><div class="big-score">${{row.score.toFixed(1)}} <small>/ 10 · evidence L${{row.evidence_level}}/4</small></div><div class="tag-row">${{item.rewards.map(value=>`<span class="tag">Rewards: ${{esc(value)}}</span>`).join("")}}</div><div class="detail"><strong>Why this score</strong><p>${{esc(row.score_rationale)}}</p></div><div class="detail"><strong>How the lens affected it</strong><p>${{esc(row.lens_effect)}}</p></div><div class="detail"><strong>Main concern</strong><p>${{esc(row.main_concern)}}</p></div><div class="detail"><strong>Decision-changing next test</strong><p>${{esc(row.next_test)}}</p></div>`;
    }}
    function render() {{ const scene=scenario(); renderTabs(); $("scenarioKicker").textContent=scene.short+" · source page 1"; $("scenarioTitle").textContent=scene.title; $("scenarioSource").textContent=scene.source+" "+scene.reading; $("levelValue").textContent="L"+scene.evidence_level+" / 4"; $("distinctValue").textContent=scene.distinct_scores; $("rangeValue").textContent=scene.range.toFixed(1); renderLanes(scene); renderRepeats(scene); renderInspector(scene); }}
    $("scenarioTabs").addEventListener("click",event=>{{ const button=event.target.closest("button[data-scenario]"); if(!button)return; state.scenarioId=button.dataset.scenario; render(); }});
    $("scoreLanes").addEventListener("click",event=>{{ const button=event.target.closest("button[data-judge]"); if(!button)return; state.judgeId=button.dataset.judge; render(); }});
    $("themeButton").addEventListener("click",()=>{{ const root=document.documentElement; const current=root.dataset.theme||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"); root.dataset.theme=current==="dark"?"light":"dark"; }});
    render();
  </script>
</body>
</html>'''


def render_simple(data):
    """Render the acceptance result as a quiet, one-question decision page."""
    esc = lambda value: html.escape(str(value))
    judges = {item["id"]: item for item in data["judges"]}
    scenarios = {item["id"]: item for item in data["scenarios"]}
    checks = {item["case"]: item for item in data["direction_checks"]}

    def result(scene, judge_id):
        return next(item for item in scene["results"] if item["judge_id"] == judge_id)

    proof_cards = []
    for case in ["calibration-forecast", "calibration-loi"]:
        scene = scenarios[case]
        check = checks[case]
        maya = judges["J101"]
        daniel = judges["J102"]
        maya_scores = scene["repeats"]["J101"]
        daniel_scores = scene["repeats"]["J102"]
        proof_cards.append(f'''
          <article class="proof-card">
            <header class="proof-head">
              <div><span class="case-label">{esc(scene["short"])}</span><h3>{esc(scene["title"])}</h3></div>
              <span class="level">Same evidence level: L{scene["evidence_level"]}</span>
            </header>
            <div class="profile-compare">
              <div class="profile-person">
                <div class="person-head"><span class="judge-dot" style="--judge:{esc(maya['color'])}"></span><div><strong>{esc(maya['name'])}</strong><small>Risk-tolerant early-stage judge</small></div></div>
                <div class="repeat-scores">{''.join(f'<span>{score:.1f}</span>' for score in maya_scores)}</div>
                <p>Median <strong>{check["higher_median"]:.1f}</strong></p>
              </div>
              <div class="gap"><strong>{check["between_profile_gap"]:.1f}</strong><span>points apart</span></div>
              <div class="profile-person">
                <div class="person-head"><span class="judge-dot" style="--judge:{esc(daniel['color'])}"></span><div><strong>{esc(daniel['name'])}</strong><small>Conservative financial judge</small></div></div>
                <div class="repeat-scores">{''.join(f'<span>{score:.1f}</span>' for score in daniel_scores)}</div>
                <p>Median <strong>{check["lower_median"]:.1f}</strong></p>
              </div>
            </div>
            <p class="noise-note">The profile gap ({check["between_profile_gap"]:.1f}) is larger than repeat variation ({check["max_within_profile_repeat_spread"]:.1f}).</p>
          </article>''')

    score_rows = []
    for judge in data["judges"]:
        cells = []
        for scene in data["scenarios"]:
            row = result(scene, judge["id"])
            cells.append(f'<td><strong>{row["score"]:.1f}</strong></td>')
        score_rows.append(f'''
          <tr>
            <th scope="row"><span class="judge-dot" style="--judge:{esc(judge['color'])}"></span><span><strong>{esc(judge["name"])}</strong><small>{esc(judge["role"])}</small></span></th>
            {''.join(cells)}
          </tr>''')

    ranges = ''.join(
        f'<td><strong>{scene["range"]:.1f}</strong><small>{scene["distinct_scores"]} distinct</small></td>'
        for scene in data["scenarios"]
    )

    explanation_ids = ["J101", "J102", "J106", "J110"]
    loi = scenarios["calibration-loi"]
    explanation_cards = []
    for judge_id in explanation_ids:
        judge = judges[judge_id]
        row = result(loi, judge_id)
        explanation_cards.append(f'''
          <article class="reason-card">
            <header><span class="judge-dot" style="--judge:{esc(judge['color'])}"></span><div><strong>{esc(judge["name"])}</strong><small>{esc(judge["role"])}</small></div><b>{row["score"]:.1f}</b></header>
            <p>{esc(row["lens_effect"])}</p>
          </article>''')

    opinion_groups = []
    for scene in data["scenarios"]:
        opinion_rows = []
        for judge in data["judges"]:
            row = result(scene, judge["id"])
            opinion_rows.append(f'''
              <article class="opinion">
                <header><span class="judge-dot" style="--judge:{esc(judge['color'])}"></span><strong>{esc(judge["name"])}</strong><b>{row["score"]:.1f}</b></header>
                <p>{esc(row["score_rationale"])}</p>
              </article>''')
        opinion_groups.append(f'''
          <details>
            <summary>Read all ten opinions for “{esc(scene["short"])}”</summary>
            <div class="opinion-list">{''.join(opinion_rows)}</div>
          </details>''')

    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="A simple live check of whether TriEval judge profiles change scores.">
  <title>TriEval · Do judge personalities change scores?</title>
  <style>
    :root {{ color-scheme:light; --page:#fbfcf8; --surface:#fff; --ink:#0e0f0c; --muted:#596156; --line:rgba(14,15,12,.13); --green:#163300; --lime:#9fe870; --soft:#e2f6d5; --pass:#1e6a42; --shadow:0 14px 40px rgba(22,51,0,.08); }}
    @media (prefers-color-scheme:dark) {{ :root {{ color-scheme:dark; --page:#11140f; --surface:#1a1f18; --ink:#f4f7f1; --muted:#adb7aa; --line:rgba(244,247,241,.15); --green:#cfffad; --lime:#9fe870; --soft:#253620; --pass:#8cdeb1; --shadow:0 14px 40px rgba(0,0,0,.24); }} }}
    * {{ box-sizing:border-box; }}
    body {{ margin:0; overflow-x:hidden; background:var(--page); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; font-size:16px; line-height:1.55; }}
    main {{ width:min(1080px,calc(100% - 32px)); margin:0 auto; padding:28px 0 72px; }}
    .masthead {{ display:flex; align-items:center; justify-content:space-between; gap:16px; padding:4px 0 24px; border-bottom:1px solid var(--line); font-size:.78rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }}
    .brand {{ display:flex; align-items:center; gap:9px; }}
    .brand::before {{ content:""; width:13px; height:13px; border-radius:50%; background:var(--lime); box-shadow:inset 0 0 0 4px var(--green); }}
    .live {{ color:var(--pass); }}
    .hero {{ padding:clamp(42px,7vw,78px) 0 42px; }}
    .eyebrow {{ margin:0 0 10px; color:var(--green); font:800 .74rem/1.3 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.1em; text-transform:uppercase; }}
    h1,h2,h3,p {{ margin-top:0; }}
    h1,h2,h3 {{ text-wrap:balance; }}
    h1 {{ max-width:850px; margin-bottom:18px; font-family:"Arial Black",Arial,sans-serif; font-size:clamp(2.4rem,6.5vw,5.4rem); line-height:.96; letter-spacing:-.065em; }}
    h1 span {{ color:var(--pass); }}
    .intro {{ max-width:720px; margin-bottom:0; color:var(--muted); font-size:clamp(1.05rem,2vw,1.28rem); }}
    .simple-test {{ display:grid; grid-template-columns:repeat(3,1fr); gap:1px; margin-top:34px; overflow:hidden; border:1px solid var(--line); border-radius:22px; background:var(--line); }}
    .simple-test div {{ padding:20px; background:var(--surface); }}
    .simple-test strong {{ display:block; margin-bottom:5px; color:var(--green); font-size:1.05rem; }}
    .simple-test span {{ color:var(--muted); font-size:.88rem; }}
    section {{ margin-top:68px; }}
    .section-head {{ display:grid; grid-template-columns:.7fr 1.3fr; gap:28px; align-items:end; margin-bottom:20px; }}
    h2 {{ margin-bottom:0; font-family:"Arial Black",Arial,sans-serif; font-size:clamp(1.7rem,3.5vw,2.7rem); line-height:1.02; letter-spacing:-.045em; }}
    .section-head p {{ max-width:620px; margin:0; color:var(--muted); }}
    .proofs {{ display:grid; grid-template-columns:1fr 1fr; gap:16px; }}
    .proof-card {{ padding:24px; border:1px solid var(--line); border-radius:24px; background:var(--surface); box-shadow:var(--shadow); }}
    .proof-head {{ display:flex; align-items:start; justify-content:space-between; gap:14px; padding-bottom:18px; border-bottom:1px solid var(--line); }}
    .case-label {{ display:block; margin-bottom:4px; color:var(--muted); font-size:.76rem; font-weight:800; text-transform:uppercase; letter-spacing:.07em; }}
    .proof-head h3 {{ margin:0; font-size:1.22rem; line-height:1.2; }}
    .level {{ flex:0 0 auto; padding:5px 9px; border-radius:999px; background:var(--soft); color:var(--green); font-size:.7rem; font-weight:800; }}
    .profile-compare {{ display:grid; grid-template-columns:1fr auto 1fr; gap:14px; align-items:center; padding:22px 0 16px; }}
    .person-head {{ display:flex; align-items:center; gap:9px; min-width:0; }}
    .person-head strong,.person-head small {{ display:block; }}
    .person-head small {{ color:var(--muted); font-size:.71rem; line-height:1.3; }}
    .judge-dot {{ display:inline-block; flex:0 0 auto; width:12px; height:12px; border-radius:50%; background:var(--judge); }}
    .repeat-scores {{ display:flex; gap:5px; margin-top:12px; }}
    .repeat-scores span {{ display:grid; width:40px; height:34px; place-items:center; border:1px solid var(--line); border-radius:9px; background:var(--page); font:800 .82rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .profile-person p {{ margin:8px 0 0; color:var(--muted); font-size:.78rem; }}
    .profile-person p strong {{ color:var(--ink); }}
    .gap {{ min-width:66px; text-align:center; }}
    .gap strong,.gap span {{ display:block; }}
    .gap strong {{ font:900 1.65rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .gap span {{ margin-top:4px; color:var(--muted); font-size:.63rem; text-transform:uppercase; letter-spacing:.06em; }}
    .noise-note {{ margin:0; padding-top:14px; border-top:1px solid var(--line); color:var(--muted); font-size:.8rem; }}
    .table-wrap {{ overflow-x:auto; border:1px solid var(--line); border-radius:22px; background:var(--surface); box-shadow:var(--shadow); }}
    table {{ width:100%; min-width:720px; border-collapse:collapse; font-variant-numeric:tabular-nums; }}
    th,td {{ padding:13px 16px; border-bottom:1px solid var(--line); text-align:center; }}
    thead th {{ background:var(--soft); color:var(--green); font-size:.75rem; letter-spacing:.04em; text-transform:uppercase; }}
    thead th:first-child, tbody th {{ text-align:left; }}
    tbody th {{ display:flex; align-items:center; gap:10px; font-weight:400; }}
    tbody th span:last-child {{ min-width:0; }}
    tbody th strong,tbody th small {{ display:block; }}
    tbody th small {{ max-width:300px; color:var(--muted); font-size:.7rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }}
    tbody td strong {{ font:850 1rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    tfoot td,tfoot th {{ border-bottom:0; background:color-mix(in srgb,var(--soft) 45%,var(--surface)); }}
    tfoot th {{ text-align:left; }}
    tfoot td strong,tfoot td small {{ display:block; }}
    tfoot td small {{ margin-top:3px; color:var(--muted); font-size:.68rem; }}
    .reading-key {{ margin:14px 0 0; color:var(--muted); font-size:.82rem; }}
    .reason-grid {{ display:grid; grid-template-columns:1fr 1fr; gap:12px; }}
    .reason-card {{ padding:20px; border:1px solid var(--line); border-radius:18px; background:var(--surface); }}
    .reason-card header {{ display:grid; grid-template-columns:auto 1fr auto; gap:9px; align-items:center; }}
    .reason-card header strong,.reason-card header small {{ display:block; }}
    .reason-card header small {{ color:var(--muted); font-size:.7rem; }}
    .reason-card header b {{ font:900 1.25rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .reason-card p {{ margin:14px 0 0; color:var(--muted); font-size:.88rem; }}
    .detail-stack {{ display:grid; gap:10px; }}
    details {{ border:1px solid var(--line); border-radius:16px; background:var(--surface); }}
    summary {{ padding:16px 18px; cursor:pointer; font-weight:800; }}
    summary:focus-visible {{ outline:3px solid var(--lime); outline-offset:3px; }}
    .opinion-list {{ display:grid; gap:0; padding:0 18px 14px; }}
    .opinion {{ padding:14px 0; border-top:1px solid var(--line); }}
    .opinion header {{ display:grid; grid-template-columns:auto 1fr auto; gap:9px; align-items:center; }}
    .opinion header b {{ font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .opinion p {{ margin:7px 0 0 21px; color:var(--muted); font-size:.84rem; }}
    .conclusion {{ display:grid; grid-template-columns:auto 1fr; gap:18px; align-items:center; padding:24px; border-radius:22px; background:var(--green); color:var(--page); }}
    .conclusion strong {{ font-family:"Arial Black",Arial,sans-serif; font-size:2rem; color:var(--lime); }}
    .conclusion p {{ margin:0; }}
    .footnote {{ margin-top:24px; color:var(--muted); font:650 .7rem/1.6 ui-monospace,SFMono-Regular,Menlo,monospace; word-break:break-word; }}
    @media (max-width:780px) {{ .simple-test,.proofs,.section-head,.reason-grid {{ grid-template-columns:1fr; }} .section-head {{ gap:8px; }} .profile-compare {{ grid-template-columns:1fr; }} .gap {{ padding:10px 0; text-align:left; }} .gap strong,.gap span {{ display:inline; }} .gap span {{ margin-left:6px; }} }}
    @media (max-width:520px) {{ main {{ width:min(100% - 22px,1080px); }} .masthead {{ align-items:flex-start; }} .profile-person {{ min-width:0; }} .proof-card {{ padding:18px; }} .proof-head {{ display:grid; }} .conclusion {{ grid-template-columns:1fr; }} }}
    @media print {{ body {{ background:#fff; color:#111; }} main {{ width:100%; padding:12px; }} .proof-card,.table-wrap {{ box-shadow:none; }} details {{ break-inside:avoid; }} }}
    @media (prefers-reduced-motion:reduce) {{ * {{ scroll-behavior:auto!important; }} }}
  </style>
</head>
<body>
  <main>
    <header class="masthead"><span class="brand">TriEval</span><span class="live">Live personality check · passed</span></header>

    <section class="hero">
      <p class="eyebrow">The one question this test answers</p>
      <h1>Do judge personalities change the score? <span>Yes.</span></h1>
      <p class="intro">Every judge read the same evidence and chose the same evidence level. Their scores still differed because their investment priorities differed.</p>
      <div class="simple-test" aria-label="How to read the result">
        <div><strong>1. Same facts</strong><span>The judges agreed on what the pitch actually proved.</span></div>
        <div><strong>2. Different opinions</strong><span>Their profiles gave those facts different investment meaning.</span></div>
        <div><strong>3. Repeat checked</strong><span>The profile gap was larger than normal rerun variation.</span></div>
      </div>
    </section>

    <section>
      <div class="section-head"><h2>The clearest proof</h2><p>These two judges scored the same ambiguous evidence three times. Maya is comfortable with early-stage uncertainty; Daniel requires stronger commercial proof.</p></div>
      <div class="proofs">{''.join(proof_cards)}</div>
    </section>

    <section>
      <div class="section-head"><h2>All ten scores</h2><p>This is the complete comparison. Read each column downward: the evidence level is identical, but the judge opinions vary.</p></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th scope="col">Judge and lens</th><th scope="col">No customers<br>L0</th><th scope="col">Three LOIs<br>L1</th><th scope="col">Paid retention<br>L3</th></tr></thead>
          <tbody>{''.join(score_rows)}</tbody>
          <tfoot><tr><th scope="row">Score range</th>{ranges}</tr></tfoot>
        </table>
      </div>
      <p class="reading-key">A wider range means more legitimate room for opinion. Strong paid-retention evidence narrows the range from 2.5 to 1.0 points, which is expected.</p>
    </section>

    <section>
      <div class="section-head"><h2>Why their opinions differed</h2><p>One piece of evidence—three nonbinding letters of intent—produced different judgments because each profile asks a different investment question.</p></div>
      <div class="reason-grid">{''.join(explanation_cards)}</div>
    </section>

    <section>
      <div class="section-head"><h2>Optional detail</h2><p>If you want to audit the wording, open a case below. The complete opinions are hidden by default so they do not obscure the main result.</p></div>
      <div class="detail-stack">{''.join(opinion_groups)}</div>
    </section>

    <section class="conclusion"><strong>PASS</strong><p>The judge profiles are affecting scores. The difference is strongest when evidence is ambiguous and appropriately smaller when the pitch supplies achieved, measurable proof.</p></section>
    <p class="footnote">{esc(data['meta']['calls'])} live calls · {esc(data['meta']['provider_failures'])} provider failures · {esc(data['meta']['checks_passed'])}/{esc(data['meta']['checks_total'])} evidence checks passed · no human labels · no average or overall score<br>Run: {esc(data['meta']['run'])}</p>
  </main>
</body>
</html>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    data = build_data(args.run.resolve())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(render_simple(data))
    print(json.dumps({"output": str(args.output), "run": data["meta"]["run"],
                      "scenarios": len(data["scenarios"]), "judges": len(data["judges"])}, indent=2))


if __name__ == "__main__":
    main()
