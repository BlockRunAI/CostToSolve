#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const [repoArg, manifestArg, outputArg] = process.argv.slice(2);
if (!repoArg || !manifestArg || !outputArg) throw new Error("usage: node scripts/adapters/ruler.mjs <RULER-repo> <manifest.json> <invocations.jsonl>");
const revision = "c3f5e3b4f87f97e048793bb510a3a6b19a46bf3a";
const yaml = await readFile(join(resolve(repoArg), "scripts/synthetic.yaml"));
const yamlSha256 = createHash("sha256").update(yaml).digest("hex");
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const manifest = JSON.parse(await readFile(resolve(manifestArg), "utf8"));
const invocations = [];
for (const task of manifest.tasks) {
  if (task.source !== "ruler") continue;
  const [family, contextTokensText, randomSeedText] = task.upstreamId.split(":");
  if (!yaml.toString("utf8").includes(`${family}:`) || sha256(`${revision}:${yamlSha256}:${task.upstreamId}`) !== task.sourceArtifactSha256) {
    throw new Error(`source mismatch for ${task.id}`);
  }
  const contextTokens = Number(contextTokensText);
  const randomSeed = Number(randomSeedText);
  invocations.push({
    id: task.id,
    source: "ruler",
    revision,
    family,
    contextTokens,
    randomSeed,
    trials: task.repeats,
    command: `python scripts/data/prepare.py --save_dir <scratch> --benchmark synthetic --task ${family} --tokenizer_path cl100k_base --tokenizer_type openai --max_seq_length ${contextTokens} --num_samples 1 --random_seed ${randomSeed} --model_template_type base`,
    executionContract: "official pinned RULER generator and exact-match evaluator; generated prompt is scratch-only",
  });
}
await writeFile(resolve(outputArg), `${invocations.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputArg), tasks: invocations.length }, null, 2));

