#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseCsv } from "./lib/csv.mjs";

const [sourcePath, outputArg, countArg] = process.argv.slice(2);
const outputPath = outputArg ?? "corpora/routerbench-public-v1-gpqa.json";
const requested = Number(countArg ?? 60);
if (!sourcePath || requested !== 60) throw new Error("usage: node scripts/build-gpqa-slice.mjs <gpqa_diamond.csv> [output.json] [60]");
const revision = "56686c06f5e19865c153de0fdb11be3890014df7";
const seed = "routerbench-public-v1-2026-07";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const rows = parseCsv(await readFile(resolve(sourcePath), "utf8"));
const quotas = { Biology: 19, Chemistry: 20, Physics: 21 };
const selected = [];
for (const [domain, quota] of Object.entries(quotas)) {
  const candidates = rows.filter((row) => row["High-level domain"] === domain && row["Record ID"] && row.Question && row["Correct Answer"])
    .sort((a, b) => sha256(`${seed}:${a["Record ID"]}`).localeCompare(sha256(`${seed}:${b["Record ID"]}`)));
  if (candidates.length < quota) throw new Error(`GPQA ${domain} has ${candidates.length} rows, need ${quota}`);
  selected.push(...candidates.slice(0, quota));
}
const tasks = selected.map((row) => ({
  id: `gpqa-${row["Record ID"]}`,
  public: true,
  source: "gpqa-diamond",
  upstreamId: row["Record ID"],
  upstreamRevision: revision,
  license: "MIT",
  licenseUrl: "https://github.com/idavidrein/gpqa/blob/main/LICENSE",
  taskDataLicenseReviewed: true,
  bucket: "reasoning",
  track: "core",
  domain: `graduate-stem-${row["High-level domain"].toLowerCase()}`,
  language: "en",
  modality: "text",
  interaction: "single_turn",
  costClass: "low",
  split: "diamond",
  adaptation: "Deterministically shuffle the four answer choices and require one final option; preserve question text.",
  validator: { kind: "exact", adapter: "gpqa-diamond", normalization: "choice-or-answer-text" },
  artifactRef: `https://github.com/idavidrein/gpqa/blob/${revision}/dataset.zip#record=${row["Record ID"]}`,
  sourceArtifactSha256: sha256(row.Question),
  repeats: 1,
  dimensions: ["reasoning", row["High-level domain"].toLowerCase(), row.Subdomain].filter(Boolean),
}));
const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — GPQA Diamond slice",
  status: "public-source slice; not the complete 600-task release corpus",
  selection: {
    seed,
    algorithm: "stable SHA-256 sample with fixed Biology/Chemistry/Physics quotas of 19/20/21",
    generatedFromRevision: revision,
    sourceRows: rows.length,
    selectedRows: tasks.length,
  },
  tasks: tasks.sort((a, b) => a.id.localeCompare(b.id)),
};
await writeFile(resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, quotas }, null, 2));
