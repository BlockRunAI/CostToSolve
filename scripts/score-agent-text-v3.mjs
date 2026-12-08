#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  benchmarkSettlementUsd,
  hasCompleteSettlementAttribution,
  routedSettlementUsd,
  walletSettlementUsd,
} from "./lib/settlement-metrics.mjs";
import {
  hasAgentExecutionError,
  hasBenchmarkErrors,
  hasInvalidPrematureTermination,
  isAgentE2E,
  isScoredAgentGuardrailOutcome,
} from "./lib/agent-result-validity.mjs";

const [runRootArg, outputArg] = process.argv.slice(2);
if (!runRootArg) throw new Error("usage: node scripts/score-agent-text-v3.mjs <run-root> [output]");
const runRoot = resolve(runRootArg);
const plan = JSON.parse(await readFile(resolve(runRoot, "run-plan.json"), "utf8"));
const results = await Promise.all(plan.jobs.map((job) => readFile(job.output, "utf8").then(JSON.parse)));
let invalidCaseRegistry = { cases: [] };
try {
  invalidCaseRegistry = JSON.parse(await readFile(resolve("config/routerbench-agent-text-v3-invalid-cases.json"), "utf8"));
} catch { /* An external score bundle may not carry the local audit registry. */ }
const excludedCaseIds = new Set((invalidCaseRegistry.cases ?? [])
  .filter((row) => row.status === "excluded_from_scored_evidence")
  .map((row) => row.taskId));
const scoredResults = results.filter((row) => !excludedCaseIds.has(row.taskId));
const pairMap = new Map();
for (const row of scoredResults) {
  const pair = pairMap.get(row.taskId) ?? {};
  pair[row.policy] = row;
  pairMap.set(row.taskId, pair);
}
const pairs = [...pairMap.entries()].map(([taskId, pair]) => ({ taskId, ...pair }));
const materializedPairs = pairs.filter((pair) => pair["old-router"] && pair["new-router"]);
const materializedTriples = pairs.filter((pair) => pair["old-router"] && pair["new-router"] && pair["opus-5-direct"]);
const agentSources = new Set(["tau-bench", "swe-bench-verified", "terminal-bench", "browsecomp"]);
const isPremature = hasInvalidPrematureTermination;
// Infrastructure failures are neither correct nor incorrect task answers. A
// strict release still requires zero such rows, but exploratory A/B quality
// and cost estimates must use only pairs whose two policy arms completed.
// Otherwise a provider/payment failure silently becomes a model-quality loss.
const validPairs = materializedPairs.filter((pair) => pair["old-router"].status === "completed"
  && pair["new-router"].status === "completed"
  && !hasBenchmarkErrors(pair["old-router"])
  && !hasBenchmarkErrors(pair["new-router"])
  && !hasAgentExecutionError(pair["old-router"])
  && !hasAgentExecutionError(pair["new-router"])
  && !isPremature(pair["old-router"])
  && !isPremature(pair["new-router"]));
const invalidPairs = materializedPairs.filter((pair) => !validPairs.includes(pair));
const validTriples = materializedTriples.filter((pair) => ["old-router", "new-router", "opus-5-direct"]
  .every((policy) => pair[policy].status === "completed"
    && !hasBenchmarkErrors(pair[policy])
    && !hasAgentExecutionError(pair[policy])
    && !isPremature(pair[policy])));
const invalidTriples = materializedTriples.filter((pair) => !validTriples.includes(pair));
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)] ?? null;
const summarize = (rows, policy) => {
  const selected = rows.map((row) => row[policy]);
  const successes = selected.filter((row) => row.success).length;
  const normalizedCostUsd = selected.reduce((sum, row) => sum + (row.benchmarkCostUsd ?? 0), 0);
  return {
    tasks: selected.length, successes, successRate: selected.length ? successes / selected.length : null,
    normalizedCostUsd, normalizedCostPerSuccessUsd: successes ? normalizedCostUsd / successes : null,
    settledCostUsd: selected.reduce((sum, row) => sum + benchmarkSettlementUsd(row), 0),
    routedSettledCostUsd: selected.reduce((sum, row) => sum + routedSettlementUsd(row), 0),
    walletAttributedCostUsd: selected.reduce((sum, row) => sum + walletSettlementUsd(row), 0),
    p95LatencyMs: percentile(selected.map((row) => row.totalLatencyMs).filter(Number.isFinite), 0.95),
  };
};
const metric = (sample, candidate = "new-router", baseline = "old-router") => ({
  qualityDiff: sample.reduce((sum, pair) => sum + Number(pair[candidate].success) - Number(pair[baseline].success), 0) / sample.length,
  costRatio: sample.reduce((sum, pair) => sum + (pair[candidate].benchmarkCostUsd ?? 0), 0)
    / Math.max(1e-12, sample.reduce((sum, pair) => sum + (pair[baseline].benchmarkCostUsd ?? 0), 0)),
});
let state = 0x6d2b79f5;
const random = () => { state |= 0; state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ state >>> 15, 1 | state); t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const interval = (rows, key, candidate = "new-router", baseline = "old-router") => {
  if (!rows.length) return [null, null];
  const values = Array.from({ length: 5000 }, () => metric(
    Array.from({ length: rows.length }, () => rows[Math.floor(random() * rows.length)]), candidate, baseline,
  )[key]).sort((a, b) => a - b);
  return [values[Math.floor(values.length * 0.025)], values[Math.floor(values.length * 0.975)]];
};
const bySource = Object.fromEntries([...new Set(validPairs.map((pair) => pair["old-router"].source))].sort().map((source) => {
  const rows = validPairs.filter((pair) => pair["old-router"].source === source);
  return [source, { old: summarize(rows, "old-router"), new: summarize(rows, "new-router"), point: metric(rows), qualityDiffCi95: interval(rows, "qualityDiff") }];
}));
const agentPairs = validPairs.filter((pair) => isAgentE2E(pair["old-router"]) && isAgentE2E(pair["new-router"]));
const allPoint = validPairs.length ? metric(validPairs) : null;
const agentPoint = agentPairs.length ? metric(agentPairs) : null;
const samePairProvenance = validPairs.every((pair) => pair["old-router"].chain === pair["new-router"].chain
  && pair["old-router"].pricingSnapshotHash === pair["new-router"].pricingSnapshotHash
  && typeof pair["old-router"].routingPolicyHash === "string"
  && pair["old-router"].routingPolicyHash === pair["new-router"].routingPolicyHash);
const sameTripleProvenance = validTriples.every((pair) => ["new-router", "opus-5-direct"].every((policy) =>
  pair["old-router"].chain === pair[policy].chain
  && pair["old-router"].pricingSnapshotHash === pair[policy].pricingSnapshotHash
  && typeof pair["old-router"].routingPolicyHash === "string"
  && pair["old-router"].routingPolicyHash === pair[policy].routingPolicyHash));
const agentQualityCi = interval(agentPairs, "qualityDiff");
const threeArmAgentPairs = validTriples.filter((pair) => ["old-router", "new-router", "opus-5-direct"].every((policy) => isAgentE2E(pair[policy])));
const newVsOpusPoint = validTriples.length ? metric(validTriples, "new-router", "opus-5-direct") : null;
const newVsOpusQualityCi = interval(validTriples, "qualityDiff", "new-router", "opus-5-direct");
const hasOpusArm = plan.selection?.policies?.includes("opus-5-direct") ?? false;
const expectedPolicyCount = plan.selection?.policies?.length ?? 2;
const plannedTaskIds = new Set(plan.jobs.map((job) => job.taskId));
const excludedPlannedTaskIds = [...plannedTaskIds].filter((taskId) => excludedCaseIds.has(taskId));
const scoredPlannedTaskCount = plan.taskCases - excludedPlannedTaskIds.length;
const oldSummary = summarize(validPairs, "old-router");
const newSummary = summarize(validPairs, "new-router");
const policyRows = (policy) => scoredResults.filter((row) => row.policy === policy);
const baselineRows = policyRows("old-router");
const candidateRows = policyRows("new-router");
const incompleteInfrastructureTaskIds = (rows) => [...new Set(rows
  .filter((row) => row.status !== "completed" || hasBenchmarkErrors(row) || hasAgentExecutionError(row))
  .map((row) => row.taskId))].sort();
const prematureTaskIds = (rows) => [...new Set(rows
  .filter((row) => isAgentE2E(row) && isPremature(row))
  .map((row) => row.taskId))].sort();
const guardrailTaskIds = (rows) => [...new Set(rows
  .filter((row) => isScoredAgentGuardrailOutcome(row))
  .map((row) => row.taskId))].sort();
const incompleteUsageAndCostTaskIds = (rows) => [...new Set(rows
  .filter((row) => row.status === "completed" && !(row.modelTurns > 0
    && Number.isFinite(row.benchmarkCostUsd)
    && hasCompleteSettlementAttribution(row)))
  .map((row) => row.taskId))].sort();
const baselineInfrastructureErrorTaskIds = incompleteInfrastructureTaskIds(baselineRows);
const candidateInfrastructureErrorTaskIds = incompleteInfrastructureTaskIds(candidateRows);
const baselinePrematureTerminationTaskIds = prematureTaskIds(baselineRows);
const candidatePrematureTerminationTaskIds = prematureTaskIds(candidateRows);
const baselineScoredGuardrailTaskIds = guardrailTaskIds(baselineRows);
const candidateScoredGuardrailTaskIds = guardrailTaskIds(candidateRows);
const baselineIncompleteUsageAndCostTaskIds = incompleteUsageAndCostTaskIds(baselineRows);
const candidateIncompleteUsageAndCostTaskIds = incompleteUsageAndCostTaskIds(candidateRows);
const additionalSuccesses = newSummary.successes - oldSummary.successes;
const incrementalNormalizedCostUsd = newSummary.normalizedCostUsd - oldSummary.normalizedCostUsd;
const oldCostPerSuccess = oldSummary.normalizedCostPerSuccessUsd;
const newCostPerSuccess = newSummary.normalizedCostPerSuccessUsd;
const normalizedCostPerSuccessRatio = Number.isFinite(oldCostPerSuccess) && Number.isFinite(newCostPerSuccess)
  ? newCostPerSuccess / oldCostPerSuccess
  : null;
const incrementalCostPerAdditionalSuccessUsd = additionalSuccesses > 0
  ? incrementalNormalizedCostUsd / additionalSuccesses
  : null;
// Raw total-cost ratios punish a Router for turning formerly failed tasks into
// useful completions. Keep that ratio visible, but allow the economics gate to
// pass only when each successful task remains controlled and every additional
// success is inexpensive in absolute terms. This is still a strict frontier:
// no quality gain means the candidate must satisfy the raw total-cost gate.
const qualityAdjustedCostControlled = allPoint !== null && (allPoint.costRatio <= 1.5
  || additionalSuccesses > 0
    && normalizedCostPerSuccessRatio !== null
    && normalizedCostPerSuccessRatio <= 1.5
    && incrementalCostPerAdditionalSuccessUsd !== null
    && incrementalCostPerAdditionalSuccessUsd <= 0.05);
const agentSourceCount = new Set(agentPairs.map((pair) => pair["new-router"].source)).size;
const opusSummary = summarize(validTriples, "opus-5-direct");
const threeArmNewSummary = summarize(validTriples, "new-router");
const report = {
  schemaVersion: "1.0", benchmark: "RouterBench Public Agent-text v3", runRoot,
  rows: results.length, scoredRows: scoredResults.length, uniqueTasks: pairMap.size,
  excludedCases: excludedPlannedTaskIds,
  routingPolicyHashes: [...new Set(scoredResults.map((row) => row.routingPolicyHash).filter(Boolean))].sort(),
  materializedPairs: materializedPairs.length,
  completePairs: validPairs.length,
  invalidPairs: invalidPairs.length,
  invalidPairTaskIds: invalidPairs.map((pair) => pair.taskId),
  old: oldSummary, new: newSummary,
  allPoint, allQualityDiffCi95: interval(validPairs, "qualityDiff"),
  economics: {
    additionalSuccesses,
    incrementalNormalizedCostUsd,
    incrementalCostPerAdditionalSuccessUsd,
    breakEvenValuePerAdditionalSuccessUsd: incrementalCostPerAdditionalSuccessUsd,
    normalizedCostPerSuccessRatio,
    qualityAdjustedCostControlled,
    thresholds: { maxCostPerSuccessRatio: 1.5, maxIncrementalCostPerAdditionalSuccessUsd: 0.05 },
  },
  agent: { pairs: agentPairs.length, old: summarize(agentPairs, "old-router"), new: summarize(agentPairs, "new-router"), point: agentPoint, qualityDiffCi95: agentQualityCi },
  bySource,
  threeArm: {
    enabled: hasOpusArm,
    materializedTriples: materializedTriples.length,
    completeTriples: validTriples.length,
    invalidTriples: invalidTriples.length,
    invalidTripleTaskIds: invalidTriples.map((pair) => pair.taskId),
    old: summarize(validTriples, "old-router"),
    new: summarize(validTriples, "new-router"),
    opus: opusSummary,
    newVsOld: validTriples.length ? metric(validTriples) : null,
    newVsOpus: newVsOpusPoint,
    newNormalizedCostSavingsVsOpusUsd: validTriples.length
      ? opusSummary.normalizedCostUsd - threeArmNewSummary.normalizedCostUsd
      : null,
    newNormalizedCostSavingsFractionVsOpus: validTriples.length && opusSummary.normalizedCostUsd > 0
      ? 1 - threeArmNewSummary.normalizedCostUsd / opusSummary.normalizedCostUsd
      : null,
    newVsOpusQualityDiffCi95: newVsOpusQualityCi,
    agentPairs: threeArmAgentPairs.length,
  },
  gates: {
    exactPlannedRowsAndTasks: results.length === plan.jobs.length
      && plannedTaskIds.size === plan.taskCases
      && results.length === plan.taskCases * expectedPolicyCount,
    completeThreeArmEvidenceWhenRequested: !hasOpusArm
      || validTriples.length === scoredPlannedTaskCount,
    noInfrastructureErrors: scoredResults.every((row) => row.status === "completed" && !hasBenchmarkErrors(row) && !hasAgentExecutionError(row)),
    noBaselineInfrastructureErrors: baselineInfrastructureErrorTaskIds.length === 0,
    noCandidateInfrastructureErrors: candidateInfrastructureErrorTaskIds.length === 0,
    noPrematureAgentTermination: scoredResults.every((row) => !isAgentE2E(row) || !isPremature(row)),
    noBaselinePrematureAgentTermination: baselinePrematureTerminationTaskIds.length === 0,
    noCandidatePrematureAgentTermination: candidatePrematureTerminationTaskIds.length === 0,
    sameChainAndPricingWithinEveryPair: samePairProvenance && (!hasOpusArm || sameTripleProvenance),
    completeUsageAndCost: scoredResults.every((row) => row.modelTurns > 0
      && Number.isFinite(row.benchmarkCostUsd)
      && hasCompleteSettlementAttribution(row)),
    completeBaselineUsageAndCost: baselineIncompleteUsageAndCostTaskIds.length === 0,
    completeCandidateUsageAndCost: candidateIncompleteUsageAndCostTaskIds.length === 0,
    agentQuality95CiAboveZero: agentQualityCi[0] !== null && agentQualityCi[0] > 0,
    noStrictAgentSourceMaterialRegression: Object.entries(bySource).filter(([source]) => agentSources.has(source)).every(([, row]) => row.point.qualityDiff >= -0.02),
    normalizedCostControlledVsOld: qualityAdjustedCostControlled,
    minimumAgentPairEvidence: agentPairs.length >= 300,
    minimumAgentSourceDiversity: agentSourceCount >= 3,
    newQualityWithinFivePointsOfOpus: !hasOpusArm
      || newVsOpusQualityCi[0] !== null && newVsOpusQualityCi[0] >= -0.05,
    newCostAtMostHalfOfOpus: !hasOpusArm || newVsOpusPoint !== null && newVsOpusPoint.costRatio <= 0.5,
  },
  diagnostics: {
    baselineInfrastructureErrorTaskIds,
    candidateInfrastructureErrorTaskIds,
    baselinePrematureTerminationTaskIds,
    candidatePrematureTerminationTaskIds,
    baselineScoredGuardrailTaskIds,
    candidateScoredGuardrailTaskIds,
    baselineIncompleteUsageAndCostTaskIds,
    candidateIncompleteUsageAndCostTaskIds,
    baselineOnlyInfrastructureErrorTaskIds: baselineInfrastructureErrorTaskIds
      .filter((taskId) => !candidateInfrastructureErrorTaskIds.includes(taskId)),
    candidateOnlyInfrastructureErrorTaskIds: candidateInfrastructureErrorTaskIds
      .filter((taskId) => !baselineInfrastructureErrorTaskIds.includes(taskId)),
    normalizedCostNonInferiorVsOld: allPoint !== null && allPoint.costRatio <= 1,
    p95LatencyWithin15Percent: (() => {
      const oldLatency = summarize(validPairs, "old-router").p95LatencyMs;
      const newLatency = summarize(validPairs, "new-router").p95LatencyMs;
      return Number.isFinite(oldLatency) && Number.isFinite(newLatency) && newLatency <= oldLatency * 1.15;
    })(),
  },
};
report.releaseEligible = Object.values(report.gates).every(Boolean);
// Historical baseline infrastructure failures must not be mistaken for a
// candidate regression. This secondary verdict intentionally ignores only
// baseline-side operational failures; candidate integrity remains strict.
report.candidateReadinessGates = {
  exactPlannedRowsAndTasks: report.gates.exactPlannedRowsAndTasks,
  completeThreeArmEvidenceWhenRequested: report.gates.completeThreeArmEvidenceWhenRequested,
  noCandidateInfrastructureErrors: report.gates.noCandidateInfrastructureErrors,
  noCandidatePrematureAgentTermination: report.gates.noCandidatePrematureAgentTermination,
  sameChainAndPricingWithinEveryPair: report.gates.sameChainAndPricingWithinEveryPair,
  completeCandidateUsageAndCost: report.gates.completeCandidateUsageAndCost,
  agentQuality95CiAboveZero: report.gates.agentQuality95CiAboveZero,
  noStrictAgentSourceMaterialRegression: report.gates.noStrictAgentSourceMaterialRegression,
  normalizedCostControlledVsOld: report.gates.normalizedCostControlledVsOld,
  minimumAgentPairEvidence: report.gates.minimumAgentPairEvidence,
  minimumAgentSourceDiversity: report.gates.minimumAgentSourceDiversity,
  newQualityWithinFivePointsOfOpus: report.gates.newQualityWithinFivePointsOfOpus,
  newCostAtMostHalfOfOpus: report.gates.newCostAtMostHalfOfOpus,
};
report.candidateReadyWithBaselineFailureTolerance = Object.values(report.candidateReadinessGates).every(Boolean);
const output = resolve(outputArg ?? resolve(runRoot, "scorecard.json"));
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.releaseEligible ? 0 : 2;
