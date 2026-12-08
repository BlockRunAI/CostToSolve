#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const [manifestPath] = process.argv.slice(2);
if (!manifestPath) throw new Error("usage: node scripts/validate-public-corpus.mjs <manifest.json> [source-catalog.json]");
const catalogPath = process.argv[3] ?? new URL("../sources/public-source-catalog.json", import.meta.url);
const [manifest, catalog] = await Promise.all([
  readFile(resolve(manifestPath), "utf8").then(JSON.parse),
  readFile(catalogPath, "utf8").then(JSON.parse),
]);

const buckets = new Set([
  "chat", "code", "debug", "agent_tools", "long_context", "vision",
  "structured_output", "reasoning", "instruction_following", "multilingual",
  "agent_session", "code_agent", "terminal_agent", "web_research", "multimodal",
]);
const tracks = new Set(["core", "agent", "context-multimodal"]);
const modalities = new Set(["text", "image", "audio", "mixed"]);
const interactions = new Set(["single_turn", "multi_turn", "agent_session"]);
const costClasses = new Set(["low", "medium", "high"]);
const validatorKinds = new Set([
  "exact", "regex", "json_schema", "upstream_executable", "tests",
  "tool_trace", "judge_rubric",
]);
const sources = new Map((catalog.sources ?? []).map((source) => [source.id, source]));
const tasks = manifest.tasks;
if (manifest.schemaVersion !== "2.0") throw new Error("public manifest schemaVersion must be 2.0");
if (!manifest.selection || typeof manifest.selection !== "object") throw new Error("manifest missing deterministic selection record");
for (const field of ["seed", "algorithm", "generatedFromRevision"]) {
  if (!manifest.selection[field]) throw new Error(`manifest selection missing ${field}`);
}
if (!Array.isArray(tasks) || tasks.length === 0) throw new Error("manifest must contain at least one task");
const ids = new Set();
const upstreamIds = new Set();

for (const task of tasks) {
  const required = [
    "id", "source", "upstreamId", "upstreamRevision", "license", "licenseUrl",
    "bucket", "track", "domain", "language", "modality", "interaction", "costClass",
    "split", "adaptation", "validator", "artifactRef", "sourceArtifactSha256",
  ];
  for (const field of required) {
    if (task[field] === undefined || task[field] === "") throw new Error(`task ${task.id ?? "<unknown>"} missing ${field}`);
  }
  if (task.public !== true) throw new Error(`task ${task.id} is not marked public`);
  if (task.taskDataLicenseReviewed !== true) throw new Error(`task ${task.id} has no completed task-data licence review`);
  if (ids.has(task.id)) throw new Error(`duplicate task ID ${task.id}`);
  ids.add(task.id);
  const upstreamKey = `${task.source}:${task.upstreamId}`;
  if (upstreamIds.has(upstreamKey)) throw new Error(`duplicate upstream task ${upstreamKey}`);
  upstreamIds.add(upstreamKey);
  if (!buckets.has(task.bucket)) throw new Error(`task ${task.id} has unsupported bucket ${task.bucket}`);
  if (!tracks.has(task.track)) throw new Error(`task ${task.id} has unsupported track ${task.track}`);
  if (!modalities.has(task.modality)) throw new Error(`task ${task.id} has unsupported modality ${task.modality}`);
  if (!interactions.has(task.interaction)) throw new Error(`task ${task.id} has unsupported interaction ${task.interaction}`);
  if (!costClasses.has(task.costClass)) throw new Error(`task ${task.id} has unsupported costClass ${task.costClass}`);
  if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/.test(task.language)) throw new Error(`task ${task.id} has invalid language ${task.language}`);
  if (!/^[a-f0-9]{40}$/.test(task.upstreamRevision)) throw new Error(`task ${task.id} has no immutable upstream revision`);
  if (!/^[a-f0-9]{64}$/.test(task.sourceArtifactSha256)) throw new Error(`task ${task.id} has invalid sourceArtifactSha256`);
  if (typeof task.validator !== "object" || Array.isArray(task.validator)) throw new Error(`task ${task.id} validator must be an object`);
  if (!validatorKinds.has(task.validator.kind)) throw new Error(`task ${task.id} has unsupported validator kind ${task.validator.kind}`);
  if (task.validator.kind === "judge_rubric" && (task.validator.judgeCount < 2 || !task.validator.adjudication)) throw new Error(`task ${task.id} judge rubric requires two judges and an adjudication rule`);
  if (!/^https:\/\//.test(task.artifactRef)) throw new Error(`task ${task.id} artifactRef must be a public HTTPS reference`);
  if (!Number.isInteger(task.repeats) || task.repeats < 1 || task.repeats > 10) throw new Error(`task ${task.id} repeats must be an integer from 1 to 10`);
  const source = sources.get(task.source);
  if (!source) throw new Error(`task ${task.id} references unknown source ${task.source}`);
  if (source.status !== "prequalified") throw new Error(`task ${task.id} source ${task.source} is not prequalified`);
  if (source.revision !== task.upstreamRevision) throw new Error(`task ${task.id} revision does not match source catalog pin`);
  if (source.datasetRevision && task.datasetRevision !== source.datasetRevision) throw new Error(`task ${task.id} dataset revision does not match source catalog pin`);
  if (task.license === "REVIEW_REQUIRED" || task.license === "UNVERIFIED") throw new Error(`task ${task.id} requires task-level licence review`);
  if (source.taskDataLicense && task.license !== source.taskDataLicense) throw new Error(`task ${task.id} licence does not match source task-data licence`);
}

const countBy = (field) => Object.fromEntries(
  [...new Set(tasks.map((task) => task[field]))].sort().map((value) => [value, tasks.filter((task) => task[field] === value).length]),
);
console.log(JSON.stringify({
  valid: true,
  corpus: manifest.corpus ?? "unnamed",
  taskCount: tasks.length,
  sources: countBy("source"),
  tracks: countBy("track"),
  buckets: countBy("bucket"),
  languages: countBy("language"),
}, null, 2));
