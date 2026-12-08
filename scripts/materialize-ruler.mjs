#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const [repoArg, invocationsArg, outputArg, pythonArg = ".venv/bin/python"] = process.argv.slice(2);
if (!repoArg || !invocationsArg || !outputArg) {
  throw new Error("usage: node scripts/materialize-ruler.mjs <RULER-repo> <invocations.jsonl> <materialized.jsonl> [python]");
}
const repo = resolve(repoArg);
const invocations = (await readFile(resolve(invocationsArg), "utf8")).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
const scratch = resolve("tmp/ruler-generated");
const nltkData = resolve("tmp/nltk_data");
const compatibilityPath = resolve("scripts/ruler-compat");
const output = [];
for (const [index, invocation] of invocations.entries()) {
  const saveDir = join(scratch, invocation.id);
  await mkdir(saveDir, { recursive: true });
  execFileSync(resolve(pythonArg), [
    "prepare.py", "--save_dir", saveDir, "--benchmark", "synthetic",
    "--task", invocation.family, "--tokenizer_path", "cl100k_base",
    "--tokenizer_type", "openai", "--max_seq_length", String(invocation.contextTokens),
    "--num_samples", "1", "--random_seed", String(invocation.randomSeed),
    "--model_template_type", "base",
  ], {
    cwd: join(repo, "scripts/data"),
    stdio: index === 0 ? "inherit" : "ignore",
    // The selected fully synthetic RULER families do not use sentence
    // tokenization. The pinned prepare script probes for punkt globally, so
    // point it at the benchmark-local sentinel instead of performing an
    // unrelated network download during reproducibility setup.
    env: {
      ...process.env,
      NLTK_DATA: nltkData,
      PATH: `${dirname(resolve(pythonArg))}:${process.env.PATH ?? ""}`,
      PYTHONPATH: `${compatibilityPath}:${process.env.PYTHONPATH ?? ""}`,
    },
  });
  const generatedRows = (await readFile(join(saveDir, invocation.family, "validation.jsonl"), "utf8"))
    .trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  if (generatedRows.length !== 1) throw new Error(`RULER ${invocation.id} generated ${generatedRows.length} rows`);
  const row = generatedRows[0];
  output.push({
    id: invocation.id,
    source: "ruler",
    upstreamId: `${invocation.family}:${invocation.contextTokens}:${invocation.randomSeed}`,
    prompt: `${row.input}${row.answer_prefix ?? ""}`,
    family: invocation.family,
    contextTokens: invocation.contextTokens,
    randomSeed: invocation.randomSeed,
    generatedTokenLength: row.length,
    validator: { kind: "ruler_string_match_all", answers: row.outputs },
  });
}
await mkdir(dirname(resolve(outputArg)), { recursive: true });
await writeFile(resolve(outputArg), `${output.map((row) => JSON.stringify(row)).join("\n")}\n`);
console.log(JSON.stringify({ output: resolve(outputArg), tasks: output.length }, null, 2));
