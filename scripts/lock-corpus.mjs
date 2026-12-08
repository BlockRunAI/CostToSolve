#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";

const args = process.argv.slice(2);
const check = args[0] === "--check";
if (check) args.shift();
const [manifestArg, lockArg, catalogArg] = args;
if (!manifestArg || !lockArg) {
  throw new Error("usage: node scripts/lock-corpus.mjs [--check] <manifest.json> <corpus.lock.json> [source-catalog.json]");
}

const repoRoot = resolve(new URL("..", import.meta.url).pathname);
const manifestPath = resolve(manifestArg);
const lockPath = resolve(lockArg);
const catalogPath = resolve(catalogArg ?? new URL("../sources/public-source-catalog.json", import.meta.url).pathname);
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const normalizedPath = (path) => relative(repoRoot, path).replaceAll("\\", "/");
const [manifestBytes, catalogBytes] = await Promise.all([readFile(manifestPath), readFile(catalogPath)]);
const manifest = JSON.parse(manifestBytes);
const catalog = JSON.parse(catalogBytes);
const sourcesById = new Map((catalog.sources ?? []).map((source) => [source.id, source]));
const selectedSources = [...new Set((manifest.tasks ?? []).map((task) => task.source))].sort();

const sourceLocks = [];
for (const id of selectedSources) {
  const source = sourcesById.get(id);
  if (!source) throw new Error(`manifest references unknown source ${id}`);
  if (!source.adapter) throw new Error(`source ${id} has no adapter registered in the source catalog`);
  const adapterPath = resolve(repoRoot, source.adapter);
  const adapterBytes = await readFile(adapterPath);
  sourceLocks.push({
    id,
    upstreamRevision: source.revision,
    ...(source.datasetRevision ? { datasetRevision: source.datasetRevision } : {}),
    ...(source.datasetSha256 ? { datasetSha256: source.datasetSha256 } : {}),
    adapter: normalizedPath(adapterPath),
    adapterSha256: sha256(adapterBytes),
    taskCount: manifest.tasks.filter((task) => task.source === id).length,
  });
}

const selectionRows = [...(manifest.tasks ?? [])]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((task) => ({
    id: task.id,
    source: task.source,
    upstreamId: task.upstreamId,
    upstreamRevision: task.upstreamRevision,
    ...(task.datasetRevision ? { datasetRevision: task.datasetRevision } : {}),
    sourceArtifactSha256: task.sourceArtifactSha256,
    validator: task.validator,
    repeats: task.repeats,
  }));
const validatorPath = resolve(repoRoot, "scripts/validate-public-corpus.mjs");
const validatorBytes = await readFile(validatorPath);
const lock = {
  schemaVersion: "1.0",
  corpus: manifest.corpus,
  manifest: normalizedPath(manifestPath),
  manifestSha256: sha256(manifestBytes),
  sourceCatalog: normalizedPath(catalogPath),
  sourceCatalogSha256: sha256(catalogBytes),
  publicCorpusValidator: normalizedPath(validatorPath),
  publicCorpusValidatorSha256: sha256(validatorBytes),
  taskCount: selectionRows.length,
  selectionSha256: sha256(JSON.stringify(selectionRows)),
  sources: sourceLocks,
  tasks: selectionRows,
};
const serialized = `${JSON.stringify(lock, null, 2)}\n`;

if (check) {
  const existing = await readFile(lockPath, "utf8");
  if (existing !== serialized) {
    throw new Error(`corpus lock mismatch: regenerate ${relative(dirname(lockPath), lockPath) || lockPath}`);
  }
  console.log(JSON.stringify({ valid: true, lock: normalizedPath(lockPath), taskCount: lock.taskCount, selectionSha256: lock.selectionSha256 }, null, 2));
} else {
  await writeFile(lockPath, serialized);
  console.log(JSON.stringify({ written: normalizedPath(lockPath), taskCount: lock.taskCount, selectionSha256: lock.selectionSha256 }, null, 2));
}

