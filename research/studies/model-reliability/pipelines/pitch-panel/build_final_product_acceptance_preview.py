"""Build the owner-facing go/no-go view from one frozen full-agent run."""
from __future__ import annotations

import argparse
import html
import json
from pathlib import Path

import compare_algorithms as core
import full_rubric_benchmark as full
import judge_owned_report as judge_report
import run_full_product_acceptance as acceptance
import run_score_method_experiment as score_method


OUTPUT = core.ROOT / "research/studies/model-reliability/reports/final-product-acceptance-preview.html"
def build_data(run: Path):
    plan = core.read_json(run / "plan.json")
    bundle = core.read_json(run / "bundle.json")
    summary = core.read_json(run / "summary.json")
    template = core.read_json(full.TEMPLATE_PATH)
    protocol = core.read_json(core.BASELINE / "protocol.json")
    scoring = judge_report.load_scoring_config()
    contract = core.read_json(acceptance.CONTRACT_PATH)
    rows = bundle["rows"]
    metrics = acceptance.acceptance_metrics(
        rows, template, list(protocol["judges"]), repeats=plan["repeats"]
    )
    profiles = {}
    for judge_id in protocol["judges"]:
        profile = judge_report.judge_context(judge_id, protocol["judges"][judge_id], scoring)
        profile["color"] = protocol["judges"][judge_id]["color"]
        profiles[judge_id] = profile

    categories = []
    for group in template["groups"]:
        selected = [row for row in rows if row["group"] == group["id"]]
        results = []
        for judge_id in protocol["judges"]:
            judge_rows = sorted(
                (row for row in selected if row["judge"] == judge_id),
                key=lambda row: row["repeat"],
            )
            repeats = []
            for row in judge_rows:
                answer = row["answer"]
                repeats.append({
                    "repeat": row["repeat"],
                    "score": row["score"],
                    "verdict": answer["category_verdict"],
                    "policy_result": answer["policy_result"],
                    "score_audit": row["score_audit"],
                    "audit_passed": row["audit_passed"],
                    "rationale": answer["score_rationale"],
                    "lens_effect": answer["lens_effect"],
                    "concern": answer["main_concern"],
                    "next_test": answer["next_test"],
                })
            results.append({
                "judge_id": judge_id,
                "scores": [item["score"] for item in repeats],
                "spread": max(item["score"] for item in repeats) - min(item["score"] for item in repeats),
                "repeats": repeats,
            })
        category_metrics = next(
            item for item in metrics["category_diversity"] if item["group"] == group["id"]
        )
        categories.append({
            "id": group["id"],
            "name": group["name"],
            "results": results,
            **category_metrics,
        })

    score_flags = [item for item in summary["audit_flags"] if item["kind"] == "category_score"]
    criterion_flags = [item for item in summary["audit_flags"] if item["kind"] == "criterion"]
    unstable = [item for item in metrics["score_repeat_series"] if (item["spread"] or 0) > 1]
    variation_gates = score_method.diversity_gates(metrics, contract)
    variation_gate_names = tuple(variation_gates)
    stability_gate_names = ("maximum_repeat_spread", "p90_repeat_spread", "median_repeat_spread")
    saved_gates = summary["gates"]
    distribution = metrics["overall_score_distribution"]
    frequency = [
        {
            "score": score,
            "count": distribution["counts"].get(str(score), 0),
            "fraction": distribution["counts"].get(str(score), 0) / distribution["count"],
        }
        for score in range(1, 11)
    ]
    categories_passing = sum(
        item["judge_mean_range"] >= contract["automated_gates"]["full_agent_synthetic"]["minimum_category_judge_mean_range"]
        and item["average_pairwise_judge_mean_gap"] >= contract["automated_gates"]["full_agent_synthetic"]["minimum_average_pairwise_judge_mean_gap"]
        and item["minimum_repeat_distinct_scores"] >= contract["automated_gates"]["full_agent_synthetic"]["minimum_distinct_integer_scores_per_repeat"]
        and item["maximum_repeat_dominant_fraction"] <= contract["automated_gates"]["full_agent_synthetic"]["maximum_dominant_integer_fraction_per_repeat"]
        and item["maximum_repeat_adjacent_pair_fraction"] <= contract["automated_gates"]["full_agent_synthetic"]["maximum_adjacent_integer_pair_fraction_per_repeat"]
        and item["minimum_repeat_effective_score_count"] >= contract["automated_gates"]["full_agent_synthetic"]["minimum_effective_integer_scores_per_repeat"]
        and item["minimum_repeat_unequal_pair_fraction"] >= contract["automated_gates"]["full_agent_synthetic"]["minimum_unequal_judge_pair_fraction_per_repeat"]
        for item in metrics["category_diversity"]
    )

    return {
        "meta": {
            "run": str(run.relative_to(core.ROOT)),
            "model": plan["model"],
            "calls": summary["calls"],
            "provider_failures": summary["provider_failures"],
            "audit_flags": len(summary["audit_flags"]),
            "score_audit_flags": len(score_flags),
            "criterion_audit_flags": len(criterion_flags),
            "overall_passed": False,
            "variation_passed": all(variation_gates[name] for name in variation_gate_names),
            "variation_gates": variation_gates,
            "categories_passing_distribution": categories_passing,
            "stability_passed": all(saved_gates[name] for name in stability_gate_names),
            "audit_passed": saved_gates["all_model_audits_pass"],
            "max_repeat_spread": metrics["maximum_score_repeat_spread"],
            "p90_repeat_spread": metrics["p90_score_repeat_spread"],
            "median_repeat_spread": metrics["median_score_repeat_spread"],
            "unstable_series": len(unstable),
            "total_series": len(metrics["score_repeat_series"]),
            "report_errors": sum(bool(errors) for errors in summary["report_errors"]),
            "score_count": distribution["count"],
            "six_or_seven_count": distribution["counts"].get("6", 0) + distribution["counts"].get("7", 0),
            "six_or_seven_fraction": (
                (distribution["counts"].get("6", 0) + distribution["counts"].get("7", 0))
                / distribution["count"]
            ),
            "observed_scores": sorted(int(score) for score in distribution["counts"]),
            "missing_scores": [score for score in range(1, 11) if str(score) not in distribution["counts"]],
        },
        "profiles": profiles,
        "categories": categories,
        "frequency": frequency,
    }


def render(data):
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    verdict = "PASS" if data["meta"]["overall_passed"] else "FAIL"
    variation_status = "PASS" if data["meta"]["variation_passed"] else "FAIL"
    stability_status = "PASS" if data["meta"]["stability_passed"] else "HOLD"
    audit_status = "PASS" if data["meta"]["audit_passed"] else "FAIL"
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Simple owner-facing acceptance view for the TriEval judge-owned pitch evaluator.">
  <title>TriEval · Final product acceptance</title>
  <style>
    :root {{ color-scheme:light; --page:#fbfcf8; --surface:#fff; --ink:#0e0f0c; --muted:#596156; --line:rgba(14,15,12,.14); --deep:#163300; --lime:#9fe870; --soft:#e2f6d5; --bad:#9b2f2f; --bad-soft:#f9dfdc; --warn:#825400; --warn-soft:#fff0c7; --shadow:0 16px 42px rgba(22,51,0,.08); }}
    @media (prefers-color-scheme:dark) {{ :root {{ color-scheme:dark; --page:#10130f; --surface:#191e18; --ink:#f4f7f1; --muted:#aab5a6; --line:rgba(244,247,241,.16); --deep:#cdffad; --lime:#9fe870; --soft:#253921; --bad:#ff9c93; --bad-soft:#44201e; --warn:#ffd47c; --warn-soft:#443719; --shadow:0 16px 42px rgba(0,0,0,.28); }} }}
    * {{ box-sizing:border-box; }}
    body {{ margin:0; background:var(--page); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; line-height:1.5; }}
    button {{ font:inherit; }} button:focus-visible {{ outline:3px solid var(--lime); outline-offset:3px; }}
    main {{ width:min(1180px,calc(100% - 36px)); margin:auto; padding:44px 0 72px; }}
    .masthead {{ display:flex; align-items:center; justify-content:space-between; gap:16px; padding-bottom:18px; border-bottom:1px solid var(--line); }}
    .brand {{ font-weight:950; letter-spacing:-.04em; }}
    .run {{ color:var(--muted); font:650 .68rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; text-align:right; }}
    .hero {{ display:grid; grid-template-columns:1fr 230px; gap:36px; align-items:end; padding:56px 0 34px; }}
    .eyebrow {{ margin:0 0 10px; color:var(--deep); font:850 .72rem/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.1em; text-transform:uppercase; }}
    h1,h2,h3,p {{ margin-top:0; }} h1,h2,h3 {{ text-wrap:balance; }}
    h1 {{ max-width:820px; margin-bottom:16px; font-family:"Arial Black",Arial,sans-serif; font-size:clamp(2.45rem,6vw,5.4rem); line-height:.95; letter-spacing:-.07em; }}
    .intro {{ max-width:700px; margin:0; color:var(--muted); font-size:1.08rem; }}
    .verdict {{ padding:24px; border-radius:28px; background:var(--warn-soft); color:var(--warn); }}
    .verdict strong {{ display:block; font:950 2.2rem/1 "Arial Black",Arial,sans-serif; letter-spacing:-.05em; }}
    .verdict span {{ display:block; margin-top:9px; font-size:.8rem; }}
    .gates {{ display:grid; grid-template-columns:repeat(3,1fr); gap:12px; }}
    .gate {{ min-height:154px; padding:22px; border:1px solid var(--line); border-radius:24px; background:var(--surface); box-shadow:var(--shadow); }}
    .gate .status {{ display:inline-block; margin-bottom:17px; padding:5px 9px; border-radius:999px; background:var(--soft); color:var(--deep); font:850 .67rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.06em; }}
    .gate.fail .status {{ background:var(--bad-soft); color:var(--bad); }}
    .gate h2 {{ margin-bottom:7px; font-size:1.1rem; }} .gate p {{ margin:0; color:var(--muted); font-size:.85rem; }}
    .numbers {{ margin-top:20px; color:var(--ink)!important; font:800 .78rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .distribution {{ margin-top:20px; padding:24px; border:1px solid var(--line); border-radius:24px; background:var(--surface); box-shadow:var(--shadow); }}
    .distribution-head {{ display:flex; justify-content:space-between; gap:20px; align-items:end; margin-bottom:18px; }}
    .distribution-head h2 {{ margin:0; font-size:1.25rem; }} .distribution-head p {{ margin:0; color:var(--muted); font-size:.85rem; }}
    .frequency {{ display:grid; grid-template-columns:repeat(10,1fr); gap:7px; }}
    .frequency article {{ display:grid; min-height:88px; align-content:end; gap:4px; padding:10px 6px; border:1px solid var(--line); border-radius:12px; text-align:center; }}
    .frequency article.hot {{ border-color:var(--bad); background:var(--bad-soft); }}
    .frequency strong {{ font:900 1.15rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .frequency span {{ color:var(--muted); font:700 .66rem/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    section.output {{ margin-top:68px; }}
    .section-head {{ display:grid; grid-template-columns:.78fr 1.22fr; gap:28px; align-items:end; margin-bottom:18px; }}
    .section-head h2 {{ margin:0; font-family:"Arial Black",Arial,sans-serif; font-size:clamp(1.7rem,3vw,2.7rem); line-height:1; letter-spacing:-.045em; }}
    .section-head p {{ margin:0; color:var(--muted); }}
    .tabs {{ display:flex; flex-wrap:wrap; gap:7px; margin-bottom:12px; }}
    .tab {{ padding:9px 14px; border:1px solid var(--line); border-radius:999px; background:var(--surface); color:var(--ink); cursor:pointer; font-weight:750; }}
    .tab[aria-pressed="true"] {{ border-color:var(--deep); background:var(--deep); color:var(--page); }}
    .panel {{ overflow:hidden; border:1px solid var(--line); border-radius:28px; background:var(--surface); box-shadow:var(--shadow); }}
    .panel-head {{ display:flex; justify-content:space-between; gap:20px; align-items:center; padding:20px 24px; border-bottom:1px solid var(--line); background:var(--soft); }}
    .panel-head h3 {{ margin:0; font-size:1.3rem; }} .panel-head p {{ margin:3px 0 0; color:var(--muted); font-size:.8rem; }}
    .range {{ flex:0 0 auto; text-align:right; }} .range strong {{ display:block; font:900 1.8rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }} .range span {{ color:var(--muted); font-size:.7rem; }}
    .workspace {{ display:grid; grid-template-columns:1.08fr .92fr; }}
    .judge-list {{ padding:16px 22px; border-right:1px solid var(--line); }}
    .judge-row {{ display:grid; grid-template-columns:minmax(140px,190px) 1fr 44px; gap:12px; align-items:center; width:100%; padding:10px 0; border:0; border-bottom:1px solid var(--line); background:transparent; color:var(--ink); text-align:left; cursor:pointer; }}
    .judge-row:last-child {{ border-bottom:0; }} .judge-row[aria-pressed="true"] strong {{ color:var(--deep); }}
    .name strong,.name small {{ display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }} .name small {{ color:var(--muted); font-size:.7rem; }}
    .series {{ display:flex; align-items:center; gap:6px; }}
    .score-chip {{ display:grid; width:34px; height:30px; place-items:center; border:1px solid var(--line); border-radius:9px; background:var(--page); font:850 .78rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .score-chip.outlier {{ border-color:var(--warn); color:var(--warn); }}
    .score {{ text-align:right; font:900 1rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; }}
    .inspector {{ padding:26px; }}
    .identity {{ display:flex; align-items:center; gap:11px; }} .dot {{ width:13px; height:13px; border-radius:50%; background:var(--judge); }}
    .identity strong,.identity small {{ display:block; }} .identity small {{ color:var(--muted); font-size:.75rem; }}
    .big {{ margin:24px 0 18px; font:950 4.4rem/.85 "Arial Black",Arial,sans-serif; letter-spacing:-.08em; }} .big small {{ color:var(--muted); font:700 .75rem/1 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:0; }}
    .repeat-picker {{ display:flex; gap:7px; margin:18px 0 0; }}
    .repeat-button {{ padding:7px 10px; border:1px solid var(--line); border-radius:999px; background:var(--surface); color:var(--ink); cursor:pointer; font-size:.72rem; font-weight:800; }}
    .repeat-button[aria-pressed="true"] {{ border-color:var(--deep); background:var(--deep); color:var(--page); }}
    .audit {{ display:inline-block; margin-bottom:18px; padding:5px 8px; border-radius:999px; background:var(--warn-soft); color:var(--warn); font-size:.68rem; font-weight:800; }}
    .audit.ok {{ background:var(--soft); color:var(--deep); }}
    .detail {{ padding:14px 0; border-top:1px solid var(--line); }} .detail strong {{ display:block; margin-bottom:5px; color:var(--deep); font-size:.7rem; text-transform:uppercase; letter-spacing:.08em; }} .detail p {{ margin:0; font-size:.88rem; }}
    .bottom-line {{ display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-top:68px; }}
    .bottom-line article {{ padding:24px; border:1px solid var(--line); border-radius:24px; background:var(--surface); }}
    .bottom-line h2 {{ margin-bottom:9px; font-size:1.2rem; }} .bottom-line p,.bottom-line li {{ color:var(--muted); font-size:.87rem; }} .bottom-line ul {{ margin:0; padding-left:20px; }}
    .footnote {{ margin-top:24px; color:var(--muted); font:650 .68rem/1.6 ui-monospace,SFMono-Regular,Menlo,monospace; word-break:break-word; }}
    @media(max-width:820px) {{ .hero,.section-head,.workspace {{ grid-template-columns:1fr; }} .gates {{ grid-template-columns:1fr; }} .frequency {{ grid-template-columns:repeat(5,1fr); }} .judge-list {{ border-right:0; border-bottom:1px solid var(--line); }} .bottom-line {{ grid-template-columns:1fr; }} .hero {{ align-items:start; }} .verdict {{ max-width:260px; }} }}
    @media(max-width:520px) {{ main {{ width:min(100% - 22px,1180px); padding-top:24px; }} .masthead {{ align-items:flex-start; }} .run {{ max-width:190px; }} .judge-row {{ grid-template-columns:105px 1fr 34px; gap:7px; }} .score-chip {{ width:28px; height:27px; }} .panel-head {{ align-items:flex-start; }} }}
    @media(prefers-reduced-motion:reduce) {{ * {{ scroll-behavior:auto!important; transition:none!important; }} }}
  </style>
</head>
<body>
<main>
  <header class="masthead"><span class="brand">TriEval · owner acceptance</span><span class="run">{html.escape(data['meta']['run'])}</span></header>
  <section class="hero">
    <div><p class="eyebrow">Corrected three-repeat judgment</p><h1>The score distribution failed.</h1><p class="intro">The earlier pass was wrong. It counted three distinct integers as sufficient while ignoring how often 6 and 7 repeated. Under the corrected concentration test, none of the five categories is acceptable.</p></div>
    <div class="verdict"><strong>{verdict}</strong><span>Current scoring method rejected. Research output only.</span></div>
  </section>
  <section class="gates" aria-label="Acceptance gates">
    <article class="gate{' fail' if not data['meta']['variation_passed'] else ''}"><span class="status">{variation_status}</span><h2>Judge separation</h2><p>The stronger gate checks every ten-judge repeat for dominance, adjacent-score collapse, effective score count, and pairwise disagreement.</p><p class="numbers">{data['meta']['categories_passing_distribution']}/5 categories pass · 80% of all scores are 6 or 7</p></article>
    <article class="gate{' fail' if not data['meta']['stability_passed'] else ''}"><span class="status">{stability_status}</span><h2>Repeat stability</h2><p>{data['meta']['total_series']-data['meta']['unstable_series']} of {data['meta']['total_series']} judge-category series stayed within one point; one operations-visual series moved from 5 to 7.</p><p class="numbers">max {data['meta']['max_repeat_spread']:.0f} · p90 {data['meta']['p90_repeat_spread']:.0f} · median {data['meta']['median_repeat_spread']:.0f}</p></article>
    <article class="gate{' fail' if not data['meta']['audit_passed'] else ''}"><span class="status">{audit_status}</span><h2>Audit reliability</h2><p>The audit returned contradictory decisions, so it cannot yet certify the otherwise well-separated score set.</p><p class="numbers">{data['meta']['score_audit_flags']} score flags · {data['meta']['criterion_audit_flags']} evidence flags · {data['meta']['provider_failures']} provider failures</p></article>
  </section>

  <section class="distribution" aria-labelledby="distribution-title">
    <header class="distribution-head"><div><p class="eyebrow">All 150 judge-category scores</p><h2 id="distribution-title">Exact frequency, including the missing numbers</h2></div><p>{data['meta']['six_or_seven_count']}/{data['meta']['score_count']} scores are 6 or 7. Missing: {', '.join(str(score) for score in data['meta']['missing_scores'])}.</p></header>
    <div class="frequency">{''.join(f'<article class="{"hot" if item["score"] in (6, 7) else ""}"><strong>{item["score"]}</strong><span>{item["count"]} times · {item["fraction"]:.0%}</span></article>' for item in data['frequency'])}</div>
  </section>

  <section class="output">
    <header class="section-head"><h2>The actual confirmation output</h2><p>Each judge row shows repeat 1, 2, and 3. Choose a category and judge, then switch repeats to inspect the exact opinion. There is no panel average or overall score.</p></header>
    <nav class="tabs" id="tabs" aria-label="Rubric category"></nav>
    <div class="panel">
      <header class="panel-head"><div><h3 id="categoryName"></h3><p id="categoryEvidence">Same frozen source and shared evidence for all judges and repeats.</p></div><div class="range"><strong id="rangeValue"></strong><span>judge-mean range</span></div></header>
      <div class="workspace"><div class="judge-list" id="judgeList"></div><aside class="inspector" id="inspector"></aside></div>
    </div>
  </section>

  <section class="bottom-line">
    <article><p class="eyebrow">Honest judgment</p><h2>The judges are not expressing enough score-level disagreement.</h2><p>The text may emphasize different concerns, but the numbers collapse around the same center. Six and seven account for 80% of all outputs; 1, 2, 3, 9, and 10 never appear. This is not a satisfactory personality-driven panel.</p></article>
    <article><p class="eyebrow">What changes next</p><h2>Stop asking the model to pick a number directly.</h2><ul><li>Derive scores from reference-anchored threshold comparisons.</li><li>Test concentration on every ten-judge repeat, not pooled averages.</li><li>Use weak, mixed, and exceptional calibration decks to verify both tails.</li><li>Retest profile swaps and qualified-human agreement before production.</li></ul></article>
  </section>
  <p class="footnote">Model: {html.escape(data['meta']['model'])} · {data['meta']['calls']} calls · {data['meta']['provider_failures']} provider failures · {data['meta']['audit_flags']} audit flags · {data['meta']['report_errors']} report validation errors. Scores are frozen research outputs, not production-published evaluations.</p>
</main>
<script>
  const DATA={payload};
  const state={{categoryId:DATA.categories[0].id,judgeId:DATA.categories[0].results[0].judge_id,repeat:0}};
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  function render(){{
    const category=DATA.categories.find(item=>item.id===state.categoryId);
    if(!category.results.some(item=>item.judge_id===state.judgeId)) state.judgeId=category.results[0].judge_id;
    $("tabs").innerHTML=DATA.categories.map(item=>`<button class="tab" type="button" data-category="${{esc(item.id)}}" aria-pressed="${{item.id===state.categoryId}}">${{esc(item.name)}}</button>`).join("");
    $("categoryName").textContent=category.name;
    $("rangeValue").textContent=category.judge_mean_range.toFixed(0);
    const counts=Object.entries(category.score_counts).map(([score,count])=>`${{score}}×${{count}}`).join(" · ");
    $("categoryEvidence").textContent=`${{counts}} · worst repeat cluster ${{Math.round(category.maximum_repeat_dominant_fraction*100)}}% · worst adjacent pair ${{Math.round(category.maximum_repeat_adjacent_pair_fraction*100)}}%`;
    $("judgeList").innerHTML=category.results.map(item=>{{ const profile=DATA.profiles[item.judge_id]; const chips=item.scores.map((score,index)=>`<span class="score-chip ${{item.spread>1?"outlier":""}}" aria-label="Repeat ${{index+1}} score ${{score}}">${{score}}</span>`).join(""); return `<button class="judge-row" type="button" data-judge="${{esc(item.judge_id)}}" aria-pressed="${{item.judge_id===state.judgeId}}"><span class="name"><strong>${{esc(profile.name)}}</strong><small>${{esc(profile.role)}}</small></span><span class="series">${{chips}}</span><span class="score">Δ${{item.spread}}</span></button>`; }}).join("");
    const result=category.results.find(item=>item.judge_id===state.judgeId); const profile=DATA.profiles[result.judge_id]; const selected=result.repeats[state.repeat];
    const repeatButtons=result.repeats.map(item=>`<button class="repeat-button" type="button" data-repeat="${{item.repeat}}" aria-pressed="${{item.repeat===state.repeat}}">Repeat ${{item.repeat+1}} · ${{item.score}}</button>`).join("");
    $("inspector").innerHTML=`<div class="identity"><span class="dot" style="--judge:${{esc(profile.color)}}"></span><div><strong>${{esc(profile.name)}}</strong><small>${{esc(profile.role)}}</small></div></div><div class="repeat-picker">${{repeatButtons}}</div><div class="big">${{selected.score}} <small>/ 10 · ${{esc(selected.verdict.replaceAll("_"," "))}}</small></div><span class="audit ${{selected.audit_passed?"ok":""}}">${{selected.audit_passed?"audit passed":esc(selected.score_audit.replaceAll("_"," "))}}</span><div class="detail"><strong>Why this score</strong><p>${{esc(selected.rationale)}}</p></div><div class="detail"><strong>How the profile changed it</strong><p>${{esc(selected.lens_effect)}}</p></div><div class="detail"><strong>Main concern</strong><p>${{esc(selected.concern)}}</p></div><div class="detail"><strong>Next evidence requested</strong><p>${{esc(selected.next_test)}}</p></div>`;
    document.querySelectorAll("[data-category]").forEach(button=>button.addEventListener("click",()=>{{state.categoryId=button.dataset.category;render();}}));
    document.querySelectorAll("[data-judge]").forEach(button=>button.addEventListener("click",()=>{{state.judgeId=button.dataset.judge;render();}}));
    document.querySelectorAll("[data-repeat]").forEach(button=>button.addEventListener("click",()=>{{state.repeat=Number(button.dataset.repeat);render();}}));
  }}
  render();
</script>
</body>
</html>'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    data = build_data(args.run.resolve())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(render(data))
    print(args.output)


if __name__ == "__main__":
    main()
