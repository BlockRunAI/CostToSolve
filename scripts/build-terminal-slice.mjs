#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [registryPath, outputArg, countArg, taskRootArg] = process.argv.slice(2);
const outputPath = outputArg ?? "corpora/routerbench-public-v1-terminal.json";
const requested = Number(countArg ?? 60);
if (!registryPath || !Number.isInteger(requested) || requested < 1) throw new Error("usage: node scripts/build-terminal-slice.mjs <registry.json> [output.json] [count]");
const revision = "d28711d0da2675d0bb1d56de45ae5df6082438a3";
const datasetRevision = "91e10457b5410f16c44364da1a34cb6de8c488a5";
const datasetVersion = "0.1.1";
const seed = "routerbench-public-v1-2026-07";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const taskRoot = taskRootArg ? resolve(taskRootArg) : null;
const multimodalInput = async (id) => {
  if (!taskRoot) return false;
  const yaml = await readFile(resolve(taskRoot, id, "task.yaml"), "utf8");
  const instruction = yaml.match(/^instruction:\s*\|-?\s*\n([\s\S]*?)(?=^[a-zA-Z_][\w-]*:\s)/m)?.[1] ?? "";
  const hasMediaInput = /\b(?:image|video|audio|youtube)\b|\.(?:png|jpe?g|gif|webp|mp4|mov|avi|wav|mp3)\b/i.test(instruction);
  const requiresSemanticMediaUnderstanding = /\b(?:transcrib\w*|interpret\w*|visually|best move|read (?:the )?(?:image|video)|identify .{0,80}(?:image|video)|extract .{0,80}(?:from|contents?) .{0,40}(?:image|video)|contents? of .{0,40}(?:image|video))\b/i.test(instruction);
  return hasMediaInput && requiresSemanticMediaUnderstanding;
};
const registry = JSON.parse(await readFile(resolve(registryPath), "utf8"));
const dataset = registry.find((item) => item.name === "terminal-bench-core" && item.version === datasetVersion);
if (!dataset || dataset.commit_hash !== datasetRevision || !Array.isArray(dataset.task_id_subset)) throw new Error("registry does not contain the pinned terminal-bench-core@0.1.1 dataset");
const modalityRows = await Promise.all(dataset.task_id_subset.map(async (id) => ({ id, multimodal: await multimodalInput(id) })));
const eligibleIds = modalityRows.filter((row) => !row.multimodal).map((row) => row.id);
const excludedMultimodalIds = modalityRows.filter((row) => row.multimodal).map((row) => row.id).sort();
if (requested > eligibleIds.length) throw new Error(`requested ${requested} text-only Terminal-Bench tasks, source has ${eligibleIds.length}`);
const selected = eligibleIds
  .map((id) => ({ id, rank: sha256(`${seed}:${id}`) }))
  .sort((a, b) => a.rank.localeCompare(b.rank))
  .slice(0, requested);
const tasks = selected.map(({ id }) => ({
  id: `terminal-${id}`,
  public: true,
  source: "terminal-bench",
  upstreamId: id,
  upstreamRevision: revision,
  datasetRevision,
  license: "Apache-2.0",
  licenseUrl: "https://github.com/harbor-framework/terminal-bench/blob/main/LICENSE",
  taskDataLicenseReviewed: true,
  bucket: "terminal_agent",
  track: "agent",
  domain: "terminal-operations",
  language: "en",
  modality: "text",
  interaction: "agent_session",
  costClass: "high",
  split: `terminal-bench-core@${datasetVersion}`,
  adaptation: "Run the unchanged task environment and tests through the official Terminal-Bench harness; Router selects only the agent model.",
  validator: { kind: "tests", adapter: "terminal-bench", outcome: "official task test reward" },
  artifactRef: `https://github.com/laude-institute/terminal-bench/tree/${datasetRevision}/tasks/${id}`,
  sourceArtifactSha256: sha256(`${datasetRevision}:${id}`),
  repeats: 3,
  dimensions: ["terminal", "sandbox", "multi-step", "tests"],
}));
const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — Terminal-Bench agent slice",
  status: "public-source slice; not the complete 600-task release corpus",
  selection: {
    seed,
    algorithm: `stable SHA-256 sample of ${requested} tasks from terminal-bench-core@0.1.1`,
    generatedFromRevision: revision,
    datasetRevision,
    sourceRows: dataset.task_id_subset.length,
    eligibleTextRows: eligibleIds.length,
    excludedMultimodalIds,
    selectedRows: tasks.length,
  },
  tasks: tasks.sort((a, b) => a.id.localeCompare(b.id)),
};
await writeFile(resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, dataset: `terminal-bench-core@${datasetVersion}` }, null, 2));
