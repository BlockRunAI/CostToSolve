#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [registryPath, manifestPath, outputPath] = process.argv.slice(2);
if (!registryPath || !manifestPath || !outputPath) throw new Error("usage: node scripts/adapters/terminal.mjs <registry.json> <manifest.json> <invocations.jsonl>");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const registry = JSON.parse(await readFile(resolve(registryPath), "utf8"));
const dataset = registry.find((item) => item.name === "terminal-bench-core" && item.version === "0.1.1");
const ids = new Set(dataset?.task_id_subset ?? []);
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
const invocations = [];
for (const task of manifest.tasks) {
  if (task.source !== "terminal-bench") continue;
  if (!ids.has(task.upstreamId) || sha256(`${task.datasetRevision}:${task.upstreamId}`) !== task.sourceArtifactSha256) throw new Error(`source mismatch for ${task.id}`);
  invocations.push({
    id: task.id, dataset: "terminal-bench-core", version: "0.1.1",
    datasetRevision: task.datasetRevision, upstreamTaskId: task.upstreamId,
    trials: task.repeats, executionContract: "official Terminal-Bench environment and tests",
  });
}
await writeFile(resolve(outputPath), `${invocations.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: invocations.length }, null, 2));
