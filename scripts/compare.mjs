import { readFile } from "node:fs/promises";

const fixturePath = process.argv[2];
if (!fixturePath) throw new Error("Usage: node scripts/compare.mjs <fixture.json>");
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const outcomeByKey = new Map(fixture.outcomes.map((o) => [`${o.taskId}:${o.model}`, o]));
const taskIds = fixture.tasks.map((task) => task.id);

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
}

function utility(outcome) {
  // A transparent initial utility for oracle/regret. Production calibration may
  // replace weights, but task success always dominates cost and latency.
  return (outcome.success ? 1 : 0) - outcome.costUsd * 2 - outcome.totalLatencyMs / 1_000_000;
}

function summarize(router) {
  const selected = fixture.decisions.filter((decision) => decision.router === router);
  if (selected.length !== taskIds.length) throw new Error(`${router} has incomplete decisions`);
  const outcomes = selected.map((decision) => {
    const result = outcomeByKey.get(`${decision.taskId}:${decision.model}`);
    if (!result) throw new Error(`Missing outcome for ${decision.taskId}:${decision.model}`);
    return result;
  });
  const successes = outcomes.filter((outcome) => outcome.success);
  const oracleUtility = taskIds.reduce((total, taskId) => {
    const taskOutcomes = fixture.outcomes.filter((outcome) => outcome.taskId === taskId && outcome.constraintCompliant);
    return total + Math.max(...taskOutcomes.map(utility));
  }, 0);
  const selectedUtility = outcomes.reduce((total, outcome) => total + utility(outcome), 0);
  return {
    router,
    successRate: successes.length / outcomes.length,
    costPerSuccess: successes.length ? outcomes.reduce((sum, outcome) => sum + outcome.costUsd, 0) / successes.length : Infinity,
    p95LatencyMs: percentile(outcomes.map((outcome) => outcome.totalLatencyMs), 0.95),
    toolSchemaValidRate: outcomes.filter((outcome) => outcome.toolSchemaValid).length / outcomes.length,
    constraintComplianceRate: outcomes.filter((outcome) => outcome.constraintCompliant).length / outcomes.length,
    regret: oracleUtility - selectedUtility
  };
}

for (const router of [...new Set(fixture.decisions.map((decision) => decision.router))]) {
  const result = summarize(router);
  console.log(`${result.router}\n${JSON.stringify(result, null, 2)}\n`);
}
