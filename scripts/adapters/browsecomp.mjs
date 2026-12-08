#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseCsv } from "../lib/csv.mjs";

const [sourcePath, manifestPath, outputPath] = process.argv.slice(2);
if (!sourcePath || !manifestPath || !outputPath) throw new Error("usage: node scripts/adapters/browsecomp.mjs <browse_comp_test_set.csv> <manifest.json> <materialized.jsonl>");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const decrypt = (ciphertext, password) => {
  const encrypted = Buffer.from(ciphertext, "base64");
  const digest = createHash("sha256").update(password).digest();
  return Buffer.from(encrypted.map((value, index) => value ^ digest[index % digest.length])).toString("utf8");
};
const sourceText = await readFile(resolve(sourcePath), "utf8");
const rows = new Map(parseCsv(sourceText).map((row) => [sha256(`${row.problem}:${row.answer}:${row.canary}`), row]));
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
const output = [];
for (const task of manifest.tasks) {
  if (task.source !== "browsecomp") continue;
  const row = rows.get(task.upstreamId);
  if (!row || task.sourceArtifactSha256 !== task.upstreamId) throw new Error(`source mismatch for ${task.id}`);
  output.push({
    id: task.id, source: task.source, upstreamId: task.upstreamId,
    prompt: decrypt(row.problem, row.canary),
    referenceAnswer: decrypt(row.answer, row.canary),
    topic: row.problem_topic,
    validator: task.validator,
  });
}
await writeFile(resolve(outputPath), `${output.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: output.length }, null, 2));
