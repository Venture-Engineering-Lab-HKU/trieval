import fs from "node:fs";
import path from "node:path";

const reportDirectory = path.dirname(new URL(import.meta.url).pathname);
const repositoryRoot = path.resolve(reportDirectory, "../../..");
const sourceRelative =
  "data/exports/team-composition-codex-full-2026-08-11/final/a8-team-composition-final.json";
const sourcePath = path.join(repositoryRoot, sourceRelative);
const outputPath = path.join(reportDirectory, "artifact.json");
const data = JSON.parse(fs.readFileSync(sourcePath, "utf8"));

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const asArray = (value) => (Array.isArray(value) ? value : []);
const nullableCount = (value) => (Number.isInteger(value) ? value : null);
const compactList = (values) => (values.length ? values.join("; ") : "—");
const personLabel = (person) => {
  const title = person.title_as_printed || "title not printed";
  return `${person.name_as_printed} — ${title}`;
};
const normalizedName = (value) =>
  String(value || "")
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}]+/gu, "");

assert(data.status === "completed", "Experiment status is not completed.");
assert(data.completedTasks === 157, `Expected 157 completed tasks; found ${data.completedTasks}.`);
assert(data.failedTasks === 0, `Expected zero failed tasks; found ${data.failedTasks}.`);
assert(asArray(data.tasks).length === 157, `Expected 157 task rows; found ${asArray(data.tasks).length}.`);
assert(new Set(data.tasks.map((task) => task.documentName)).size === 157, "Deck names are not unique.");

for (const task of data.tasks) {
  assert(task.status === "completed", `${task.documentName} is not complete.`);
  const result = task.result;
  assert(result && typeof result === "object", `${task.documentName} has no result.`);
  assert(result.all_pages_reviewed === true, `${task.documentName} did not confirm every page.`);
  assert(result.source_pages_reviewed > 0, `${task.documentName} has an invalid page count.`);
  const team = asArray(result.team_members);
  const advisors = asArray(result.advisors);
  assert(
    new Set(team.map((person) => normalizedName(person.name_as_printed))).size === team.length,
    `${task.documentName} contains duplicate team names.`,
  );
  assert(
    new Set(advisors.map((person) => normalizedName(person.name_as_printed))).size === advisors.length,
    `${task.documentName} contains duplicate advisor names.`,
  );
  if (result.team_page_status === "present") {
    assert(result.team_page_numbers.length > 0 && team.length > 0, `${task.documentName} has an empty present team page.`);
    assert(result.total_team_member_count === team.length, `${task.documentName} team total does not reconcile.`);
    assert(
      result.founding_team_count === team.filter((person) => person.founding_team_member).length,
      `${task.documentName} founding count does not reconcile.`,
    );
    assert(
      result.c_suite_count === team.filter((person) => person.c_suite_title !== null).length,
      `${task.documentName} C-suite count does not reconcile.`,
    );
    assert(
      result.female_presenting_team_member_count ===
        team.filter((person) => person.female_presentation === "yes").length,
      `${task.documentName} female-presentation count does not reconcile.`,
    );
  } else {
    assert(result.total_team_member_count === null, `${task.documentName} uses a numeric non-present team count.`);
    assert(result.founding_team_count === null, `${task.documentName} uses a numeric non-present founder count.`);
    assert(result.c_suite_count === null, `${task.documentName} uses a numeric non-present C-suite count.`);
    assert(
      result.female_presenting_team_member_count === null,
      `${task.documentName} uses a numeric non-present female-presentation count.`,
    );
  }
  if (result.advisor_page_status === "present") {
    assert(result.advisor_page_numbers.length > 0 && advisors.length > 0, `${task.documentName} has an empty present advisor page.`);
    assert(result.advisor_count === advisors.length, `${task.documentName} advisor count does not reconcile.`);
  } else {
    assert(result.advisor_count === null, `${task.documentName} uses a numeric non-present advisor count.`);
  }
  assert(
    advisors.every((person) => person.c_suite_title === null && person.founding_team_member === false),
    `${task.documentName} promotes an advisor into the startup team or C-suite.`,
  );
  for (const person of [...team, ...advisors]) {
    assert(
      Number.isInteger(person.page_number) &&
        person.page_number >= 1 &&
        person.page_number <= result.source_pages_reviewed,
      `${task.documentName} has invalid person page evidence.`,
    );
  }
}

const countBy = (field) =>
  Object.fromEntries(
    [...new Set(data.tasks.map((task) => task.result[field]))]
      .sort()
      .map((value) => [value, data.tasks.filter((task) => task.result[field] === value).length]),
  );
const teamStatus = countBy("team_page_status");
const advisorStatus = countBy("advisor_page_status");
const confidence = countBy("confidence");
const agreement = Object.fromEntries(
  [...new Set(data.tasks.map((task) => task.result.verification.agreement))]
    .sort()
    .map((value) => [value, data.tasks.filter((task) => task.result.verification.agreement === value).length]),
);
const reviewTasks = data.tasks.filter((task) => task.result.requires_human_review === true);
const totals = data.tasks.reduce(
  (sum, task) => {
    sum.team += task.result.total_team_member_count || 0;
    sum.founding += task.result.founding_team_count || 0;
    sum.cSuite += task.result.c_suite_count || 0;
    sum.advisors += task.result.advisor_count || 0;
    sum.female += task.result.female_presenting_team_member_count || 0;
    return sum;
  },
  { team: 0, founding: 0, cSuite: 0, advisors: 0, female: 0 },
);

const priorityFor = (result) => {
  if (result.team_page_status === "uncertain" || result.advisor_page_status === "uncertain" || result.confidence === "low") {
    return "1 — Uncertain visual evidence";
  }
  if (result.review_reasons.some((reason) => /could not bind|duplicate/i.test(reason))) {
    return "2 — Roster normalization";
  }
  return "3 — Independent-pass disagreement";
};

const summaryRow = (task) => {
  const result = task.result;
  const team = asArray(result.team_members);
  const advisors = asArray(result.advisors);
  const founders = team.filter((person) => person.founding_team_member);
  const cSuite = team.filter((person) => person.c_suite_title !== null);
  const female = team.filter((person) => person.female_presentation === "yes");
  return {
    document: task.documentName,
    team_status: result.team_page_status,
    team_pages: compactList(asArray(result.team_page_numbers).map(String)),
    team_count: nullableCount(result.total_team_member_count),
    founding_count: nullableCount(result.founding_team_count),
    founders: compactList(founders.map(personLabel)),
    c_suite_count: nullableCount(result.c_suite_count),
    c_suite: compactList(cSuite.map((person) => `${person.name_as_printed} — ${person.c_suite_title}; printed: ${person.title_as_printed || "title not printed"}`)),
    female_presenting_count: nullableCount(result.female_presenting_team_member_count),
    female_presenting: compactList(female.map(personLabel)),
    advisor_status: result.advisor_page_status,
    advisor_pages: compactList(asArray(result.advisor_page_numbers).map(String)),
    advisor_count: nullableCount(result.advisor_count),
    advisors: compactList(advisors.map(personLabel)),
    confidence: result.confidence,
    verification: result.verification.agreement,
    review_required: result.requires_human_review ? "Yes" : "No",
    review_reasons: compactList(asArray(result.review_reasons)),
    notes: result.notes || "—",
  };
};

const reviewQueue = reviewTasks.map((task) => ({
  priority: priorityFor(task.result),
  ...summaryRow(task),
}));
const reviewPeople = reviewTasks.flatMap((task) => {
  const result = task.result;
  return [
    ...asArray(result.team_members).map((person) => ({
      document: task.documentName,
      person_type: "Team",
      name: person.name_as_printed,
      printed_title: person.title_as_printed || "—",
      category: person.category,
      founding_team_member: person.founding_team_member ? "Yes" : "No",
      c_suite_title: person.c_suite_title || "—",
      female_presentation: person.female_presentation,
      page: person.page_number,
      evidence: person.evidence,
      classification_reason: person.classification_reason,
    })),
    ...asArray(result.advisors).map((person) => ({
      document: task.documentName,
      person_type: "Advisor",
      name: person.name_as_printed,
      printed_title: person.title_as_printed || "—",
      category: person.category,
      founding_team_member: "No",
      c_suite_title: "—",
      female_presentation: person.female_presentation,
      page: person.page_number,
      evidence: person.evidence,
      classification_reason: person.classification_reason,
    })),
  ];
});
const allResults = data.tasks.map(summaryRow);
const statusRows = [
  { area: "Team page", status: "Present", decks: teamStatus.present || 0 },
  { area: "Team page", status: "Absent after complete visual review", decks: teamStatus.absent || 0 },
  { area: "Team page", status: "Uncertain", decks: teamStatus.uncertain || 0 },
  { area: "Advisor page", status: "Present", decks: advisorStatus.present || 0 },
  { area: "Advisor page", status: "Absent after complete visual review", decks: advisorStatus.absent || 0 },
  { area: "Advisor page", status: "Uncertain", decks: advisorStatus.uncertain || 0 },
  { area: "Verification", status: "Independent passes matched exactly", decks: agreement["independent-exact-match"] || 0 },
  { area: "Verification", status: "Third-pass adjudication used", decks: agreement["adjudicated-disagreement"] || 0 },
  { area: "Confidence", status: "High", decks: confidence.high || 0 },
  { area: "Confidence", status: "Medium", decks: confidence.medium || 0 },
  { area: "Confidence", status: "Low", decks: confidence.low || 0 },
];
const pageStatusChart = statusRows
  .filter((row) => row.area === "Team page" || row.area === "Advisor page")
  .map((row) => ({
    outcome: `${row.area} — ${row.status}`,
    area: row.area,
    status: row.status,
    decks: row.decks,
    corpus_size: 157,
  }));

const source = {
  id: "a8-visual-audit",
  label: "Final 157-deck A8 Codex visual team-composition audit",
  path: sourceRelative,
  query: {
    engine: "duckdb",
    language: "sql",
    sql: `SELECT task.documentName AS document_name, task.status, task.result FROM read_json_auto('${sourceRelative}') AS audit, UNNEST(audit.tasks) AS u(task) ORDER BY task.documentName`,
    description: "Loads the final Trieval Desktop JSON export, enforces cross-field and person-level invariants, and prepares the exact review and complete-corpus tables.",
    tables_used: [sourceRelative],
    filters: [
      "Population: every locally available A8 PDF in the downloaded 162-team corpus (157 PDFs).",
      "Each deck received two independent complete-page Codex visual passes; a third fresh pass adjudicated structured disagreements.",
      "Manual-review queue includes only tasks with requires_human_review=true.",
      "No prior OCR/machine extraction was supplied as an answer or used as a fallback.",
    ],
    metric_definitions: [
      "Team count: distinct people listed on explicit startup team/founder/management/leadership pages, excluding advisor-only cards.",
      "Founding-team count: team members with explicit Founder/Co-Founder evidence or placement under a Founding Team/Founders heading.",
      "C-suite count: startup team members with an explicit Chief … Officer title or C-suite acronym; external titles in advisor biographies are excluded.",
      "Female-presenting count: observational deck presentation only, based on visible presentation, printed honorific, or explicit self-description; it is not a claim about gender identity.",
      "Absent or uncertain team evidence retains null counts and is never converted to a numeric zero.",
    ],
  },
};

const tableColumns = [
  { field: "document", label: "Deck", type: "text" },
  { field: "team_status", label: "Team page", type: "text" },
  { field: "team_pages", label: "Team pages", type: "text" },
  { field: "team_count", label: "Team", type: "number" },
  { field: "founding_count", label: "Founding", type: "number" },
  { field: "founders", label: "Founders and printed titles", type: "text" },
  { field: "c_suite_count", label: "C-suite", type: "number" },
  { field: "c_suite", label: "C-suite names and titles", type: "text" },
  { field: "female_presenting_count", label: "Female-presenting", type: "number" },
  { field: "female_presenting", label: "Female-presenting names and titles", type: "text" },
  { field: "advisor_status", label: "Advisor page", type: "text" },
  { field: "advisor_pages", label: "Advisor pages", type: "text" },
  { field: "advisor_count", label: "Advisors", type: "number" },
  { field: "advisors", label: "Advisor names and printed titles", type: "text" },
  { field: "confidence", label: "Confidence", type: "text" },
  { field: "verification", label: "Verification", type: "text" },
  { field: "review_required", label: "Review", type: "text" },
  { field: "review_reasons", label: "Review reasons", type: "text" },
];

const generatedAt = new Date().toISOString();
const artifact = {
  surface: "report",
  manifest: {
    surface: "report",
    version: 1,
    title: "A8 pitch-deck team composition audit",
    description: "Complete visual-Codex extraction for all 157 available A8 PDFs, with a focused manual-review queue. A compact status chart provides corpus context; exact deck and person evidence remains in lookup tables.",
    generatedAt,
    sources: [source],
    blocks: [
      { id: "title", type: "markdown", layout: "full", body: "# A8 pitch-deck team composition audit" },
      {
        id: "executive-summary",
        type: "markdown",
        layout: "full",
        sourceId: "a8-visual-audit",
        body: `## Executive Summary\n\n- **All 157 available A8 PDFs were processed successfully.** Every PDF completed with zero failed tasks; each deck was read from every rendered page image in two independent Codex threads.\n- **Team pages were found in ${teamStatus.present || 0} decks.** ${(teamStatus.absent || 0)} decks had no team page after complete visual review and ${(teamStatus.uncertain || 0)} had a visible but unreadable roster; their team counts remain null rather than false zeroes.\n- **The audit identified ${totals.team} team members, ${totals.founding} founding-team members, ${totals.cSuite} C-suite members, ${totals.advisors} advisors, and ${totals.female} female-presenting team members.** Advisor-only people are excluded from startup team, founder, and C-suite counts.\n- **${reviewTasks.length} decks require manual confirmation.** ${(agreement["adjudicated-disagreement"] || 0)} needed a third visual adjudication because the two independent passes disagreed; the queue below puts uncertain visual evidence first.`,
      },
      { id: "metrics", type: "metric-strip", layout: "full", cardIds: ["audited", "team-pages", "exact-match", "adjudicated", "manual-review"] },
      {
        id: "coverage-heading",
        type: "markdown",
        layout: "full",
        sourceId: "a8-visual-audit",
        body: "## The visual audit covered the complete available A8 corpus\n\nThe status table separates a missing page from uncertain visual evidence. This distinction is critical: absence and uncertainty carry null counts, so they cannot be misread as a verified zero-person team.",
      },
      { id: "page-status-chart-block", type: "chart", layout: "full", chartId: "page-status-chart" },
      { id: "status-table-block", type: "table", layout: "full", tableId: "status-table" },
      {
        id: "review-heading",
        type: "markdown",
        layout: "full",
        sourceId: "a8-visual-audit",
        body: `## Review these ${reviewTasks.length} decks before treating the roster as final\n\nStart with priority 1, then priority 2. Priority 3 means the final value was produced by a third independent visual pass after the first two disagreed. Use the named PDF and cited page numbers; the full source folder is \`data/interim/a5-a8/team-page-coding-2026-08/all-157-a8-pdfs\`.`,
      },
      { id: "review-table-block", type: "table", layout: "full", tableId: "review-table" },
      {
        id: "people-heading",
        type: "markdown",
        layout: "full",
        body: "## Person-level evidence makes each flagged roster auditable\n\nThis table preserves the printed name, printed title, page number, evidence transcription, founder/C-suite classification, and observational female-presentation code for every team member and advisor in the review queue.",
      },
      { id: "people-table-block", type: "table", layout: "full", tableId: "people-table" },
      {
        id: "complete-heading",
        type: "markdown",
        layout: "full",
        sourceId: "a8-visual-audit",
        body: "## The complete 157-deck result remains available for exact lookup\n\nThe table below contains every A8 deck, including the 87 that do not require manual review. Numeric counts are shown only when the corresponding page and named roster were confirmed.",
      },
      { id: "complete-table-block", type: "table", layout: "full", tableId: "complete-table" },
      {
        id: "next-steps",
        type: "markdown",
        layout: "full",
        body: "## Recommended next steps\n\n1. Review priority 1 and 2 cases first using the cited PDF pages.\n2. For each correction, record the final person roster—not only a replacement count—so team, founder, C-suite, advisor, and female-presentation totals continue to reconcile.\n3. Treat priority 3 adjudicated values as provisional until manually checked if they will be used in formal analysis.\n4. Keep the earlier OCR/text-page workbook archived as invalid for team-composition conclusions; do not merge its zeroes into this result.",
      },
      {
        id: "further-questions",
        type: "markdown",
        layout: "full",
        body: "## Further questions\n\n- Should people shown without a readable name be counted as anonymous team members, or should the reported total remain unknown?\n- Should female-presentation coding remain observational, or should that field be removed unless the deck includes an explicit self-description?\n- After manual review, which adjudicated differences were substantive roster errors versus harmless title formatting differences?",
      },
      {
        id: "caveats",
        type: "markdown",
        layout: "full",
        sourceId: "a8-visual-audit",
        body: "## Caveats and assumptions\n\nThe corpus contains 157 locally available A8 PDFs rather than 162; the remaining teams did not have an A8 PDF in the downloaded source set. Female-presentation is an observational slide code, not gender identity. A person is a founder or startup C-suite member only when the deck supplies explicit supporting evidence. Advisor biographies mentioning executive roles at other organizations do not make that advisor part of the startup C-suite. All counts are snapshots of what the deck presents, not verified current employment rosters.",
      },
    ],
    cards: [
      { id: "audited", dataset: "headline", description: "Every locally available A8 PDF completed the visual audit.", sourceId: "a8-visual-audit", metrics: [{ label: "A8 PDFs completed", field: "completed", format: "number" }, { label: "Failed", field: "failed", format: "number" }] },
      { id: "team-pages", dataset: "headline", description: "Decks with an explicit team, founder, management, or leadership page and a named roster.", sourceId: "a8-visual-audit", metrics: [{ label: "Team pages present", field: "team_present", format: "number" }] },
      { id: "exact-match", dataset: "headline", description: "Decks whose two independent visual passes matched on the structured roster fields.", sourceId: "a8-visual-audit", metrics: [{ label: "Exact two-pass matches", field: "exact_match", format: "number" }] },
      { id: "adjudicated", dataset: "headline", description: "Decks for which a third fresh visual pass resolved a structured disagreement.", sourceId: "a8-visual-audit", metrics: [{ label: "Third-pass adjudications", field: "adjudicated", format: "number" }] },
      { id: "manual-review", dataset: "headline", description: "Decks retained for human confirmation because of disagreement or uncertain visual evidence.", sourceId: "a8-visual-audit", metrics: [{ label: "Manual-review queue", field: "review_required", format: "number" }] },
    ],
    charts: [
      {
        id: "page-status-chart",
        title: "Team and advisor page outcomes",
        subtitle: "All 157 A8 PDFs; team-page and advisor-page classifications are separate",
        type: "horizontalBar",
        intent: "comparison",
        question: "How many decks were classified as present, absent, or uncertain for team and advisor pages?",
        rationale: "Horizontal bars keep the six long outcome labels readable while showing the large difference between team-page and advisor-page coverage.",
        dataset: "page_status_chart",
        sourceId: "a8-visual-audit",
        encodings: {
          x: { field: "outcome", type: "ordinal", label: "Page outcome" },
          y: { field: "decks", type: "quantitative", label: "Decks", format: "number" },
          tooltip: [
            { field: "area", type: "nominal", label: "Audit area" },
            { field: "status", type: "nominal", label: "Status" },
            { field: "decks", type: "quantitative", label: "Decks", format: "number" },
            { field: "corpus_size", type: "quantitative", label: "Corpus size", format: "number" },
          ],
        },
        valueFormat: "number",
        layout: "full",
      },
    ],
    tables: [
      {
        id: "status-table",
        title: "Audit status and verification coverage",
        subtitle: "All 157 A8 PDFs; exact counts by page status, agreement path, and confidence",
        dataset: "status_rows",
        sourceId: "a8-visual-audit",
        layout: "full",
        density: "spacious",
        defaultSort: { field: "area", direction: "asc" },
        columns: [
          { field: "area", label: "Audit area", type: "text" },
          { field: "status", label: "Status", type: "text" },
          { field: "decks", label: "Decks", type: "number" },
        ],
      },
      {
        id: "review-table",
        title: "Manual-review queue",
        subtitle: `${reviewTasks.length} flagged decks; priority 1 contains uncertain evidence and low-confidence results`,
        dataset: "review_queue",
        sourceId: "a8-visual-audit",
        layout: "full",
        density: "dense",
        defaultSort: { field: "priority", direction: "asc" },
        columns: [{ field: "priority", label: "Priority", type: "text" }, ...tableColumns],
      },
      {
        id: "people-table",
        title: "Person-level evidence for flagged decks",
        subtitle: `${reviewPeople.length} team-member and advisor records from the ${reviewTasks.length}-deck manual-review queue`,
        dataset: "review_people",
        sourceId: "a8-visual-audit",
        layout: "full",
        density: "dense",
        defaultSort: { field: "document", direction: "asc" },
        columns: [
          { field: "document", label: "Deck", type: "text" },
          { field: "person_type", label: "Type", type: "text" },
          { field: "name", label: "Printed name", type: "text" },
          { field: "printed_title", label: "Printed title", type: "text" },
          { field: "category", label: "Category", type: "text" },
          { field: "founding_team_member", label: "Founding team", type: "text" },
          { field: "c_suite_title", label: "C-suite title", type: "text" },
          { field: "female_presentation", label: "Female presentation", type: "text" },
          { field: "page", label: "Page", type: "number" },
          { field: "evidence", label: "Printed evidence", type: "text" },
          { field: "classification_reason", label: "Classification reason", type: "text" },
        ],
      },
      {
        id: "complete-table",
        title: "Complete A8 team-composition results",
        subtitle: "All 157 available A8 PDFs; null counts indicate absent or uncertain page evidence, never a zero-person team",
        dataset: "all_results",
        sourceId: "a8-visual-audit",
        layout: "full",
        density: "dense",
        defaultSort: { field: "document", direction: "asc" },
        columns: tableColumns,
      },
    ],
  },
  snapshot: {
    version: 1,
    status: "ready",
    generatedAt,
    datasets: {
      headline: [{
        completed: data.completedTasks,
        failed: data.failedTasks,
        team_present: teamStatus.present || 0,
        exact_match: agreement["independent-exact-match"] || 0,
        adjudicated: agreement["adjudicated-disagreement"] || 0,
        review_required: reviewTasks.length,
      }],
      page_status_chart: pageStatusChart,
      status_rows: statusRows,
      review_queue: reviewQueue,
      review_people: reviewPeople,
      all_results: allResults,
    },
  },
  sources: [source],
};

fs.writeFileSync(outputPath, `${JSON.stringify(artifact, null, 2)}\n`);
process.stdout.write(
  `${JSON.stringify({
    outputPath,
    completed: data.completedTasks,
    failed: data.failedTasks,
    reviewRequired: reviewTasks.length,
    reviewPeople: reviewPeople.length,
    totals,
  })}\n`,
);
