import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const reportDir = path.dirname(new URL(import.meta.url).pathname);
const artifactPath = path.join(reportDir, "artifact.json");
const sourceHtmlPath = path.join(
  reportDir,
  "cohort4_a8_scores_provenance_report.html",
);
const printHtmlPath = path.join(
  reportDir,
  "cohort4_a8_scores_provenance_report_print_ready.html",
);
const pdfPath = path.resolve(
  reportDir,
  "../../../output/pdf/cohort4_a8_scores_provenance_and_parameters_report.pdf",
);
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const artifact = JSON.parse(await fs.readFile(artifactPath, "utf8"));
await fs.mkdir(path.dirname(pdfPath), { recursive: true });

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(pathToFileURL(sourceHtmlPath).href, { waitUntil: "load" });
  await page.waitForTimeout(1200);

  const inspection = await page.evaluate((reportArtifact) => {
    const originalFallback = document.querySelector(
      "#data-analytics-portable-fallback",
    );
    if (!originalFallback) {
      throw new Error("Portable semantic report content was not found.");
    }

    const fallback = originalFallback.cloneNode(true);
    fallback.classList.remove("portable-enhanced-hidden");
    fallback.style.display = "block";
    fallback.style.visibility = "visible";
    fallback.setAttribute("aria-hidden", "false");

    const tableBlocks = reportArtifact.manifest.blocks.filter(
      (block) => block.type === "table",
    );
    const tableConfigs = new Map(
      reportArtifact.manifest.tables.map((table) => [table.id, table]),
    );
    const reportTableTitles = new Set(
      reportArtifact.manifest.tables.map((table) => table.title),
    );
    const renderedTables = [...fallback.querySelectorAll("table")].filter((table) =>
      reportTableTitles.has(table.querySelector("caption")?.textContent?.trim()),
    );

    if (renderedTables.length !== tableBlocks.length) {
      const tableLabels = renderedTables.map((table) => ({
        id: table.id,
        className: table.className,
        caption: table.querySelector("caption")?.textContent?.trim() ?? "",
        headers: [...table.querySelectorAll("th")]
          .slice(0, 3)
          .map((cell) => cell.textContent?.trim()),
      }));
      throw new Error(
        `Expected ${tableBlocks.length} semantic tables but found ${renderedTables.length}: ${JSON.stringify(tableLabels)}`,
      );
    }

    const formatValue = (value, column) => {
      if (value === null || value === undefined || value === "") return "—";
      if (column.format === "percent" && typeof value === "number") {
        const pct = value * 100;
        return `${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(1)}%`;
      }
      if (column.format === "number" && typeof value === "number") {
        return Number.isInteger(value)
          ? String(value)
          : value.toLocaleString("en-US", { maximumFractionDigits: 3 });
      }
      return String(value);
    };

    const sortRows = (rows, sort) => {
      if (!sort?.field) return [...rows];
      const direction = sort.direction === "desc" ? -1 : 1;
      return [...rows].sort((left, right) => {
        const a = left[sort.field];
        const b = right[sort.field];
        if (a === b) return 0;
        if (a === null || a === undefined) return 1;
        if (b === null || b === undefined) return -1;
        if (typeof a === "number" && typeof b === "number") {
          return (a - b) * direction;
        }
        return String(a).localeCompare(String(b), "en", {
          numeric: true,
          sensitivity: "base",
        }) * direction;
      });
    };

    const rowCounts = {};
    renderedTables.forEach((tableElement, tableIndex) => {
      const tableId = tableBlocks[tableIndex].tableId;
      const config = tableConfigs.get(tableId);
      const dataset = reportArtifact.snapshot.datasets[config.dataset] ?? [];
      const rows = sortRows(dataset, config.defaultSort);
      rowCounts[tableId] = rows.length;

      const card = tableElement.closest(".portable-content-card") ?? tableElement.parentElement;
      card?.classList.add("print-table-card", `print-table-${tableId}`);
      card?.setAttribute("data-complete-row-count", String(rows.length));

      const body = tableElement.tBodies[0] ?? tableElement.createTBody();
      body.replaceChildren();
      for (const row of rows) {
        const tr = document.createElement("tr");
        for (const column of config.columns) {
          const td = document.createElement("td");
          td.textContent = formatValue(row[column.field], column);
          td.dataset.field = column.field;
          tr.appendChild(td);
        }
        body.appendChild(tr);
      }

      for (const note of card?.querySelectorAll(".portable-table-note") ?? []) {
        note.textContent = `Complete table · ${rows.length} row${rows.length === 1 ? "" : "s"}`;
      }
    });

    for (const element of fallback.querySelectorAll(
      "button, input, select, textarea, [role='tooltip'], .portable-tooltip",
    )) {
      element.remove();
    }
    for (const details of fallback.querySelectorAll("details")) {
      details.open = true;
    }

    const recommended = fallback.querySelector(
      '[data-artifact-block-id="recommended-next-steps"]',
    );
    const questions = fallback.querySelector(
      '[data-artifact-block-id="further-questions"]',
    );
    if (recommended && questions) {
      const closingGrid = document.createElement("section");
      closingGrid.className = "print-closing-grid";
      recommended.before(closingGrid);
      closingGrid.append(recommended, questions);
    }

    const printStyle = document.createElement("style");
    printStyle.id = "submission-pdf-layout";
    printStyle.textContent = `
      @page { size: Letter; margin: 0.48in 0.48in 0.55in; }
      html, body { background: #ffffff !important; color: #19202a !important; }
      body { margin: 0 !important; font-size: 9.25pt !important; line-height: 1.42 !important; }
      #data-analytics-portable-fallback {
        display: block !important;
        visibility: visible !important;
        width: 100% !important;
        max-width: none !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      .portable-fallback-main, .portable-fallback-grid, .portable-content-stack {
        width: 100% !important;
        max-width: none !important;
        display: block !important;
      }
      h1 { font-size: 23pt !important; line-height: 1.08 !important; margin: 0 0 12pt !important; }
      h2 { font-size: 15pt !important; line-height: 1.18 !important; margin: 18pt 0 7pt !important; break-after: avoid-page; }
      h3 { font-size: 11.5pt !important; line-height: 1.2 !important; margin: 13pt 0 6pt !important; break-after: avoid-page; }
      p { margin: 0 0 7pt !important; }
      ul, ol { margin: 5pt 0 8pt 18pt !important; padding: 0 !important; }
      li { margin: 0 0 4pt !important; }
      pre { white-space: pre-wrap !important; overflow-wrap: anywhere !important; font-size: 7.9pt !important; line-height: 1.34 !important; padding: 10pt !important; }
      .portable-content-card { break-inside: auto !important; margin: 0 0 11pt !important; box-shadow: none !important; }
      .portable-chart-card { break-inside: avoid-page !important; }
      .portable-block[data-artifact-block-id="prompt-reconstruction"] {
        break-inside: avoid-page !important;
        page-break-inside: avoid !important;
      }
      .print-closing-grid {
        display: grid !important;
        grid-template-columns: 1.15fr 0.85fr !important;
        gap: 13pt !important;
        align-items: start !important;
        break-inside: avoid-page !important;
        page-break-inside: avoid !important;
      }
      .print-closing-grid h2 { margin-top: 0 !important; }
      .print-closing-grid > .portable-block {
        grid-column: auto !important;
        width: auto !important;
        min-width: 0 !important;
      }
      .print-closing-grid p, .print-closing-grid li {
        font-size: 8.2pt !important;
        line-height: 1.32 !important;
      }
      .print-closing-grid li { margin-bottom: 3pt !important; }
      .print-closing-grid [data-artifact-block-id="recommended-next-steps"] {
        counter-reset: recommendation-step;
      }
      .print-closing-grid [data-artifact-block-id="recommended-next-steps"] ol {
        list-style: none !important;
        margin-left: 0 !important;
      }
      .print-closing-grid [data-artifact-block-id="recommended-next-steps"] ol > li {
        counter-increment: recommendation-step;
        position: relative !important;
        padding-left: 14pt !important;
      }
      .print-closing-grid [data-artifact-block-id="recommended-next-steps"] ol > li::before {
        content: counter(recommendation-step) ".";
        position: absolute;
        left: 0;
        top: 0;
      }
      .portable-table-scroll, .portable-table-wrap, [class*="table-scroll"] {
        overflow: visible !important;
        max-height: none !important;
      }
      table { width: 100% !important; table-layout: fixed !important; border-collapse: collapse !important; }
      thead { display: table-header-group !important; }
      tfoot { display: table-footer-group !important; }
      tr { break-inside: avoid-page !important; page-break-inside: avoid !important; }
      th, td {
        padding: 4pt 4.5pt !important;
        vertical-align: top !important;
        overflow-wrap: anywhere !important;
        word-break: normal !important;
        hyphens: auto !important;
      }
      th { font-size: 7.3pt !important; line-height: 1.2 !important; }
      td { font-size: 7.45pt !important; line-height: 1.28 !important; }
      .portable-table-note { font-size: 7.5pt !important; }
      .portable-inline-source, .portable-source-detail, .portable-sources {
        display: none !important;
      }
      .print-table-provenance-parameters th:nth-child(1),
      .print-table-provenance-parameters td:nth-child(1) { width: 4%; }
      .print-table-provenance-parameters th:nth-child(2),
      .print-table-provenance-parameters td:nth-child(2) { width: 14%; }
      .print-table-provenance-parameters th:nth-child(3),
      .print-table-provenance-parameters td:nth-child(3) { width: 10%; }
      .print-table-provenance-parameters th:nth-child(4),
      .print-table-provenance-parameters td:nth-child(4) { width: 23%; }
      .print-table-provenance-parameters th:nth-child(5),
      .print-table-provenance-parameters td:nth-child(5) { width: 34%; }
      .print-table-provenance-parameters th:nth-child(6),
      .print-table-provenance-parameters td:nth-child(6) { width: 15%; }
      .print-table-scoring-schema th:nth-child(1),
      .print-table-scoring-schema td:nth-child(1) { width: 14%; }
      .print-table-scoring-schema th:nth-child(2),
      .print-table-scoring-schema td:nth-child(2) { width: 8%; }
      .print-table-scoring-schema th:nth-child(3),
      .print-table-scoring-schema td:nth-child(3) { width: 7%; }
      .print-table-scoring-schema th:nth-child(4),
      .print-table-scoring-schema td:nth-child(4) { width: 28%; }
      .print-table-scoring-schema th:nth-child(5),
      .print-table-scoring-schema td:nth-child(5) { width: 7%; }
      .print-table-scoring-schema th:nth-child(6),
      .print-table-scoring-schema td:nth-child(6) { width: 36%; }
      .print-table-rubric-lines th:nth-child(1),
      .print-table-rubric-lines td:nth-child(1) { width: 4%; }
      .print-table-rubric-lines th:nth-child(2),
      .print-table-rubric-lines td:nth-child(2) { width: 11%; }
      .print-table-rubric-lines th:nth-child(3),
      .print-table-rubric-lines td:nth-child(3) { width: 7%; }
      .print-table-rubric-lines th:nth-child(4),
      .print-table-rubric-lines td:nth-child(4) { width: 78%; }
      .print-table-package-inventory th, .print-table-package-inventory td {
        font-size: 6.7pt !important;
        padding: 3.5pt 3pt !important;
      }
      .print-table-package-inventory th:nth-child(1),
      .print-table-package-inventory td:nth-child(1) { width: 7%; }
      .print-table-package-inventory th:nth-child(2),
      .print-table-package-inventory td:nth-child(2) { width: 6%; }
      .print-table-package-inventory th:nth-child(3),
      .print-table-package-inventory td:nth-child(3) { width: 10%; }
      .print-table-package-inventory th:nth-child(4),
      .print-table-package-inventory td:nth-child(4),
      .print-table-package-inventory th:nth-child(5),
      .print-table-package-inventory td:nth-child(5),
      .print-table-package-inventory th:nth-child(6),
      .print-table-package-inventory td:nth-child(6),
      .print-table-package-inventory th:nth-child(8),
      .print-table-package-inventory td:nth-child(8),
      .print-table-package-inventory th:nth-child(9),
      .print-table-package-inventory td:nth-child(9) { width: 8%; }
      .print-table-package-inventory th:nth-child(7),
      .print-table-package-inventory td:nth-child(7) { width: 15%; }
      .print-table-package-inventory th:nth-child(10),
      .print-table-package-inventory td:nth-child(10) { width: 14%; }
      svg { max-width: 100% !important; height: auto !important; }
      a { color: inherit !important; text-decoration: none !important; }
    `;
    document.head.appendChild(printStyle);

    document.body.replaceChildren(fallback);
    document.title = "Cohort 4 A8 Scores — Provenance & Parameter Audit";
    return { rowCounts, tableCount: renderedTables.length };
  }, artifact);

  await page.emulateMedia({ media: "print" });
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
  });
  await fs.writeFile(printHtmlPath, await page.content(), "utf8");
  await page.pdf({
    path: pdfPath,
    format: "Letter",
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  });

  const pdfStats = await fs.stat(pdfPath);
  process.stdout.write(
    `${JSON.stringify({ ...inspection, pdfPath, printHtmlPath, bytes: pdfStats.size }, null, 2)}\n`,
  );
} finally {
  await browser.close();
}
