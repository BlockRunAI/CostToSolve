#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const [sourceDir, manifestPath, outputPath] = process.argv.slice(2);
if (!sourceDir || !manifestPath || !outputPath) throw new Error("usage: node scripts/adapters/mgsm.mjs <mgsm-dir> <manifest.json> <materialized.jsonl>");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
const cache = new Map();
async function rows(language) {
  if (!cache.has(language)) {
    const parsed = (await readFile(join(resolve(sourceDir), `mgsm_${language}.tsv`), "utf8")).trim().split(/\r?\n/).map((line) => {
      const tab = line.lastIndexOf("\t");
      return { question: line.slice(0, tab), answer: line.slice(tab + 1) };
    });
    cache.set(language, parsed);
  }
  return cache.get(language);
}
const output = [];
for (const task of manifest.tasks) {
  if (task.source !== "mgsm") continue;
  const [language, indexText] = task.upstreamId.split(":");
  const row = (await rows(language))[Number(indexText)];
  if (!row || sha256(row.question) !== task.sourceArtifactSha256) throw new Error(`source mismatch for ${task.id}`);
  output.push({
    id: task.id, source: task.source, upstreamId: task.upstreamId, language,
    prompt: row.question, validator: { kind: "last_number_exact", answer: row.answer },
  });
}
await writeFile(resolve(outputPath), `${output.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: output.length }, null, 2));
