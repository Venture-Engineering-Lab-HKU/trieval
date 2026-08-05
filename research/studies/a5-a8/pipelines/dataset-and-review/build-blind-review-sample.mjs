import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const evaluationWorkspace = path.resolve(scriptDirectory, "..");
const repositoryRoot = path.resolve(evaluationWorkspace, "..");
const sourceManifestPath = path.join(
  evaluationWorkspace,
  "downloads",
  "official-162-pairs-v1",
  "selection-manifest.json",
);
const curatedDatasetDirectory = path.dirname(sourceManifestPath);
const reviewAppDirectory = path.join(
  evaluationWorkspace,
  "sample_blind_review",
);
const reviewDeckDirectory = path.join(
  reviewAppDirectory,
  "deck-files-official-v1",
);
const restrictedOutputDirectory = path.join(
  evaluationWorkspace,
  "working_analysis",
  "blind-review-official-v1",
);
const restrictedKeyPath = path.join(
  restrictedOutputDirectory,
  "admin-pair-key.csv",
);
const restrictedSummaryPath = path.join(
  restrictedOutputDirectory,
  "build-summary.json",
);

const assignmentSeed = "TRIEVAL-BLIND-REVIEW-OFFICIAL-162-V1";

function encodeCsvValue(value) {
  const stringValue = value == null ? "" : String(value);
  return /[",\r\n]/.test(stringValue)
    ? `"${stringValue.replaceAll('"', '""')}"`
    : stringValue;
}

function createCsv(headers, rows) {
  return [
    headers.map(encodeCsvValue).join(","),
    ...rows.map((row) =>
      headers.map((header) => encodeCsvValue(row[header])).join(","),
    ),
  ].join("\n");
}

async function ensureNeutralLink(sourcePath, destinationPath) {
  const sourceStats = await fs.stat(sourcePath);

  try {
    const destinationStats = await fs.stat(destinationPath);
    if (
      destinationStats.dev === sourceStats.dev &&
      destinationStats.ino === sourceStats.ino
    ) {
      return "existing";
    }

    throw new Error(
      `Refusing to replace an unrelated file at ${destinationPath}`,
    );
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }

  await fs.link(sourcePath, destinationPath);
  return "created";
}

const sourceManifest = JSON.parse(
  await fs.readFile(sourceManifestPath, "utf8"),
);
const sourceRows = [...sourceManifest.selections].sort(
  (left, right) => Number(left.rosterIndex) - Number(right.rosterIndex),
);

if (sourceRows.length !== 162) {
  throw new Error(
    `The official manifest must contain 162 pairs; found ${sourceRows.length}.`,
  );
}

await fs.mkdir(reviewDeckDirectory, { recursive: true });
await fs.mkdir(restrictedOutputDirectory, { recursive: true });

const publicPairs = [];
const restrictedRows = [];
const fileResults = { created: 0, existing: 0 };

for (const [index, sourceRow] of sourceRows.entries()) {
  const pairId = `P${String(index + 1).padStart(3, "0")}`;
  const hash = createHash("sha256")
    .update(
      [
        assignmentSeed,
        sourceRow.cohort,
        sourceRow.teamId,
        sourceRow.teamName,
      ].join("|"),
    )
    .digest();
  const xIsA5 = hash[0] % 2 === 0;

  const a5SourcePath = path.resolve(
    curatedDatasetDirectory,
    sourceRow.waves.A5.target,
  );
  const a8SourcePath = path.resolve(
    curatedDatasetDirectory,
    sourceRow.waves.A8.target,
  );
  const deckSources = xIsA5
    ? [
        { slot: "X", wave: "A5", sourcePath: a5SourcePath },
        { slot: "Y", wave: "A8", sourcePath: a8SourcePath },
      ]
    : [
        { slot: "X", wave: "A8", sourcePath: a8SourcePath },
        { slot: "Y", wave: "A5", sourcePath: a5SourcePath },
      ];

  const publicDecks = [];

  for (const deckSource of deckSources) {
    const deckId = `${pairId}-${deckSource.slot}`;
    const neutralFilename = `${deckId}.pdf`;
    const neutralPath = path.join(reviewDeckDirectory, neutralFilename);
    const result = await ensureNeutralLink(deckSource.sourcePath, neutralPath);
    fileResults[result] += 1;

    publicDecks.push({
      deckId,
      slot: deckSource.slot,
      file: `deck-files-official-v1/${neutralFilename}`,
      actualWave: deckSource.wave,
      pageCount: Number(
        deckSource.wave === "A5"
          ? sourceRow.waves.A5.pageCount
          : sourceRow.waves.A8.pageCount,
      ),
    });
  }

  publicPairs.push({
    pairId,
    decks: publicDecks,
  });

  restrictedRows.push({
    pair_id: pairId,
    team_name: sourceRow.teamName,
    cohort: sourceRow.cohort,
    official_team_id: sourceRow.teamId,
    deck_x_actual_wave: xIsA5 ? "A5" : "A8",
    deck_y_actual_wave: xIsA5 ? "A8" : "A5",
    deck_x_source_path: xIsA5
      ? sourceRow.waves.A5.source
      : sourceRow.waves.A8.source,
    deck_y_source_path: xIsA5
      ? sourceRow.waves.A8.source
      : sourceRow.waves.A5.source,
    a5_sha256: sourceRow.waves.A5.sha256,
    a8_sha256: sourceRow.waves.A8.sha256,
    a5_selection_reason: sourceRow.waves.A5.decisionReason,
    a8_selection_reason: sourceRow.waves.A8.decisionReason,
    source_confirmation_status: "official_zip_curated",
  });
}

const reviewData = {
  studyId: "trieval-blind-official-162-v1",
  title: "Official Blind Pitch Deck Review",
  generatedAt: new Date().toISOString(),
  assignmentSeedLabel: "official-sealed-v1",
  datasetRevision: "official-162-zip-v1",
  sourceType: "official-cohort-zips",
  filenameBlindingOnly: true,
  pairCount: publicPairs.length,
  deckCount: publicPairs.length * 2,
  pairs: publicPairs,
};

await fs.writeFile(
  path.join(reviewAppDirectory, "review-data.js"),
  `window.REVIEW_APP_DATA = ${JSON.stringify(reviewData, null, 2)};\n`,
  "utf8",
);

const restrictedHeaders = [
  "pair_id",
  "team_name",
  "cohort",
  "official_team_id",
  "deck_x_actual_wave",
  "deck_y_actual_wave",
  "deck_x_source_path",
  "deck_y_source_path",
  "a5_sha256",
  "a8_sha256",
  "a5_selection_reason",
  "a8_selection_reason",
  "source_confirmation_status",
];

await fs.writeFile(
  restrictedKeyPath,
  `${createCsv(restrictedHeaders, restrictedRows)}\n`,
  "utf8",
);

const summary = {
  generatedAt: reviewData.generatedAt,
  sourceManifest: path.relative(repositoryRoot, sourceManifestPath),
  reviewAppDirectory: path.relative(repositoryRoot, reviewAppDirectory),
  neutralDeckDirectory: path.relative(repositoryRoot, reviewDeckDirectory),
  restrictedKey: path.relative(repositoryRoot, restrictedKeyPath),
  assignmentSeed,
  pairCount: reviewData.pairCount,
  deckCount: reviewData.deckCount,
  neutralFilesCreated: fileResults.created,
  neutralFilesReused: fileResults.existing,
  warning:
    "The neutral files conceal filenames and wave-folder paths only. Visible PDF content and PDF metadata have not yet passed the formal redaction workflow.",
};

await fs.writeFile(
  restrictedSummaryPath,
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);

console.log(JSON.stringify(summary, null, 2));
