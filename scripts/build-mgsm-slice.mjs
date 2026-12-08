#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const [sourceDir, outputArg, countArg] = process.argv.slice(2);
const outputPath = outputArg ?? "corpora/routerbench-public-v1-mgsm.json";
const requested = Number(countArg ?? 50);
if (!sourceDir || !Number.isInteger(requested) || requested < 10 || requested % 10 !== 0) {
  throw new Error("usage: node scripts/build-mgsm-slice.mjs <mgsm-dir> [output.json] [count divisible by 10]");
}
const revision = "452a21ad3dae5668c06ceeac21ff073e1e40f9be";
const seed = "routerbench-public-v1-2026-07";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const languages = ["bn", "de", "es", "fr", "ja", "ru", "sw", "te", "th", "zh"];
const files = new Set(await readdir(resolve(sourceDir)));
const rowsByLanguage = new Map();
for (const language of languages) {
  const filename = `mgsm_${language}.tsv`;
  if (!files.has(filename)) throw new Error(`missing ${filename}`);
  const rows = (await readFile(join(resolve(sourceDir), filename), "utf8")).trim().split(/\r?\n/).map((line, index) => {
    const tab = line.lastIndexOf("\t");
    if (tab < 0) throw new Error(`${filename}:${index + 1} has no answer column`);
    return { index, question: line.slice(0, tab), answer: line.slice(tab + 1) };
  });
  rowsByLanguage.set(language, rows);
}
const perLanguage = requested / languages.length;
const usedUnderlyingRows = new Set();
const selected = [];
for (const language of languages) {
  const candidates = rowsByLanguage.get(language)
    .filter((row) => !usedUnderlyingRows.has(row.index))
    .sort((a, b) => sha256(`${seed}:${language}:${a.index}`).localeCompare(sha256(`${seed}:${language}:${b.index}`)));
  const sample = candidates.slice(0, perLanguage);
  if (sample.length !== perLanguage) throw new Error(`not enough unique MGSM rows for ${language}`);
  for (const row of sample) {
    usedUnderlyingRows.add(row.index);
    selected.push({ language, ...row });
  }
}
const tasks = selected.map((row) => ({
  id: `mgsm-${row.language}-${String(row.index).padStart(3, "0")}`,
  public: true,
  source: "mgsm",
  upstreamId: `${row.language}:${row.index}`,
  upstreamRevision: revision,
  license: "CC-BY-4.0",
  licenseUrl: "https://github.com/google-research/url-nlp/tree/main/mgsm",
  taskDataLicenseReviewed: true,
  bucket: "multilingual",
  track: "core",
  domain: "grade-school-math",
  language: row.language,
  modality: "text",
  interaction: "single_turn",
  costClass: "low",
  split: "test",
  adaptation: "Add a language-neutral instruction to return the final numeric answer; preserve the translated problem.",
  validator: { kind: "exact", adapter: "mgsm", normalization: "last-number" },
  artifactRef: `https://raw.githubusercontent.com/google-research/url-nlp/${revision}/mgsm/mgsm_${row.language}.tsv#row=${row.index + 1}`,
  sourceArtifactSha256: sha256(row.question),
  repeats: 1,
  dimensions: ["multilingual", "math"],
}));
const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — MGSM multilingual slice",
  status: "public-source slice; not the complete 600-task release corpus",
  selection: {
    seed,
    algorithm: "five unique underlying MGSM problems per non-English language using stable SHA-256 ordering",
    generatedFromRevision: revision,
    selectedRows: tasks.length,
  },
  tasks,
};
await writeFile(resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, languages, sourceDir: basename(resolve(sourceDir)) }, null, 2));
