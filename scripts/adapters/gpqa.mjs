#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseCsv } from "../lib/csv.mjs";

const [sourcePath, manifestPath, outputPath] = process.argv.slice(2);
if (!sourcePath || !manifestPath || !outputPath) throw new Error("usage: node scripts/adapters/gpqa.mjs <gpqa_diamond.csv> <manifest.json> <materialized.jsonl>");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const seed = "routerbench-public-v1-2026-07";
const rows = new Map(parseCsv(await readFile(resolve(sourcePath), "utf8")).map((row) => [row["Record ID"], row]));
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
const output = [];
for (const task of manifest.tasks) {
  if (task.source !== "gpqa-diamond") continue;
  const row = rows.get(task.upstreamId);
  if (!row || sha256(row.Question) !== task.sourceArtifactSha256) throw new Error(`source mismatch for ${task.id}`);
  const choices = [row["Correct Answer"], row["Incorrect Answer 1"], row["Incorrect Answer 2"], row["Incorrect Answer 3"]]
    .map((text) => ({ text, rank: sha256(`${seed}:${task.id}:${text}`) }))
    .sort((a, b) => a.rank.localeCompare(b.rank));
  const labels = ["A", "B", "C", "D"];
  const answerIndex = choices.findIndex((choice) => choice.text === row["Correct Answer"]);
  output.push({
    id: task.id, source: task.source, upstreamId: task.upstreamId,
    prompt: `${row.Question.trim()}\n\n${choices.map((choice, index) => `${labels[index]}. ${choice.text}`).join("\n")}\n\nReturn the final answer choice.`,
    validator: { kind: "multiple_choice_exact", answerLabel: labels[answerIndex], answerText: row["Correct Answer"] },
  });
}
await writeFile(resolve(outputPath), `${output.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: output.length }, null, 2));
