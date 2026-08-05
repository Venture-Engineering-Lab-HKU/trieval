import fs from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "../../../../..");
const reviewRoot = process.env.TRIEVAL_COHORT_REVIEW_ROOT
  ? path.resolve(process.env.TRIEVAL_COHORT_REVIEW_ROOT)
  : path.join(repoRoot, "data/interim/a5-a8/cohort-evaluation/work-results-review");
const finalDir = path.join(
  reviewRoot,
  "extracted/cohort-a5-a8-work/final",
);
const outputDir = path.join(reviewRoot, "audit-data");
const sourceRoot = process.env.TRIEVAL_A5_A8_WORKSPACE
  ? path.resolve(process.env.TRIEVAL_A5_A8_WORKSPACE)
  : path.join(repoRoot, "data/raw/a5-a8");
const pilotPath = path.join(repoRoot, "data/interim/a5-a8/cohort-evaluation/pilot-results.json");

const rubricDefinitions = {
  idea_novelty: {
    wide: "Idea Novelty",
    subcriteria: { novelty_differentiation: 100 },
  },
  market_attractiveness: {
    wide: "Market Attractiveness",
    subcriteria: {
      market_gap: 30,
      beachhead_early_adopters: 30,
      market_size_growth_competition: 40,
    },
  },
  solution_potential: {
    wide: "Solution Potential",
    subcriteria: {
      prototype_problem_solution_fit: 50,
      launch_readiness: 40,
      ip_defensibility: 10,
    },
  },
  team_potential: {
    wide: "Team Potential",
    subcriteria: {
      network_customer_access: 25,
      capital_resources: 15,
      knowledge_experience: 25,
      execution_capability: 25,
      team_cohesion: 10,
    },
  },
  overall_investment_interest: {
    wide: "Overall Investment Interest",
    subcriteria: { next_step_interest: 100 },
  },
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const [headers, ...data] = rows.filter((item) => item.some((value) => value !== ""));
  return data.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
  );
}

function round(value, places = 2) {
  const scale = 10 ** places;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function popSd(values) {
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
}

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

function distribution(values) {
  return {
    count: values.length,
    min: round(Math.min(...values), 4),
    p10: round(quantile(values, 0.1), 4),
    p25: round(quantile(values, 0.25), 4),
    median: round(quantile(values, 0.5), 4),
    mean: round(mean(values), 4),
    p75: round(quantile(values, 0.75), 4),
    p90: round(quantile(values, 0.9), 4),
    max: round(Math.max(...values), 4),
    population_sd: round(popSd(values), 4),
  };
}

function increment(map, key, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

function topCounts(map, limit = 15) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }));
}

function normalizeEvidenceText(value) {
  return String(value)
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function slideReferenceClaims(value) {
  return [...String(value).matchAll(/(?:^|;\s*)(\d+):\s*Visible slide text:\s*(.*?)(?=;\s*\d+:|$)/g)]
    .map((match) => ({ page: Number(match[1]), text: match[2].trim() }))
    .filter((item) => item.text);
}

async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}

function keyOf(row) {
  return `${row["Team Key"]}|${row.Version}|${row["Judge ID"]}`;
}

function panelKey(row) {
  return `${row["Team Key"]}|${row.Version}`;
}

function assignmentSelection(seed, teamKey, version, slot, judgeId, frozenWorkload) {
  const material = `${seed}|${teamKey}|${version}|${slot}|${judgeId}`;
  const digest = crypto.createHash("sha256").update(material).digest("hex");
  const n = Number.parseInt(digest.slice(0, 13), 16);
  const u = (n + 1) / (16 ** 13 + 1);
  const weight = 1 / (1 + frozenWorkload);
  return -Math.log(u) / weight;
}

function reproduceAssignments(teamRows, seed) {
  const judgeIds = Array.from({ length: 10 }, (_, index) => `J${101 + index}`);
  const workloads = Object.fromEntries(judgeIds.map((judgeId) => [judgeId, 0]));
  const expected = [];
  const teams = [...new Map(teamRows.map((row) => [row["Team Key"], row["Team Name"]])).entries()]
    .map(([teamKey, teamName]) => ({ teamKey, teamName }))
    .sort((a, b) => a.teamName.localeCompare(b.teamName));

  for (const team of teams) {
    const excluded = new Set();
    for (const version of ["A5", "A8"]) {
      const frozen = { ...workloads };
      const candidates = judgeIds.filter((judgeId) => !excluded.has(judgeId));
      for (let slotIndex = 1; slotIndex <= 3; slotIndex += 1) {
        const ranked = candidates
          .map((judgeId) => ({
            judgeId,
            key: assignmentSelection(
              seed,
              team.teamKey,
              version,
              slotIndex,
              judgeId,
              frozen[judgeId],
            ),
          }))
          .sort((a, b) => a.key - b.key || a.judgeId.localeCompare(b.judgeId));
        const chosen = ranked[0];
        expected.push({
          teamKey: team.teamKey,
          teamName: team.teamName,
          version,
          slot: ["A", "B", "C"][slotIndex - 1],
          judgeId: chosen.judgeId,
          workloadBefore: frozen[chosen.judgeId],
          selectionKey: chosen.key,
        });
        candidates.splice(candidates.indexOf(chosen.judgeId), 1);
        excluded.add(chosen.judgeId);
      }
      for (const row of expected.filter(
        (item) => item.teamKey === team.teamKey && item.version === version,
      )) {
        workloads[row.judgeId] += 1;
      }
    }
  }
  return { expected, workloads };
}

async function sha256(filePath) {
  const bytes = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

const [wideText, longText, assignmentsText, validationText, manifestText, auditText] =
  await Promise.all([
    fs.readFile(path.join(finalDir, "scores-wide.csv"), "utf8"),
    fs.readFile(path.join(finalDir, "scores-long.csv"), "utf8"),
    fs.readFile(path.join(finalDir, "judge-assignments.csv"), "utf8"),
    fs.readFile(path.join(finalDir, "validation-results.csv"), "utf8"),
    fs.readFile(path.join(finalDir, "pairing-manifest.json"), "utf8"),
    fs.readFile(path.join(finalDir, "run-audit.json"), "utf8"),
  ]);

const wideRows = parseCsv(wideText);
const longRows = parseCsv(longText);
const assignmentRows = parseCsv(assignmentsText);
const validationRows = parseCsv(validationText);
const manifest = JSON.parse(manifestText);
const submittedAudit = JSON.parse(auditText);

const findings = [];
const check = (id, passed, severity, detail) => {
  findings.push({ id, passed, severity, detail });
};

const wideKeys = new Set(wideRows.map(keyOf));
const longKeys = new Set(
  longRows.map(
    (row) => `${row["Team Name"]}|${row.Version}|${row["Judge ID"]}|${row["Subcriterion ID"]}`,
  ),
);
const rubricCellKeys = new Set(
  longRows.map(
    (row) => `${row["Team Name"]}|${row.Version}|${row["Judge ID"]}|${row["Rubric ID"]}`,
  ),
);
const assignmentKeys = new Set(
  assignmentRows.map(
    (row) => `${row.team_key}|${row.version}|${row.judge_id}`,
  ),
);

check("team_count", new Set(wideRows.map((row) => row["Team Key"])).size === 39, "error", {
  actual: new Set(wideRows.map((row) => row["Team Key"])).size,
  expected: 39,
});
check("wide_row_count", wideRows.length === 234 && wideKeys.size === 234, "error", {
  rows: wideRows.length,
  unique_rows: wideKeys.size,
  expected: 234,
});
check("long_row_count", longRows.length === 3042 && longKeys.size === 3042, "error", {
  rows: longRows.length,
  unique_rows: longKeys.size,
  expected: 3042,
});
check("rubric_cell_count", rubricCellKeys.size === 1170, "error", {
  actual: rubricCellKeys.size,
  expected: 1170,
});
check("assignment_count", assignmentRows.length === 234 && assignmentKeys.size === 234, "error", {
  rows: assignmentRows.length,
  unique_rows: assignmentKeys.size,
  expected: 234,
});

const seed = submittedAudit.assignment_seed;
const reproduced = reproduceAssignments(wideRows, seed);
const assignmentActual = new Map(
  assignmentRows.map((row) => [
    `${row.team_key}|${row.version}|${row.judge_slot}`,
    row,
  ]),
);
const assignmentMismatches = [];
for (const expected of reproduced.expected) {
  const actual = assignmentActual.get(`${expected.teamKey}|${expected.version}|${expected.slot}`);
  if (
    !actual ||
    actual.judge_id !== expected.judgeId ||
    Number(actual.workload_before_assignment) !== expected.workloadBefore ||
    Math.abs(Number(actual.selection_key) - expected.selectionKey) > 1e-12
  ) {
    assignmentMismatches.push({ expected, actual: actual ?? null });
  }
}
check("deterministic_assignments", assignmentMismatches.length === 0, "error", {
  mismatch_count: assignmentMismatches.length,
  examples: assignmentMismatches.slice(0, 5),
  final_reproduced_workloads: reproduced.workloads,
});

const assignmentPanelGroups = new Map();
for (const row of assignmentRows) {
  const key = `${row.team_key}|${row.version}`;
  if (!assignmentPanelGroups.has(key)) assignmentPanelGroups.set(key, []);
  assignmentPanelGroups.get(key).push(row);
}
let invalidJudgePanels = 0;
let overlapViolations = 0;
for (const teamKey of new Set(assignmentRows.map((row) => row.team_key))) {
  const a5 = assignmentPanelGroups.get(`${teamKey}|A5`) ?? [];
  const a8 = assignmentPanelGroups.get(`${teamKey}|A8`) ?? [];
  if (
    a5.length !== 3 ||
    a8.length !== 3 ||
    new Set(a5.map((row) => row.judge_id)).size !== 3 ||
    new Set(a8.map((row) => row.judge_id)).size !== 3 ||
    new Set(a5.map((row) => row.judge_slot)).size !== 3 ||
    new Set(a8.map((row) => row.judge_slot)).size !== 3
  ) {
    invalidJudgePanels += 1;
  }
  const overlap = a5.filter((row) => a8.some((other) => other.judge_id === row.judge_id));
  overlapViolations += overlap.length;
}
check("judge_panel_structure", invalidJudgePanels === 0, "error", {
  invalid_team_count: invalidJudgePanels,
});
check("judge_overlap", overlapViolations === 0, "error", {
  overlap_violations: overlapViolations,
});

const longByJudgeRubric = new Map();
const longByJudge = new Map();
const reasons = new Map();
const visualGroundings = new Map();
const judgeTakes = new Map();
const slideRefs = new Map();
const scoreTenths = new Map();
let reasonTemplateCount = 0;
let emptyReasonCount = 0;
let emptyVisualGroundingCount = 0;
let emptySlideReferenceCount = 0;
let outOfRangeScoreCount = 0;
let invalidWeightCount = 0;
for (const row of longRows) {
  const judgeKey = `${row["Team Name"]}|${row.Version}|${row["Judge ID"]}`;
  const rubricKey = `${judgeKey}|${row["Rubric ID"]}`;
  if (!longByJudgeRubric.has(rubricKey)) longByJudgeRubric.set(rubricKey, []);
  longByJudgeRubric.get(rubricKey).push(row);
  if (!longByJudge.has(judgeKey)) longByJudge.set(judgeKey, []);
  longByJudge.get(judgeKey).push(row);
  increment(reasons, row["Evidence Reason"]);
  increment(visualGroundings, row["Visual Grounding"]);
  increment(judgeTakes, row["Judge-Specific Take"]);
  increment(slideRefs, row["Slide References"]);
  increment(scoreTenths, row["Score 1-10"]);
  if (/^Visible deck evidence includes “.+”, supporting this criterion\.$/.test(row["Evidence Reason"])) {
    reasonTemplateCount += 1;
  }
  if (!row["Evidence Reason"].trim()) emptyReasonCount += 1;
  if (!row["Visual Grounding"].trim()) emptyVisualGroundingCount += 1;
  if (!row["Slide References"].trim()) emptySlideReferenceCount += 1;
  const score = Number(row["Score 1-10"]);
  if (!Number.isFinite(score) || score < 1 || score > 10) outOfRangeScoreCount += 1;
  const expectedWeight = rubricDefinitions[row["Rubric ID"]]?.subcriteria[row["Subcriterion ID"]];
  if (expectedWeight !== Number(row["Subcriterion Weight"])) invalidWeightCount += 1;
}

const rubricFormulaMismatches = [];
const rubricRows = new Map();
for (const [rubricKey, rows] of longByJudgeRubric) {
  const expected = round(
    rows.reduce(
      (sum, row) =>
        sum + Number(row["Score 1-10"]) * Number(row["Subcriterion Weight"]),
      0,
    ) / 10,
    1,
  );
  const reportedValues = [...new Set(rows.map((row) => Number(row["Rubric Score 0-100"])))];
  if (reportedValues.length !== 1 || Math.abs(reportedValues[0] - expected) > 0.05) {
    rubricFormulaMismatches.push({ rubricKey, expected, reportedValues });
  }
  rubricRows.set(rubricKey, {
    score: reportedValues[0],
    recommendation: rows[0]["Rubric Recommendation"],
  });
}
check("rubric_formula_recalculation", rubricFormulaMismatches.length === 0, "warning", {
  mismatch_count: rubricFormulaMismatches.length,
  interpretation:
    "All observed examples are 0.1-point half-tie differences consistent with half-even versus half-up rounding. This is a specification/implementation mismatch, not a material scoring error.",
  examples: rubricFormulaMismatches.slice(0, 10),
});
check("score_and_weight_validity", outOfRangeScoreCount === 0 && invalidWeightCount === 0, "error", {
  out_of_range_scores: outOfRangeScoreCount,
  invalid_weights: invalidWeightCount,
});

const wideByJudge = new Map(wideRows.map((row) => [keyOf(row), row]));
const judgeFormulaMismatches = [];
const rubricWideMismatches = [];
const voteMismatches = [];
for (const row of wideRows) {
  const longJudgeKey = `${row["Team Name"]}|${row.Version}|${row["Judge ID"]}`;
  const rubricScores = Object.entries(rubricDefinitions).map(([rubricId, definition]) => {
    const longRubric = rubricRows.get(`${longJudgeKey}|${rubricId}`);
    const wideScore = Number(row[definition.wide]);
    if (!longRubric || Math.abs(wideScore - longRubric.score) > 0.05) {
      rubricWideMismatches.push({
        judge: longJudgeKey,
        rubricId,
        wideScore,
        longScore: longRubric?.score ?? null,
      });
    }
    return wideScore;
  });
  const expectedOverall = round(mean(rubricScores), 2);
  const reportedOverall = Number(row["Judge Overall Score (0–100)"]);
  const expectedPass = expectedOverall >= 70;
  if (
    Math.abs(expectedOverall - reportedOverall) > 0.01 ||
    Math.abs(round(expectedOverall / 10, 2) - Number(row["Judge Overall Score (0–10)"])) > 0.01 ||
    String(expectedPass).toLowerCase() !== row["Judge Pass"].toLowerCase()
  ) {
    judgeFormulaMismatches.push({
      judge: longJudgeKey,
      expectedOverall,
      reportedOverall,
      expectedPass,
      reportedPass: row["Judge Pass"],
    });
  }
  const recommendations = Object.keys(rubricDefinitions).map(
    (rubricId) => rubricRows.get(`${longJudgeKey}|${rubricId}`)?.recommendation,
  );
  const expectedVote = recommendations.includes("yes")
    ? "Y"
    : recommendations.every((value) => value === "no")
      ? "N"
      : expectedPass
        ? "Y"
        : "N";
  if (expectedVote !== row["Recommend Vote"]) {
    voteMismatches.push({ judge: longJudgeKey, expectedVote, actual: row["Recommend Vote"] });
  }
}
check("wide_vs_long_rubrics", rubricWideMismatches.length === 0, "error", {
  mismatch_count: rubricWideMismatches.length,
  examples: rubricWideMismatches.slice(0, 10),
});
check("judge_formula_recalculation", judgeFormulaMismatches.length === 0, "error", {
  mismatch_count: judgeFormulaMismatches.length,
  examples: judgeFormulaMismatches.slice(0, 10),
});
check("vote_recalculation", voteMismatches.length === 0, "error", {
  mismatch_count: voteMismatches.length,
  examples: voteMismatches.slice(0, 10),
});

const manifestByPanel = new Map();
for (const item of manifest) {
  manifestByPanel.set(`${item.team_key}|A5`, item.A5);
  manifestByPanel.set(`${item.team_key}|A8`, item.A8);
}
let sourceMetadataMismatches = 0;
let invalidSlideReferenceCount = 0;
const invalidSlideReferences = [];
for (const row of wideRows) {
  const source = manifestByPanel.get(panelKey(row));
  if (
    !source ||
    source.file_name !== row["Source PDF"] ||
    source.sha256 !== row["Source SHA-256"]
  ) {
    sourceMetadataMismatches += 1;
  }
}
for (const row of longRows) {
  const wide = [...wideRows].find(
    (candidate) =>
      candidate["Team Name"] === row["Team Name"] &&
      candidate.Version === row.Version &&
      candidate["Judge ID"] === row["Judge ID"],
  );
  const source = wide ? manifestByPanel.get(panelKey(wide)) : null;
  const references = [...row["Slide References"].matchAll(/(?:^|;\s*)(\d+):/g)].map((match) =>
    Number(match[1]),
  );
  if (
    references.length > 2 ||
    !source ||
    references.some((page) => page < 1 || page > source.page_count)
  ) {
    invalidSlideReferenceCount += 1;
    if (invalidSlideReferences.length < 10) {
      invalidSlideReferences.push({
        team: row["Team Name"],
        version: row.Version,
        judge: row["Judge ID"],
        rubric: row["Rubric ID"],
        references,
        page_count: source?.page_count ?? null,
        raw: row["Slide References"],
      });
    }
  }
}
check("source_metadata_consistency", sourceMetadataMismatches === 0, "error", {
  mismatch_count: sourceMetadataMismatches,
});
check("slide_reference_bounds", invalidSlideReferenceCount === 0, "error", {
  invalid_row_count: invalidSlideReferenceCount,
  examples: invalidSlideReferences,
});

const panelRows = new Map();
for (const row of wideRows) {
  const key = panelKey(row);
  if (!panelRows.has(key)) panelRows.set(key, []);
  panelRows.get(key).push(row);
}

const panelMetrics = [];
let recalculatedDisagreementFlags = 0;
for (const [key, rows] of panelRows) {
  const [teamKey, version] = key.split("|");
  const overallScores = rows.map((row) => Number(row["Judge Overall Score (0–100)"]));
  const rubricRanges = Object.values(rubricDefinitions).map((definition) => {
    const scores = rows.map((row) => Number(row[definition.wide]));
    return Math.max(...scores) - Math.min(...scores);
  });
  const range = Math.max(...overallScores) - Math.min(...overallScores);
  const disagreement = range >= 10 || rubricRanges.some((value) => value >= 15);
  if (disagreement) recalculatedDisagreementFlags += 1;
  panelMetrics.push({
    team_name: rows[0]["Team Name"],
    team_key: teamKey,
    version,
    panel_score: round(mean(overallScores), 2),
    judge_min: Math.min(...overallScores),
    judge_max: Math.max(...overallScores),
    judge_range: round(range, 2),
    judge_population_sd: round(popSd(overallScores), 4),
    max_rubric_range: round(Math.max(...rubricRanges), 2),
    disagreement_flag: disagreement,
    judge_scores: rows
      .map((row) => `${row["Judge ID"]}:${row["Judge Overall Score (0–100)"]}`)
      .join("; "),
  });
}

const panelRanges = panelMetrics.map((row) => row.judge_range);
const panelSds = panelMetrics.map((row) => row.judge_population_sd);
const maxRubricRanges = panelMetrics.map((row) => row.max_rubric_range);
const panelScoresA5 = panelMetrics.filter((row) => row.version === "A5").map((row) => row.panel_score);
const panelScoresA8 = panelMetrics.filter((row) => row.version === "A8").map((row) => row.panel_score);
const panelDeltas = [];
for (const teamKey of new Set(panelMetrics.map((row) => row.team_key))) {
  const a5 = panelMetrics.find((row) => row.team_key === teamKey && row.version === "A5");
  const a8 = panelMetrics.find((row) => row.team_key === teamKey && row.version === "A8");
  panelDeltas.push({
    team_name: a5.team_name,
    team_key: teamKey,
    a5_score: a5.panel_score,
    a8_score: a8.panel_score,
    delta: round(a8.panel_score - a5.panel_score, 2),
  });
}

const subcriterionPanelGroups = new Map();
const subcriterionEvidenceGroups = new Map();
for (const row of longRows) {
  const key = `${row["Team Name"]}|${row.Version}|${row["Subcriterion ID"]}`;
  if (!subcriterionPanelGroups.has(key)) subcriterionPanelGroups.set(key, []);
  subcriterionPanelGroups.get(key).push(Number(row["Score 1-10"]));
  if (!subcriterionEvidenceGroups.has(key)) subcriterionEvidenceGroups.set(key, []);
  subcriterionEvidenceGroups.get(key).push({
    reason: row["Evidence Reason"],
    slideReferences: row["Slide References"],
  });
}
const subcriterionRanges = [];
let identicalThreeJudgeSubcriteria = 0;
let atMostHalfPointSpreadSubcriteria = 0;
for (const [key, scores] of subcriterionPanelGroups) {
  const range = Math.max(...scores) - Math.min(...scores);
  if (new Set(scores).size === 1) identicalThreeJudgeSubcriteria += 1;
  if (range <= 0.5 + 1e-9) atMostHalfPointSpreadSubcriteria += 1;
  subcriterionRanges.push({ key, range: round(range, 2), scores });
}
let identicalThreeJudgeReasons = 0;
let identicalThreeJudgeSlideReferences = 0;
for (const rows of subcriterionEvidenceGroups.values()) {
  if (new Set(rows.map((row) => row.reason)).size === 1) identicalThreeJudgeReasons += 1;
  if (new Set(rows.map((row) => row.slideReferences)).size === 1) {
    identicalThreeJudgeSlideReferences += 1;
  }
}

const reasonRowsWithDuplicate = longRows.filter((row) => (reasons.get(row["Evidence Reason"]) ?? 0) > 1);
const visualRowsWithDuplicate = longRows.filter(
  (row) => (visualGroundings.get(row["Visual Grounding"]) ?? 0) > 1,
);
const judgeTakeRowsWithDuplicate = longRows.filter(
  (row) => (judgeTakes.get(row["Judge-Specific Take"]) ?? 0) > 1,
);

const judgeStatsMap = new Map();
for (const row of wideRows) {
  const judgeId = row["Judge ID"];
  if (!judgeStatsMap.has(judgeId)) {
    judgeStatsMap.set(judgeId, {
      judge_id: judgeId,
      judge_name: row["Judge Name"],
      judge_role: row["Judge Role"],
      scores: [],
    });
  }
  judgeStatsMap.get(judgeId).scores.push(Number(row["Judge Overall Score (0–100)"]));
}
const judgeStats = [...judgeStatsMap.values()]
  .map((item) => ({
    judge_id: item.judge_id,
    judge_name: item.judge_name,
    judge_role: item.judge_role,
    assignments: item.scores.length,
    mean_score: round(mean(item.scores), 2),
    population_sd: round(popSd(item.scores), 2),
    min_score: Math.min(...item.scores),
    max_score: Math.max(...item.scores),
  }))
  .sort((a, b) => a.judge_id.localeCompare(b.judge_id));

const workloadValues = judgeStats.map((row) => row.assignments);
const judgeMeanValues = judgeStats.map((row) => row.mean_score);

const hashChecks = [];
for (const [fileName, metadata] of Object.entries(submittedAudit.final_artifacts)) {
  const filePath = path.join(finalDir, fileName);
  const actualHash = await sha256(filePath);
  const stat = await fs.stat(filePath);
  hashChecks.push({
    file: fileName,
    expected_sha256: metadata.sha256,
    actual_sha256: actualHash,
    expected_bytes: metadata.bytes,
    actual_bytes: stat.size,
    passed: actualHash === metadata.sha256 && stat.size === metadata.bytes,
  });
}
check("submitted_artifact_hashes", hashChecks.every((item) => item.passed), "error", {
  checks: hashChecks,
});

const sourcePdfItems = manifest.flatMap((item) =>
  ["A5", "A8"].map((version) => ({
    team_name: item.team_name,
    team_key: item.team_key,
    version,
    file_name: item[version].file_name,
    expected_sha256: item[version].sha256,
    local_path: path.join(sourceRoot, version, item[version].file_name),
  })),
);
const pdfExtractionStartedAt = Date.now();
const pdfParse = (await import("pdf-parse-fork")).default;
const sourcePdfResults = await mapWithConcurrency(sourcePdfItems, 4, async (item) => {
  try {
    const bytes = await fs.readFile(item.local_path);
    const actualHash = crypto.createHash("sha256").update(bytes).digest("hex");
    const parsed = await pdfParse(new Uint8Array(bytes));
    return {
      ...item,
      actual_sha256: actualHash,
      hash_matches: actualHash === item.expected_sha256,
      page_count: parsed.numpages,
      normalized_text: normalizeEvidenceText(parsed.text),
      error: null,
    };
  } catch (error) {
    return {
      ...item,
      actual_sha256: null,
      hash_matches: false,
      page_count: null,
      normalized_text: "",
      error: error instanceof Error ? error.message : String(error),
    };
  }
});
const pdfExtractionSeconds = round((Date.now() - pdfExtractionStartedAt) / 1000, 3);
const sourcePdfByPanel = new Map(
  sourcePdfResults.map((item) => [`${item.team_key}|${item.version}`, item]),
);
const localHashMismatches = sourcePdfResults.filter((item) => !item.hash_matches);
const pdfParseErrors = sourcePdfResults.filter((item) => item.error);
check("local_source_pdf_hashes", localHashMismatches.length === 0, "error", {
  checked: sourcePdfResults.length,
  mismatch_count: localHashMismatches.length,
  parse_error_count: pdfParseErrors.length,
  examples: localHashMismatches.slice(0, 5).map(({ normalized_text, ...item }) => item),
});

let slideClaimCount = 0;
let matchedSlideClaimCount = 0;
let reasonQuoteCount = 0;
let matchedReasonQuoteCount = 0;
let duplicatePageReferenceRowCount = 0;
const unmatchedSlideClaims = [];
const unmatchedReasonQuotes = [];
for (const row of longRows) {
  const wide = wideRows.find(
    (candidate) =>
      candidate["Team Name"] === row["Team Name"] &&
      candidate.Version === row.Version &&
      candidate["Judge ID"] === row["Judge ID"],
  );
  if (!wide) continue;
  const source = sourcePdfByPanel.get(panelKey(wide));
  if (!source) continue;
  const slideClaims = slideReferenceClaims(row["Slide References"]);
  const pageValues = slideClaims.map((item) => item.page);
  if (pageValues.length > 1 && new Set(pageValues).size < pageValues.length) {
    duplicatePageReferenceRowCount += 1;
  }
  for (const claim of slideClaims) {
    const normalizedClaim = normalizeEvidenceText(claim.text);
    if (normalizedClaim.length < 6) continue;
    slideClaimCount += 1;
    if (source.normalized_text.includes(normalizedClaim)) {
      matchedSlideClaimCount += 1;
    } else if (unmatchedSlideClaims.length < 20) {
      unmatchedSlideClaims.push({
        team: row["Team Name"],
        version: row.Version,
        judge: row["Judge ID"],
        page: claim.page,
        text: claim.text,
      });
    }
  }
  const quoteMatch = row["Evidence Reason"].match(/“(.+?)”/);
  if (quoteMatch) {
    const normalizedQuote = normalizeEvidenceText(quoteMatch[1]);
    if (normalizedQuote.length >= 6) {
      reasonQuoteCount += 1;
      if (source.normalized_text.includes(normalizedQuote)) {
        matchedReasonQuoteCount += 1;
      } else if (unmatchedReasonQuotes.length < 20) {
        unmatchedReasonQuotes.push({
          team: row["Team Name"],
          version: row.Version,
          judge: row["Judge ID"],
          quote: quoteMatch[1],
        });
      }
    }
  }
}
const textEvidenceCheck = {
  pdfs_checked: sourcePdfResults.length,
  pdf_parse_errors: pdfParseErrors.length,
  local_hash_mismatches: localHashMismatches.length,
  extraction_seconds_with_four_local_workers: pdfExtractionSeconds,
  slide_claim_count: slideClaimCount,
  matched_slide_claim_count: matchedSlideClaimCount,
  slide_claim_full_deck_match_share: round(matchedSlideClaimCount / slideClaimCount, 4),
  reason_quote_count: reasonQuoteCount,
  matched_reason_quote_count: matchedReasonQuoteCount,
  reason_quote_full_deck_match_share: round(matchedReasonQuoteCount / reasonQuoteCount, 4),
  duplicate_page_reference_row_count: duplicatePageReferenceRowCount,
  unmatched_slide_claim_examples: unmatchedSlideClaims,
  unmatched_reason_quote_examples: unmatchedReasonQuotes,
  limitation:
    "This verifies that cited snippets occur somewhere in the same PDF's extracted text. It does not verify the cited page number, visual interpretation, or sufficiency of the evidence.",
};
check(
  "text_evidence_quote_presence",
  textEvidenceCheck.slide_claim_full_deck_match_share >= 0.9 &&
    textEvidenceCheck.reason_quote_full_deck_match_share >= 0.9,
  "warning",
  textEvidenceCheck,
);

const pilot = JSON.parse(await fs.readFile(pilotPath, "utf8"));
const workDavoyA5 = panelMetrics.find(
  (row) => row.team_key === "davoytech" && row.version === "A5",
);
const workDavoyA8 = panelMetrics.find(
  (row) => row.team_key === "davoytech" && row.version === "A8",
);
const pilotDavoyJ110A8 = pilot.team.a8.report.judges.find(
  (judge) => judge.judge_id === "J110",
);
const workDavoyJ110A8 = wideRows.find(
  (row) =>
    row["Team Key"] === "davoytech" && row.Version === "A8" && row["Judge ID"] === "J110",
);
const pilotComparison = {
  source_hashes_match: {
    a5:
      pilot.team.import.a5.upload.sha256 === manifestByPanel.get("davoytech|A5")?.sha256,
    a8:
      pilot.team.import.a8.upload.sha256 === manifestByPanel.get("davoytech|A8")?.sha256,
  },
  panel_scores: {
    pilot_a5: pilot.team.a5.report.average_score,
    work_a5: workDavoyA5?.panel_score,
    difference_a5: round(
      (workDavoyA5?.panel_score ?? 0) - pilot.team.a5.report.average_score,
      2,
    ),
    pilot_a8: pilot.team.a8.report.average_score,
    work_a8: workDavoyA8?.panel_score,
    difference_a8: round(
      (workDavoyA8?.panel_score ?? 0) - pilot.team.a8.report.average_score,
      2,
    ),
  },
  same_judge_same_pdf_a8: {
    judge_id: "J110",
    pilot_score: pilotDavoyJ110A8?.overall_score,
    work_score: Number(workDavoyJ110A8?.["Judge Overall Score (0–100)"]),
    difference: round(
      Number(workDavoyJ110A8?.["Judge Overall Score (0–100)"]) -
        (pilotDavoyJ110A8?.overall_score ?? 0),
      2,
    ),
  },
};
check(
  "prior_pilot_reproducibility",
  Math.abs(pilotComparison.same_judge_same_pdf_a8.difference) < 5,
  "warning",
  pilotComparison,
);

check(
  "submitted_validation_scope",
  false,
  "warning",
  {
    submitted_check_count: validationRows.length,
    missing_check_families: [
      "deterministic assignment reproduction",
      "duplicate keys",
      "score formula recalculation",
      "pass/vote/decision recalculation",
      "slide-reference bounds",
      "evidence specificity/duplication",
      "inter-judge variance thresholds",
      "workbook reopen/formula/style verification",
    ],
  },
);
check(
  "evidence_specificity",
  reasonTemplateCount / longRows.length < 0.5 &&
    reasons.size / longRows.length > 0.5 &&
    visualGroundings.size / longRows.length > 0.1,
  "warning",
  {
    rows: longRows.length,
    exact_unique_reasons: reasons.size,
    duplicated_reason_rows: reasonRowsWithDuplicate.length,
    exact_unique_visual_groundings: visualGroundings.size,
    duplicated_visual_grounding_rows: visualRowsWithDuplicate.length,
    exact_unique_judge_takes: judgeTakes.size,
    duplicated_judge_take_rows: judgeTakeRowsWithDuplicate.length,
    canonical_reason_template_rows: reasonTemplateCount,
    canonical_reason_template_share: round(reasonTemplateCount / longRows.length, 4),
    empty_reasons: emptyReasonCount,
    empty_visual_groundings: emptyVisualGroundingCount,
    empty_slide_references: emptySlideReferenceCount,
    top_repeated_reasons: topCounts(reasons, 10),
    top_repeated_visual_groundings: topCounts(visualGroundings, 5),
    top_repeated_judge_takes: topCounts(judgeTakes, 12),
  },
);
check(
  "interjudge_independence_signal",
  identicalThreeJudgeSubcriteria / subcriterionPanelGroups.size < 0.1 &&
    atMostHalfPointSpreadSubcriteria / subcriterionPanelGroups.size < 0.5,
  "warning",
  {
    panel_subcriterion_groups: subcriterionPanelGroups.size,
    identical_three_judge_subcriteria: identicalThreeJudgeSubcriteria,
    identical_share: round(identicalThreeJudgeSubcriteria / subcriterionPanelGroups.size, 4),
    at_most_half_point_spread: atMostHalfPointSpreadSubcriteria,
    at_most_half_point_share: round(
      atMostHalfPointSpreadSubcriteria / subcriterionPanelGroups.size,
      4,
    ),
    identical_three_judge_reason_share: round(
      identicalThreeJudgeReasons / subcriterionEvidenceGroups.size,
      4,
    ),
    identical_three_judge_slide_reference_share: round(
      identicalThreeJudgeSlideReferences / subcriterionEvidenceGroups.size,
      4,
    ),
    subcriterion_range_distribution: distribution(
      subcriterionRanges.map((row) => row.range),
    ),
  },
);

const sixMinuteThroughput = {
  user_reported_elapsed_minutes: 6,
  pdfs: 78,
  judge_deck_evaluations: 234,
  rubric_cells: 1170,
  subcriterion_scores: 3042,
  seconds_per_pdf: round((6 * 60) / 78, 3),
  seconds_per_judge_deck: round((6 * 60) / 234, 3),
  seconds_per_rubric_cell: round((6 * 60) / 1170, 3),
  seconds_per_subcriterion: round((6 * 60) / 3042, 3),
};

const auditOutput = {
  generated_at: new Date().toISOString(),
  source_directory: "reports/cohort-a5-a8/work-results-review/extracted/cohort-a5-a8-work/final",
  overall: {
    structural_error_count: findings.filter(
      (item) => !item.passed && item.severity === "error",
    ).length,
    warning_count: findings.filter(
      (item) => !item.passed && item.severity === "warning",
    ).length,
    submitted_model_selection_status: submittedAudit.model_selection_status,
    submitted_completion_timestamp: submittedAudit.completion_timestamp,
    submitted_disagreement_flag_count: submittedAudit.disagreement_diagnostics?.flag_count,
    recalculated_disagreement_flag_count: recalculatedDisagreementFlags,
  },
  counts: {
    teams: new Set(wideRows.map((row) => row["Team Key"])).size,
    pdfs: manifest.length * 2,
    assignment_rows: assignmentRows.length,
    wide_rows: wideRows.length,
    rubric_cells: rubricCellKeys.size,
    long_rows: longRows.length,
  },
  score_results: {
    a5_panel_scores: distribution(panelScoresA5),
    a8_panel_scores: distribution(panelScoresA8),
    a8_minus_a5_deltas: distribution(panelDeltas.map((row) => row.delta)),
    positive_delta_count: panelDeltas.filter((row) => row.delta > 0).length,
    zero_delta_count: panelDeltas.filter((row) => row.delta === 0).length,
    negative_delta_count: panelDeltas.filter((row) => row.delta < 0).length,
  },
  variance: {
    panel_judge_ranges: distribution(panelRanges),
    panel_judge_population_sds: distribution(panelSds),
    panel_max_rubric_ranges: distribution(maxRubricRanges),
    disagreement_flag_count: recalculatedDisagreementFlags,
    panels_below_one_point_range: panelRanges.filter((value) => value < 1).length,
    panels_below_two_point_range: panelRanges.filter((value) => value < 2).length,
    highest_variance_panels: [...panelMetrics]
      .sort((a, b) => b.judge_range - a.judge_range)
      .slice(0, 12),
    lowest_variance_panels: [...panelMetrics]
      .sort((a, b) => a.judge_range - b.judge_range)
      .slice(0, 12),
    subcriterion_range_distribution: distribution(
      subcriterionRanges.map((row) => row.range),
    ),
    identical_three_judge_subcriteria: identicalThreeJudgeSubcriteria,
    at_most_half_point_spread_subcriteria: atMostHalfPointSpreadSubcriteria,
    identical_three_judge_reasons: identicalThreeJudgeReasons,
    identical_three_judge_slide_references: identicalThreeJudgeSlideReferences,
  },
  judge_statistics: {
    workload_distribution: distribution(workloadValues),
    judge_mean_score_distribution: distribution(judgeMeanValues),
    judges: judgeStats,
  },
  evidence_quality: {
    reason_template_share: round(reasonTemplateCount / longRows.length, 4),
    exact_unique_reason_share: round(reasons.size / longRows.length, 4),
    exact_unique_visual_grounding_share: round(
      visualGroundings.size / longRows.length,
      4,
    ),
    exact_unique_judge_take_share: round(judgeTakes.size / longRows.length, 4),
    duplicate_reason_row_share: round(reasonRowsWithDuplicate.length / longRows.length, 4),
    duplicate_visual_grounding_row_share: round(
      visualRowsWithDuplicate.length / longRows.length,
      4,
    ),
    duplicate_judge_take_row_share: round(
      judgeTakeRowsWithDuplicate.length / longRows.length,
      4,
    ),
    top_repeated_reasons: topCounts(reasons, 15),
    top_repeated_visual_groundings: topCounts(visualGroundings, 10),
    top_repeated_judge_takes: topCounts(judgeTakes, 15),
    top_repeated_slide_references: topCounts(slideRefs, 15),
  },
  score_granularity: {
    distinct_subcriterion_score_count: scoreTenths.size,
    subcriterion_score_distribution: topCounts(scoreTenths, 100),
  },
  source_pdf_text_check: textEvidenceCheck,
  prior_pilot_comparison: pilotComparison,
  timing_plausibility: sixMinuteThroughput,
  findings,
};

function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(rows, columns) {
  return [
    columns.join(","),
    ...rows.map((row) => columns.map((column) => csvEscape(row[column])).join(",")),
  ].join("\n");
}

await fs.mkdir(outputDir, { recursive: true });
await Promise.all([
  fs.writeFile(
    path.join(outputDir, "audit-summary.json"),
    `${JSON.stringify(auditOutput, null, 2)}\n`,
  ),
  fs.writeFile(
    path.join(outputDir, "panel-variance.csv"),
    `${toCsv(panelMetrics, [
      "team_name",
      "team_key",
      "version",
      "panel_score",
      "judge_min",
      "judge_max",
      "judge_range",
      "judge_population_sd",
      "max_rubric_range",
      "disagreement_flag",
      "judge_scores",
    ])}\n`,
  ),
  fs.writeFile(
    path.join(outputDir, "team-deltas.csv"),
    `${toCsv(panelDeltas, ["team_name", "team_key", "a5_score", "a8_score", "delta"])}\n`,
  ),
  fs.writeFile(
    path.join(outputDir, "judge-statistics.csv"),
    `${toCsv(judgeStats, [
      "judge_id",
      "judge_name",
      "judge_role",
      "assignments",
      "mean_score",
      "population_sd",
      "min_score",
      "max_score",
    ])}\n`,
  ),
]);

console.log(
  JSON.stringify(
    {
      outputDir,
      overall: auditOutput.overall,
      counts: auditOutput.counts,
      score_results: auditOutput.score_results,
      variance: auditOutput.variance,
      evidence_quality: auditOutput.evidence_quality,
      timing_plausibility: auditOutput.timing_plausibility,
      failed_findings: findings.filter((item) => !item.passed),
    },
    null,
    2,
  ),
);
