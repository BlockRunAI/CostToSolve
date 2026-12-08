#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [airlinePath, retailPath, manifestPath, outputPath] = process.argv.slice(2);
if (!airlinePath || !retailPath || !manifestPath || !outputPath) throw new Error("usage: node scripts/adapters/tau.mjs <airline-tasks.json> <retail-tasks.json> <manifest.json> <invocations.jsonl>");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const sources = {
  airline: new Map(JSON.parse(await readFile(resolve(airlinePath), "utf8")).map((row) => [String(row.id), row])),
  retail: new Map(JSON.parse(await readFile(resolve(retailPath), "utf8")).map((row) => [String(row.id), row])),
};
const manifest = JSON.parse(await readFile(resolve(manifestPath), "utf8"));
const invocations = [];
for (const task of manifest.tasks) {
  if (task.source !== "tau-bench") continue;
  const [domain, upstreamId] = task.upstreamId.split(":");
  const row = sources[domain]?.get(upstreamId);
  if (!row || sha256(JSON.stringify(row)) !== task.sourceArtifactSha256) throw new Error(`source mismatch for ${task.id}`);
  invocations.push({
    id: task.id, source: "tau-bench", revision: task.upstreamRevision, domain,
    upstreamTaskId: upstreamId, split: "base", trials: task.repeats,
    executionContract: "official tau2 text half-duplex harness; complete-session reward",
  });
}
await writeFile(resolve(outputPath), `${invocations.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: invocations.length }, null, 2));
