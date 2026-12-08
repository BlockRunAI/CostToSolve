#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const [repoArg, outputArg] = process.argv.slice(2);
if (!repoArg || !outputArg) throw new Error("usage: node scripts/build-ruler-slice.mjs <RULER-repo> <output.json>");
const revision = "c3f5e3b4f87f97e048793bb510a3a6b19a46bf3a";
const seedName = "routerbench-public-v1-2026-07";
const yamlPath = join(resolve(repoArg), "scripts/synthetic.yaml");
const yaml = await readFile(yamlPath);
const yamlSha256 = createHash("sha256").update(yaml).digest("hex");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const families = ["niah_single_1", "vt", "cwe", "fwe"];
const contextLengths = [8192, 32768, 131072];
const seeds = [41, 42, 43, 44, 45];
const tasks = [];
for (const family of families) {
  if (!yaml.toString("utf8").includes(`${family}:`)) throw new Error(`pinned RULER config is missing ${family}`);
  for (const contextTokens of contextLengths) {
    for (const randomSeed of seeds) {
      const upstreamId = `${family}:${contextTokens}:${randomSeed}`;
      tasks.push({
        id: `ruler-${family.replaceAll("_", "-")}-${contextTokens}-${randomSeed}`,
        public: true,
        source: "ruler",
        upstreamId,
        upstreamRevision: revision,
        license: "Apache-2.0",
        licenseUrl: "https://github.com/NVIDIA/RULER/blob/main/LICENSE",
        taskDataLicenseReviewed: true,
        bucket: "long_context",
        track: "context-multimodal",
        domain: `long-context-${family.replaceAll("_", "-")}`,
        language: "en",
        modality: "text",
        interaction: "single_turn",
        costClass: "medium",
        split: "synthetic-test",
        adaptation: "Generate one official RULER synthetic sample with the pinned task config, OpenAI tokenizer and recorded seed/length.",
        validator: { kind: "upstream_executable", adapter: "ruler", family, contextTokens, randomSeed },
        artifactRef: `https://github.com/NVIDIA/RULER/blob/${revision}/scripts/synthetic.yaml#${family}`,
        sourceArtifactSha256: sha256(`${revision}:${yamlSha256}:${upstreamId}`),
        repeats: 1,
        dimensions: ["long-context", family, `${contextTokens}-tokens`],
      });
    }
  }
}
tasks.sort((a, b) => a.id.localeCompare(b.id));
const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — RULER long-context slice",
  selection: {
    seed: seedName,
    algorithm: "Cartesian lock: four official synthetic task families × 8K/32K/128K × five recorded random seeds",
    generatedFromRevision: revision,
  },
  tasks,
};
await writeFile(resolve(outputArg), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputArg), tasks: tasks.length, families, contextLengths, seeds }, null, 2));

