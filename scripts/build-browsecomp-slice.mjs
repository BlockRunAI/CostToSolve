#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseCsv } from "./lib/csv.mjs";

const [sourcePath, outputArg, countArg] = process.argv.slice(2);
const outputPath = outputArg ?? "corpora/routerbench-public-v1-browsecomp.json";
const requested = Number(countArg ?? 50);
if (!sourcePath || !Number.isInteger(requested) || requested < 10 || requested % 10) {
  throw new Error("usage: node scripts/build-browsecomp-slice.mjs <browse_comp_test_set.csv> [output.json] [count-multiple-of-10]");
}
const revision = "652c89d0ca9df547706735883097e9537d40dc47";
const datasetSha256 = "7b24471cd5b3eb2a46830a14802b5c029ea62f488ff75a0f88af7923d1454abf";
const seed = "routerbench-public-v1-2026-07";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const sourceText = await readFile(resolve(sourcePath), "utf8");
if (sha256(sourceText) !== datasetSha256) throw new Error("BrowseComp dataset SHA-256 does not match the locked official artifact");
const rows = parseCsv(sourceText);
const topics = ["Art", "Geography", "History", "Music", "Other", "Politics", "Science & technology", "Sports", "TV shows & movies", "Video games"];
const perTopic = requested / topics.length;
const selected = [];
for (const topic of topics) {
  const candidates = rows.filter((row) => row.problem_topic === topic)
    .sort((a, b) => sha256(`${seed}:${a.problem}`).localeCompare(sha256(`${seed}:${b.problem}`)));
  if (candidates.length < perTopic) throw new Error(`BrowseComp topic ${topic} has ${candidates.length} rows, need ${perTopic}`);
  selected.push(...candidates.slice(0, perTopic));
}
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const tasks = selected.map((row) => {
  const upstreamId = sha256(`${row.problem}:${row.answer}:${row.canary}`);
  return {
    id: `browsecomp-${upstreamId.slice(0, 16)}`,
    public: true,
    source: "browsecomp",
    upstreamId,
    upstreamRevision: revision,
    license: "MIT",
    licenseUrl: "https://github.com/openai/simple-evals/blob/main/LICENSE",
    taskDataLicenseReviewed: true,
    bucket: "web_research",
    track: "agent",
    domain: `web-research-${slug(row.problem_topic)}`,
    language: "en",
    modality: "text",
    interaction: "agent_session",
    costClass: "high",
    split: "test",
    adaptation: "Preserve the official decrypted question and answer; provide a fixed browser/search tool contract and require citations in the agent trace.",
    validator: {
      kind: "judge_rubric", adapter: "browsecomp", judgeCount: 2,
      adjudication: "exact normalized answer match wins; otherwise two fixed independent graders with blinded disagreement adjudication",
    },
    artifactRef: "https://openaipublic.blob.core.windows.net/simple-evals/browse_comp_test_set.csv",
    sourceArtifactSha256: upstreamId,
    repeats: 3,
    dimensions: ["web", "search", "research", row.problem_topic],
  };
});
const manifest = {
  schemaVersion: "2.0",
  corpus: "RouterBench Public v1 — BrowseComp research slice",
  status: "public-source slice; not the complete 600-task release corpus",
  selection: {
    seed,
    algorithm: `stable SHA-256 sample of ${perTopic} tasks from each of ten BrowseComp topics`,
    generatedFromRevision: revision,
    datasetSha256,
    sourceRows: rows.length,
    selectedRows: tasks.length,
  },
  tasks: tasks.sort((a, b) => a.id.localeCompare(b.id)),
};
await writeFile(resolve(outputPath), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ output: resolve(outputPath), tasks: tasks.length, topics }, null, 2));
