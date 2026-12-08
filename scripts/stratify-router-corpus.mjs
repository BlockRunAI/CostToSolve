#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const [inputPath, outputPath, seed = "routerbench-v1"] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  throw new Error("usage: node scripts/stratify-router-corpus.mjs <redacted-input.json> <output.json> [seed]");
}

const targets = { chat: 150, code: 100, debug: 100, agent_tools: 75, long_context: 50, vision: 25 };
const input = JSON.parse(await readFile(inputPath, "utf8"));
if (!Array.isArray(input)) throw new Error("input must be a JSON array");

const stableRank = (id) => createHash("sha256").update(`${seed}:${id}`).digest("hex");
const required = ["id", "prompt", "bucket", "validator"];
for (const task of input) {
  for (const field of required) if (task[field] === undefined) throw new Error(`task missing ${field}`);
  if (task.redacted !== true) throw new Error(`task ${task.id} is not marked redacted`);
  if (!(task.bucket in targets)) throw new Error(`task ${task.id} has unsupported bucket ${task.bucket}`);
}

const selected = [];
const coverage = {};
for (const [bucket, target] of Object.entries(targets)) {
  const candidates = input.filter((task) => task.bucket === bucket).sort((a, b) => stableRank(a.id).localeCompare(stableRank(b.id)));
  if (candidates.length < target) throw new Error(`bucket ${bucket}: need ${target} redacted tasks, found ${candidates.length}`);
  const sample = candidates.slice(0, target);
  selected.push(...sample);
  coverage[bucket] = { available: candidates.length, selected: sample.length };
}

const duplicateIds = selected.length !== new Set(selected.map((task) => task.id)).size;
if (duplicateIds) throw new Error("selected corpus contains duplicate task IDs");
const document = {
  benchmark: "BlockRun Router traffic-stratified corpus",
  generatedAt: new Date().toISOString(),
  seed,
  sourceCount: input.length,
  taskCount: selected.length,
  coverage,
  tasks: selected,
};
await writeFile(outputPath, JSON.stringify(document, null, 2) + "\n");
console.log(JSON.stringify({ taskCount: selected.length, coverage }, null, 2));
