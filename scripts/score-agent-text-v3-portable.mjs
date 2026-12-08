#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { access, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";

const [runRootArg, outputArg] = process.argv.slice(2);
if (!runRootArg || !outputArg) {
  throw new Error("usage: score-agent-text-v3-portable.mjs <run-root> <output>");
}
const runRoot = resolve(runRootArg);
const output = resolve(outputArg);
const plan = JSON.parse(await readFile(resolve(runRoot, "run-plan.json"), "utf8"));
const jobs = [];
for (const job of plan.jobs ?? []) {
  const expectedName = `${job.taskId}.${job.policy}.json`;
  if (!job.source || basename(job.output) !== expectedName) {
    throw new Error(`run-plan identity/path contract failed: ${JSON.stringify(job)}`);
  }
  let resultPath = resolve(job.output);
  try { await access(resultPath); }
  catch { resultPath = resolve(runRoot, job.source, expectedName); }
  const row = JSON.parse(await readFile(resultPath, "utf8"));
  if (row.taskId !== job.taskId || row.policy !== job.policy || row.source !== job.source) {
    throw new Error(`result identity mismatch for ${resultPath}`);
  }
  jobs.push({ ...job, output: resultPath });
}

// Preserve the downloaded cloud run-plan byte-for-byte. The frozen scorer is
// invoked against a temporary plan whose only change is the environment path
// prefix, then the wrapper records both roots in the derived scorecard.
const temporaryRoot = await mkdtemp(resolve(tmpdir(), "routerbench-portable-score-"));
await writeFile(resolve(temporaryRoot, "run-plan.json"), `${JSON.stringify({ ...plan, jobs }, null, 2)}\n`);
const scorer = resolve("scripts/score-agent-text-v3.mjs");
const run = spawnSync(process.execPath, [scorer, temporaryRoot, output], {
  cwd: process.cwd(),
  encoding: "utf8",
});
if (![0, 2].includes(run.status)) {
  throw new Error(`frozen scorer failed (${run.status}): ${(run.stderr || run.stdout).slice(-4000)}`);
}
const scorecard = JSON.parse(await readFile(output, "utf8"));
scorecard.runRoot = runRoot;
scorecard.portablePlanResolution = {
  originalRunPlan: resolve(runRoot, "run-plan.json"),
  originalRunRoot: runRoot,
  resolvedJobs: jobs.length,
  frozenScorer: scorer,
};
await writeFile(output, `${JSON.stringify(scorecard, null, 2)}\n`);
console.log(JSON.stringify({ output, runRoot, rows: scorecard.rows, completeTriples: scorecard.threeArm?.completeTriples ?? null }));
process.exitCode = run.status;
