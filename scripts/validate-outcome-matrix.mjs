#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { benchmarkCostUsd } from "./lib/cost-metrics.mjs";

const [manifestPath, matrixPath] = process.argv.slice(2);
if (!manifestPath || !matrixPath) throw new Error("usage: node scripts/validate-outcome-matrix.mjs <manifest.json> <matrix.json>");
const [manifest, matrix] = await Promise.all([
  readFile(resolve(manifestPath), "utf8").then(JSON.parse),
  readFile(resolve(matrixPath), "utf8").then(JSON.parse),
]);
const tasks = manifest.tasks ?? [];
const modelIds = (matrix.models ?? []).map((model) => typeof model === "string" ? model : model.id);
if (!tasks.length) throw new Error("manifest has no tasks");
if (modelIds.length < 2 || new Set(modelIds).size !== modelIds.length) throw new Error("matrix must declare at least two unique models");
const taskMap = new Map(tasks.map((task) => [task.id, task]));
const modelSet = new Set(modelIds);
const seen = new Set();
const errors = [];
for (const row of matrix.outcomes ?? []) {
  const key = `${row.taskId}:${row.model}:${row.runIndex}`;
  if (seen.has(key)) errors.push(`duplicate outcome ${key}`);
  seen.add(key);
  if (!taskMap.has(row.taskId)) errors.push(`unknown task ${row.taskId}`);
  if (!modelSet.has(row.model)) errors.push(`unknown model ${row.model}`);
  if (!Number.isInteger(row.runIndex) || row.runIndex < 0) errors.push(`invalid runIndex for ${key}`);
  if (typeof row.success !== "boolean") errors.push(`missing boolean success for ${key}`);
  if (typeof row.constraintCompliant !== "boolean") errors.push(`missing constraintCompliant for ${key}`);
  if (benchmarkCostUsd(row) === null) errors.push(`invalid benchmark cost for ${key}`);
  if (!Number.isFinite(row.totalLatencyMs) || row.totalLatencyMs < 0) errors.push(`invalid totalLatencyMs for ${key}`);
}
const expected = [];
for (const task of tasks) {
  const eligible = task.eligibleModels ?? modelIds;
  const repeats = task.repeats ?? matrix.defaultRepeats ?? 1;
  for (const model of eligible) for (let runIndex = 0; runIndex < repeats; runIndex++) expected.push(`${task.id}:${model}:${runIndex}`);
}
const missing = expected.filter((key) => !seen.has(key));
const unexpected = [...seen].filter((key) => !expected.includes(key));
const valid = errors.length === 0 && missing.length === 0 && unexpected.length === 0;
console.log(JSON.stringify({
  valid, tasks: tasks.length, models: modelIds.length, expectedOutcomes: expected.length,
  observedOutcomes: seen.size, missing: missing.slice(0, 50), unexpected: unexpected.slice(0, 50), errors: errors.slice(0, 50),
}, null, 2));
process.exitCode = valid ? 0 : 2;
