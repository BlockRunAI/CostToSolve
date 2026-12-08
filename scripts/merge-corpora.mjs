#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const release = args.includes("--release");
const outputIndex = args.indexOf("--output");
if (outputIndex < 1 || !args[outputIndex + 1]) throw new Error("usage: node scripts/merge-corpora.mjs <manifest...> --output <combined.json>");
const inputPaths = args.slice(0, outputIndex);
const outputPath = args[outputIndex + 1];
const manifests = await Promise.all(inputPaths.map((path) => readFile(resolve(path), "utf8").then(JSON.parse)));
const tasks = manifests.flatMap((manifest) => manifest.tasks ?? []);
const ids = new Set();
for (const task of tasks) {
  if (ids.has(task.id)) throw new Error(`duplicate task ID while merging: ${task.id}`);
  ids.add(task.id);
}
const revisions = [...new Set(tasks.map((task) => task.upstreamRevision))].sort();
const digest = createHash("sha256").update(tasks.map((task) => `${task.id}:${task.sourceArtifactSha256}`).sort().join("\n")).digest("hex");
const merged = {
  schemaVersion: "2.0",
  corpus: release ? "RouterBench Public v1" : "RouterBench Public v1 — assembled development corpus",
  status: release ? "locked public release corpus; outcome evidence is published separately" : "development corpus; release only after every configured suite and maturity gate passes",
  selection: {
    seed: "routerbench-public-v1-2026-07",
    algorithm: "merge independently pinned deterministic source selections",
    generatedFromRevision: `multi-source:${revisions.join(",")}`,
    componentCorpora: manifests.map((manifest) => manifest.corpus),
    manifestContentSha256: digest,
  },
  tasks: tasks.sort((a, b) => a.track.localeCompare(b.track) || a.source.localeCompare(b.source) || a.id.localeCompare(b.id)),
};
await writeFile(resolve(outputPath), `${JSON.stringify(merged, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, sources: [...new Set(tasks.map((task) => task.source))].sort(), digest }, null, 2));
