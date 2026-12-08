#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [sourcePath, manifestPath, outputPath] = process.argv.slice(2);
if (!sourcePath || !manifestPath || !outputPath) {
  throw new Error("usage: node scripts/adapters/ifeval.mjs <input_data.jsonl> <manifest.json> <materialized.jsonl>");
}
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const source = new Map((await readFile(resolve(sourcePath), "utf8")).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse).map((row) => [String(row.key), row]));
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
const materialized = manifest.tasks.filter((task) => task.source === "ifeval").map((task) => {
  const row = source.get(task.upstreamId);
  if (!row) throw new Error(`missing upstream IFEval row ${task.upstreamId}`);
  if (sha256(row.prompt) !== task.sourceArtifactSha256) throw new Error(`prompt digest mismatch for ${task.id}`);
  return {
    id: task.id,
    prompt: row.prompt,
    bucket: task.bucket,
    track: task.track,
    source: task.source,
    upstreamId: task.upstreamId,
    validator: {
      kind: "ifeval_upstream",
      instructionIds: row.instruction_id_list,
      kwargs: row.kwargs,
    },
  };
});
await writeFile(resolve(outputPath), `${materialized.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: materialized.length }, null, 2));
