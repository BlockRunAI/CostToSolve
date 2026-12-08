#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const manifestPath = args[0];
if (!manifestPath) throw new Error("usage: node scripts/audit-corpus.mjs <manifest.json> [config.json] [--json output.json]");
const configPath = args[1]?.startsWith("--") ? undefined : args[1];
const outputIndex = args.indexOf("--json");
const outputPath = outputIndex >= 0 ? args[outputIndex + 1] : undefined;
const [manifest, config] = await Promise.all([
  readFile(resolve(manifestPath), "utf8").then(JSON.parse),
  readFile(resolve(configPath ?? new URL("../config/routerbench-public-v1.json", import.meta.url)), "utf8").then(JSON.parse),
]);
const tasks = manifest.tasks ?? [];
const countBy = (field) => Object.fromEntries(
  [...new Set(tasks.map((task) => task[field] ?? "unknown"))].sort().map((value) => [value, tasks.filter((task) => (task[field] ?? "unknown") === value).length]),
);
const share = (count) => tasks.length ? count / tasks.length : 0;
const agentBuckets = new Set(["agent_session", "code_agent", "terminal_agent", "web_research"]);
const executableKinds = new Set(["exact", "regex", "json_schema", "upstream_executable", "tests", "tool_trace"]);
const agentTasks = tasks.filter((task) => task.track === "agent" || agentBuckets.has(task.bucket) || task.interaction === "agent_session").length;
const executableTasks = tasks.filter((task) => executableKinds.has(task.validator?.kind)).length;
const repeatedTasks = tasks.filter((task) => (task.repeats ?? 1) >= 3).length;
const sourceCounts = countBy("source");
const domainCounts = countBy("domain");
const maximumShare = (counts) => Math.max(0, ...Object.values(counts)) / Math.max(1, tasks.length);
const plannedSuites = config.tracks.flatMap((track) => track.suites.map((suite) => ({ ...suite, track: track.id })));
const coverage = plannedSuites.map((suite) => {
  const actual = tasks.filter((task) => task.source === suite.source && task.track === suite.track).length;
  return { ...suite, actual, deficit: Math.max(0, suite.target - actual), complete: actual >= suite.target };
});
const gates = {
  minimumTaskCount: tasks.length >= config.releaseGates.minimumTaskCount,
  minimumAgentTaskShare: share(agentTasks) >= config.releaseGates.minimumAgentTaskShare,
  minimumExecutableValidatorShare: share(executableTasks) >= config.releaseGates.minimumExecutableValidatorShare,
  minimumThreeRunTaskShare: share(repeatedTasks) >= config.releaseGates.minimumThreeRunTaskShare,
  minimumLanguages: Object.keys(countBy("language")).filter((item) => item !== "unknown").length >= config.minimumLanguages,
  maximumSingleSourceShare: maximumShare(sourceCounts) <= config.maximumSingleSourceShare,
  maximumSingleDomainShare: maximumShare(domainCounts) <= config.maximumSingleDomainShare,
  everyPlannedSuiteComplete: coverage.every((item) => item.complete),
};
const evidenceGatesNotEvaluated = [
  "requireCompleteOutcomeMatrix", "requireFixedPremium", "requireFixedEconomy",
  "requireOracle", "requireActualSettlementCost", "requireTaskClusterConfidenceIntervals",
].filter((gate) => config.releaseGates[gate] === true);
const corpusDefinitionReady = Object.values(gates).every(Boolean);
const report = {
  schemaVersion: "1.0",
  corpus: manifest.corpus ?? "unnamed",
  taskCount: tasks.length,
  distributions: {
    tracks: countBy("track"), buckets: countBy("bucket"), sources: sourceCounts,
    domains: domainCounts, languages: countBy("language"), modalities: countBy("modality"),
    interactions: countBy("interaction"), costClasses: countBy("costClass"),
  },
  quality: {
    agentTaskShare: share(agentTasks), executableValidatorShare: share(executableTasks),
    threeRunTaskShare: share(repeatedTasks), maximumSingleSourceShare: maximumShare(sourceCounts),
    maximumSingleDomainShare: maximumShare(domainCounts),
  },
  coverage,
  gates,
  corpusDefinitionReady,
  evidenceGatesNotEvaluated,
  benchmarkEvidenceReady: null,
  note: "This audit covers corpus composition only. Router release evidence additionally requires a complete measured outcome matrix, fixed-model baselines, Oracle, settlement cost and confidence intervals.",
};
if (outputPath) await writeFile(resolve(outputPath), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.corpusDefinitionReady ? 0 : 2;
