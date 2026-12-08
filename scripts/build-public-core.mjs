#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const sourcePath = args[0];
const outputPath = args[1] ?? "corpora/routerbench-public-v1-core.json";
const requested = Number(args[2] ?? 80);
if (!sourcePath || !Number.isInteger(requested) || requested < 1) {
  throw new Error("usage: node scripts/build-public-core.mjs <ifeval-input_data.jsonl> [output.json] [count]");
}

const revision = "ec7c3d346277b737bc2decffcd1b533d4b7ec105";
const seed = "routerbench-public-v1-2026-07";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const records = (await readFile(resolve(sourcePath), "utf8"))
  .trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
if (records.length < requested) throw new Error(`IFEval source has ${records.length} rows, need ${requested}`);

const families = new Map();
for (const record of records) {
  const family = String(record.instruction_id_list?.[0] ?? "unknown").split(":")[0];
  const list = families.get(family) ?? [];
  list.push(record);
  families.set(family, list);
}
for (const [family, rows] of families) {
  rows.sort((a, b) => sha256(`${seed}:${family}:${a.key}`).localeCompare(sha256(`${seed}:${family}:${b.key}`)));
}
const selected = [];
const familyNames = [...families.keys()].sort();
for (let index = 0; selected.length < requested; index++) {
  let added = false;
  for (const family of familyNames) {
    const record = families.get(family)[index];
    if (!record || selected.length >= requested) continue;
    selected.push(record);
    added = true;
  }
  if (!added) break;
}

const tasks = selected.map((record) => ({
  id: `ifeval-${record.key}`,
  public: true,
  source: "ifeval",
  upstreamId: String(record.key),
  upstreamRevision: revision,
  license: "CC-BY-4.0",
  licenseUrl: "https://github.com/google-research/google-research/blob/master/README.md",
  taskDataLicenseReviewed: true,
  bucket: "instruction_following",
  track: "core",
  domain: "instruction-following",
  language: "en",
  modality: "text",
  interaction: "single_turn",
  costClass: "low",
  split: "test",
  adaptation: "Prompt and upstream executable instruction checks are preserved without semantic rewriting.",
  validator: { kind: "upstream_executable", adapter: "ifeval" },
  artifactRef: `https://raw.githubusercontent.com/google-research/google-research/${revision}/instruction_following_eval/data/input_data.jsonl#key=${record.key}`,
  sourceArtifactSha256: sha256(record.prompt),
  repeats: 1,
  dimensions: [...new Set((record.instruction_id_list ?? []).map((id) => String(id).split(":")[0]))].sort(),
}));

const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — core seed",
  status: "public-source slice; not the complete 600-task release corpus",
  selection: {
    seed,
    algorithm: "round-robin by first IFEval instruction family; stable SHA-256 ordering within family",
    generatedFromRevision: revision,
    sourceRows: records.length,
    selectedRows: tasks.length,
  },
  tasks,
};
await writeFile(resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, families: familyNames }, null, 2));
