#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [airlinePath, retailPath, outputArg, countArg] = process.argv.slice(2);
const outputPath = outputArg ?? "corpora/routerbench-public-v1-tau.json";
const requested = Number(countArg ?? 60);
if (!airlinePath || !retailPath || !Number.isInteger(requested) || requested < 2 || requested % 2) {
  throw new Error("usage: node scripts/build-tau-slice.mjs <airline-tasks.json> <retail-tasks.json> [output.json] [even-count]");
}
const revision = "1d244f5dca42944b67a379b44bfeb9f5748f189d";
const seed = "routerbench-public-v1-2026-07";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const inputs = [
  { domain: "airline", path: airlinePath, quota: requested / 2 },
  { domain: "retail", path: retailPath, quota: requested / 2 },
];
const selected = [];
for (const input of inputs) {
  const rows = JSON.parse(await readFile(resolve(input.path), "utf8"));
  const candidates = rows.filter((row) => row.id !== undefined && row.user_scenario && row.evaluation_criteria)
    .sort((a, b) => sha256(`${seed}:${input.domain}:${a.id}`).localeCompare(sha256(`${seed}:${input.domain}:${b.id}`)));
  if (candidates.length < input.quota) throw new Error(`tau ${input.domain} has ${candidates.length} rows, need ${input.quota}`);
  selected.push(...candidates.slice(0, input.quota).map((row) => ({ domain: input.domain, row })));
}
const tasks = selected.map(({ domain, row }) => ({
  id: `tau-${domain}-${row.id}`,
  public: true,
  source: "tau-bench",
  upstreamId: `${domain}:${row.id}`,
  upstreamRevision: revision,
  license: "MIT",
  licenseUrl: "https://github.com/sierra-research/tau2-bench/blob/main/LICENSE",
  taskDataLicenseReviewed: true,
  bucket: "agent_session",
  track: "agent",
  domain: `customer-service-${domain}`,
  language: "en",
  modality: "text",
  interaction: "agent_session",
  costClass: "medium",
  split: "base",
  adaptation: "Run the unchanged complete text session through the official tau harness; Router selects only the agent model.",
  validator: { kind: "upstream_executable", adapter: "tau-bench", outcome: "complete-session reward" },
  artifactRef: `https://github.com/sierra-research/tau2-bench/blob/${revision}/data/tau2/domains/${domain}/tasks.json#task=${row.id}`,
  sourceArtifactSha256: sha256(JSON.stringify(row)),
  repeats: 3,
  dimensions: ["multi-turn", "tools", "stateful", domain],
}));
const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — tau agent-session slice",
  status: "public-source slice; not the complete 600-task release corpus",
  selection: {
    seed,
    algorithm: `stable SHA-256 sample of ${requested / 2} airline and ${requested / 2} retail base tasks`,
    generatedFromRevision: revision,
    selectedRows: tasks.length,
  },
  tasks: tasks.sort((a, b) => a.id.localeCompare(b.id)),
};
await writeFile(resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, domains: { airline: requested / 2, retail: requested / 2 } }, null, 2));
