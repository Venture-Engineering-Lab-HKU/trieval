"""Notebook source choices, evidence previews, graph, and readable reports."""

from html import escape
import json

import pymupdf
from IPython.display import HTML, Image as DisplayImage, display


def table(headers, rows):
    head = "".join(f"<th>{escape(str(value))}</th>" for value in headers)
    body = "".join("<tr>" + "".join(f"<td>{escape(str(value))}</td>" for value in row) + "</tr>" for row in rows)
    return f"<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"


def show(html):
    display(HTML("""<style>
    .evaluation-view {font:14px/1.5 system-ui,sans-serif;max-width:1000px;color:inherit}
    .evaluation-view table {border-collapse:collapse;width:100%;margin:12px 0;text-align:left}
    .evaluation-view th,.evaluation-view td {padding:9px;border:1px solid #aab4c3;vertical-align:top;text-align:left}
    .evaluation-view th {background:#eaf0f8;color:#17283d}
    .evaluation-view details {margin:12px 0}.evaluation-view summary {cursor:pointer;font-weight:600}
    .evaluation-view pre {white-space:pre-wrap;overflow-wrap:anywhere}
    .evaluation-view .frames td {border:0;padding:6px;width:33%}
    .evaluation-view figure {margin:0}.evaluation-view figure img {max-width:100%}
    .evaluation-view figcaption {font-size:12px}.evaluation-view .note {color:#526379}
    </style><div class="evaluation-view">""" + html + "</div>"))


def show_choices(examples, selected):
    labels = {"pdf": "Abraham Grace pitch deck", "image": "One existing submission page",
              "text": "One existing OCR text page", "word": "Tidtor worked example",
              "goodybag": "Goodybag — YouTube pitch", "doordash": "DoorDash — YouTube pitch"}
    rows = [["Selected" if key == selected else "", key, labels.get(key, value)]
            for key, value in examples.items()]
    show("<h2>Choose one source</h2><p>Change <code>SOURCE</code> above and run the cells below. "
         "Only that source is opened and evaluated.</p>" + table(["", "SOURCE", "Input"], rows))


def preview_sources(sources):
    for index, source in enumerate(sources):
        title = f"<h2>Selected input: {escape(source['title'])}</h2>"
        if source.get("error"):
            show(title + f"<p><b>Input failed:</b> {escape(source['error'])}</p>")
            continue
        origin = escape(source["origin"])
        link = f'<a href="{origin}">{origin}</a>' if source["origin"].startswith("https://") else f"<code>{origin}</code>"
        html = title + f"<p>{link}</p>"
        if source.get("video_id"):
            html += (f'<iframe width="640" height="360" src="https://www.youtube-nocookie.com/embed/{source["video_id"]}" '
                     'title="Original video input" allowfullscreen></iframe>')
        visuals = [(unit["id"], block["image_url"]) for unit in source["units"]
                   for block in unit["content"] if block["type"] == "input_image"]
        text = "\n".join(block["text"] for unit in source["units"] for block in unit["content"]
                         if block["type"] == "input_text" and not block["text"].startswith("Evidence:"))
        details = [["Input type", source["kind"]], ["Visual inputs", len(visuals)],
                   ["Text characters sent", len(text)], ["Evidence units", len(source["units"])]]
        if "duration_seconds" in source:
            details += [["Video length", f"{source['duration_seconds']:.1f} seconds"],
                        ["Speech preprocessing", source.get("speech_model") or "No audio track"],
                        ["Speech cache reused", source.get("speech_cache_hit")]]
        html += table(["What the evaluator receives", "Value"], details)
        if visuals:
            html += '<h3>Visual evidence</h3><table class="frames"><tbody>'
            for start in range(0, min(3, len(visuals)), 3):
                html += '<tr>'
                for reference, image_url in visuals[start:start + 3]:
                    html += (f'<td><figure><img width="260" src="{image_url}" alt="{escape(reference)}">'
                             f'<figcaption>{escape(reference)}</figcaption></figure></td>')
                html += '</tr>'
            html += "</tbody></table>"
            if len(visuals) > 3:
                html += f"<details><summary>Show the remaining {len(visuals) - 3} visuals</summary><table class='frames'><tbody>"
                for start in range(3, len(visuals), 3):
                    html += "<tr>" + "".join(
                        f'<td><figure><img width="260" src="{url}" alt="{escape(ref)}">'
                        f'<figcaption>{escape(ref)}</figcaption></figure></td>'
                        for ref, url in visuals[start:start + 3]) + "</tr>"
                html += "</tbody></table></details>"
        if text:
            if "duration_seconds" in source:
                excerpt = " ".join(text.split()[:20])
                html += f"<h3>Speech input preview</h3><p>{escape(excerpt)}…</p>"
                html += "<details><summary>Complete timestamped speech input</summary><pre>" + escape(text) + "</pre></details>"
            else:
                html += f"<h3>Text input</h3><pre>{escape(text[:1200])}</pre>"
                if len(text) > 1200:
                    html += f"<details><summary>Complete text ({len(text):,} characters)</summary><pre>{escape(text)}</pre></details>"
        rows = [[i, item["id"], "image" if any(b["type"] == "input_image" for b in item["content"]) else "text"]
                for i, item in enumerate(source["units"], 1)]
        html += "<details><summary>Exact evidence catalogue</summary>" + table(["Index", "Reference", "Type"], rows) + "</details>"
        if source["limitations"]:
            html += "<p><b>Coverage:</b> " + " ".join(escape(x) for x in source["limitations"]) + "</p>"
        show(html)


def graph_image(graph):
    """Draw nodes/edges from the compiled graph without an external renderer."""
    diagram = graph.get_graph()
    reader = "read" if "read" in diagram.nodes else "read_all"
    positions = {"__start__": (100, 110), "agent": (440, 110), reader: (440, 245), "__end__": (780, 110)}
    labels = {"__start__": "Start", "agent": "GPT-6 Luna", "read": "Read chosen evidence",
              "read_all": "Load all evidence", "__end__": "Report / failure"}
    if set(diagram.nodes) - set(positions):
        names = ["__start__"] + [name for name in diagram.nodes if name not in {"__start__", "__end__"}] + ["__end__"]
        positions = {name: (100 + (index % 3) * 330, 110 + (index // 3) * 150)
                     for index, name in enumerate(names)}
    height = max(y for x, y in positions.values()) + 80
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="900" height="{height}">',
             f'<rect width="900" height="{height}" fill="#f7f9fc" rx="12"/>']
    pairs = set()
    for edge in diagram.edges:
        source, target = edge.source, edge.target
        if (source, target) in pairs:
            continue
        pairs.add((source, target))
        x1, y1 = positions[source]
        x2, y2 = positions[target]
        if source == target:
            path, tip = f"M{x1+35} {y1-28} V35 H{x1-35} V{y1-28}", [(x1-35,y1-28),(x1-40,y1-37),(x1-30,y1-37)]
        elif y1 == y2:
            path, tip = f"M{x1+88} {y1} H{x2-88}", [(x2-88,y2),(x2-98,y2-5),(x2-98,y2+5)]
        elif x1 == x2:
            shift = -25 if y2 > y1 else 25
            end = y2-28 if y2 > y1 else y2+28
            start = y1+28 if y2 > y1 else y1-28
            direction = -1 if y2 > y1 else 1
            path = f"M{x1+shift} {start} V{end}"
            tip = [(x2+shift,end),(x2+shift-5,end+direction*9),(x2+shift+5,end+direction*9)]
        else:
            path = f"M{x1+88} {y1} H{x1+130} V{y2} H{x2-88}"
            tip = [(x2-88,y2),(x2-98,y2-5),(x2-98,y2+5)]
        parts += [f'<path d="{path}" fill="none" stroke="#536277" stroke-width="2"/>',
                  '<polygon fill="#536277" points="' + " ".join(f"{x},{y}" for x,y in tip) + '"/>']
    for name, (x,y) in positions.items():
        fill = "#dfebff" if name == "agent" else "#ffffff"
        parts += [f'<rect x="{x-88}" y="{y-28}" width="176" height="56" rx="8" fill="{fill}" stroke="#9aadc5"/>',
                  f'<text x="{x}" y="{y+5}" text-anchor="middle" font-family="Helvetica" font-size="14">{escape(labels.get(name, name))}</text>']
    parts.append('<text x="430" y="22" text-anchor="middle" font-family="Helvetica" font-size="12">Repair invalid report (bounded)</text></svg>')
    with pymupdf.open(stream="".join(parts).encode(), filetype="svg") as image:
        return image[0].get_pixmap(matrix=pymupdf.Matrix(1.3,1.3)).tobytes("png")


def show_graph(graph, prompt, rubric):
    show("<h2>Agent architecture</h2><p>Luna chooses evidence to read, uses the reader tool, "
         "and returns a report after checking the source.</p>"
         "<details><summary>Evaluation instructions and test rubric</summary><pre>" + escape(prompt) + "</pre>" +
         table(["Criterion", "Question"], list(rubric.items())) +
         "<p>Equal weights; 0–5 scale. This is an editable notebook test rubric, not your saved website profile.</p></details>")
    display(DisplayImage(data=graph_image(graph), width=900))


def show_result(result):
    html = f"<h2>Evaluation report</h2><p><b>{escape(result['title'])}</b></p>"
    if result["status"] != "complete":
        show(html + f"<p><b>Failed:</b> {escape(str(result.get('error')))}</p>")
        return
    report = result["report"]
    scores = [item["score"] for item in report["criteria"]]
    if scores and all(score is not None for score in scores):
        html += f"<p><b>Overall score: {sum(scores) / len(scores):.1f} / 5</b> · One evaluator · Equal-weight test rubric</p>"
    else:
        html += "<p><b>Overall score unavailable:</b> one or more criteria could not be scored.</p>"
    html += f"<p>{escape(report['summary'])}</p>"
    for key, label in [("strengths", "Strengths"), ("concerns", "Concerns"), ("actions", "Actions")]:
        items = report[key] or ["None returned."]
        html += f"<h3>{label}</h3><ul>" + "".join(f"<li>{escape(x)}</li>" for x in items) + "</ul>"
    rows = [[item["criterion"], "N/A" if item["score"] is None else f"{item['score']}/5",
             item["reason"], ", ".join(item["evidence"])] for item in report["criteria"]]
    html += "<details><summary>Criterion scores and evidence</summary>" + table(["Criterion", "Score", "Reason", "Evidence"], rows) + "</details>"
    if report["limitations"]:
        html += "<p><b>Limitations:</b> " + " ".join(escape(x) for x in report["limitations"]) + "</p>"
    trace_rows = []
    for step, event in enumerate(result["trace"], 1):
        action = ", ".join(event.get("references", [])) or event.get("error") or f"Requested {event.get('tool_calls',0)} tool calls"
        trace_rows.append([step, event["node"], action])
    usage = result.get("usage", [])
    html += "<details><summary>Run details: steps, tokens, and JSON</summary>" + table(["Step", "Node", "Action"], trace_rows)
    html += table(["Calls", "Input tokens", "Cached input tokens", "Output tokens", "Seconds"], [[
        result.get("calls", 0), sum(u.get("input_tokens", 0) for u in usage),
        sum((u.get("input_tokens_details") or {}).get("cached_tokens", 0) for u in usage),
        sum(u.get("output_tokens", 0) for u in usage), result.get("elapsed_seconds", 0)]])
    html += "<p>Measured Luna evaluation only. Video preparation is separate.</p><pre>" + escape(json.dumps(report, indent=2)) + "</pre></details>"
    show(html)
