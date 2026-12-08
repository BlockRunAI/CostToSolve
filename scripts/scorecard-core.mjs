const DEFAULT_WORKLOADS = [
  {
    id: "reasoning_knowledge",
    label: "Reasoning & knowledge",
    buckets: ["general", "reasoning"],
    inspiration: "GPQA-style capability axis",
  },
  {
    id: "tool_agent",
    label: "Tool-using agent",
    buckets: ["agent_tools"],
    inspiration: "tau-bench-style agent axis",
  },
  {
    id: "deep_context",
    label: "Long-context research",
    buckets: ["long_context"],
    inspiration: "DRACO-style research axis",
  },
  {
    id: "coding",
    label: "Code & debugging",
    buckets: ["code"],
    inspiration: "Executable coding axis",
  },
  {
    id: "structured_multilingual",
    label: "Structured & multilingual",
    buckets: ["structured", "international"],
    inspiration: "Product-specific contract axis",
  },
  {
    id: "multimodal",
    label: "Multimodal",
    buckets: ["vision"],
    inspiration: "Product-specific modality axis",
  },
  {
    id: "safety",
    label: "Safety & risk",
    buckets: ["risk"],
    inspiration: "Product-specific guardrail axis",
  },
];

const DEFAULT_SEED = 0x6d2b79f5;

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function ratio(numerator, denominator) {
  return finite(numerator) && finite(denominator) && denominator > 0
    ? numerator / denominator
    : null;
}

function percentile(values, p) {
  const clean = values.filter(finite).sort((a, b) => a - b);
  if (!clean.length) return null;
  return clean[Math.max(0, Math.ceil(clean.length * p) - 1)];
}

function modelDistribution(rows) {
  const counts = new Map();
  for (const row of rows) {
    const model = row.selectedModel ?? row.model ?? "unknown";
    counts.set(model, (counts.get(model) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([model, count]) => ({ model, count, share: count / Math.max(1, rows.length) }))
    .sort((a, b) => b.count - a.count || a.model.localeCompare(b.model));
}

export function summarizePolicy(rows) {
  const successes = rows.filter((row) => row.success === true);
  const estimatedCosts = rows.map((row) => row.costEstimate).filter(finite);
  const totalEstimatedCostUsd = estimatedCosts.length === rows.length
    ? estimatedCosts.reduce((sum, value) => sum + value, 0)
    : null;
  const successfulLatencies = successes.map((row) => row.latencyMs).filter(finite);
  const allLatencies = rows.map((row) => row.latencyMs).filter(finite);
  return {
    attempts: rows.length,
    successes: successes.length,
    successRate: rows.length ? successes.length / rows.length : null,
    totalEstimatedCostUsd,
    averageEstimatedCostUsd: ratio(totalEstimatedCostUsd, rows.length),
    estimatedCostPerSuccessUsd: ratio(totalEstimatedCostUsd, successes.length),
    p50SuccessfulLatencyMs: percentile(successfulLatencies, 0.5),
    p95SuccessfulLatencyMs: percentile(successfulLatencies, 0.95),
    p95AllLatencyMs: percentile(allLatencies, 0.95),
    infrastructureErrors: rows.filter((row) => Boolean(row.error)).length,
    infrastructureErrorRate: rows.length
      ? rows.filter((row) => Boolean(row.error)).length / rows.length
      : null,
    modelDistribution: modelDistribution(rows),
  };
}

function makePairs(results, baselinePolicy, candidatePolicy) {
  const byKey = new Map();
  for (const row of results) {
    if (row.policy !== baselinePolicy && row.policy !== candidatePolicy) continue;
    const key = `${row.taskId}:${row.runIndex ?? 0}`;
    const pair = byKey.get(key) ?? {
      taskId: row.taskId,
      runIndex: row.runIndex ?? 0,
      bucket: row.bucket ?? "unknown",
    };
    pair[row.policy] = row;
    byKey.set(key, pair);
  }
  return [...byKey.values()].filter((pair) => pair[baselinePolicy] && pair[candidatePolicy]);
}

function metricFromPairs(pairs, baselinePolicy, candidatePolicy) {
  const baselineRows = pairs.map((pair) => pair[baselinePolicy]);
  const candidateRows = pairs.map((pair) => pair[candidatePolicy]);
  const baseline = summarizePolicy(baselineRows);
  const candidate = summarizePolicy(candidateRows);
  const jointlySuccessful = pairs.filter(
    (pair) => pair[baselinePolicy].success === true && pair[candidatePolicy].success === true,
  );
  const baselineJointP95 = percentile(
    jointlySuccessful.map((pair) => pair[baselinePolicy].latencyMs),
    0.95,
  );
  const candidateJointP95 = percentile(
    jointlySuccessful.map((pair) => pair[candidatePolicy].latencyMs),
    0.95,
  );
  const decisionChanges = pairs.filter(
    (pair) => pair[baselinePolicy].selectedModel !== pair[candidatePolicy].selectedModel,
  ).length;

  return {
    pairedAttempts: pairs.length,
    uniqueTasks: new Set(pairs.map((pair) => pair.taskId)).size,
    baseline,
    candidate,
    deltas: {
      successRate: finite(candidate.successRate) && finite(baseline.successRate)
        ? candidate.successRate - baseline.successRate
        : null,
      estimatedCostRatio: ratio(
        candidate.totalEstimatedCostUsd,
        baseline.totalEstimatedCostUsd,
      ),
      estimatedCostPerSuccessRatio: ratio(
        candidate.estimatedCostPerSuccessUsd,
        baseline.estimatedCostPerSuccessUsd,
      ),
      successfulLatencyP95Ratio: ratio(candidateJointP95, baselineJointP95),
      infrastructureErrorRate: finite(candidate.infrastructureErrorRate)
        && finite(baseline.infrastructureErrorRate)
        ? candidate.infrastructureErrorRate - baseline.infrastructureErrorRate
        : null,
      decisionChangeRate: pairs.length ? decisionChanges / pairs.length : null,
    },
  };
}

function mulberry32(seed = DEFAULT_SEED) {
  let state = seed | 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function quantile(values, p) {
  const clean = values.filter(finite).sort((a, b) => a - b);
  if (!clean.length) return null;
  return clean[Math.min(clean.length - 1, Math.floor(clean.length * p))];
}

function bootstrapByTask(pairs, baselinePolicy, candidatePolicy, draws = 2_000) {
  const clusters = new Map();
  for (const pair of pairs) {
    const cluster = clusters.get(pair.taskId) ?? [];
    cluster.push(pair);
    clusters.set(pair.taskId, cluster);
  }
  const taskIds = [...clusters.keys()];
  if (!taskIds.length) return null;
  const random = mulberry32();
  const samples = [];
  for (let draw = 0; draw < draws; draw++) {
    const sample = [];
    for (let index = 0; index < taskIds.length; index++) {
      const taskId = taskIds[Math.floor(random() * taskIds.length)];
      sample.push(...clusters.get(taskId));
    }
    samples.push(metricFromPairs(sample, baselinePolicy, candidatePolicy).deltas);
  }
  const interval = (key) => ({
    lower: quantile(samples.map((sample) => sample[key]), 0.025),
    upper: quantile(samples.map((sample) => sample[key]), 0.975),
  });
  return {
    method: "deterministic task-cluster bootstrap",
    draws,
    successRate: interval("successRate"),
    estimatedCostRatio: interval("estimatedCostRatio"),
    estimatedCostPerSuccessRatio: interval("estimatedCostPerSuccessRatio"),
    successfulLatencyP95Ratio: interval("successfulLatencyP95Ratio"),
    infrastructureErrorRate: interval("infrastructureErrorRate"),
  };
}

function evidenceStatus(input, policies, pairs) {
  const independentRuns = new Set(pairs.map((pair) => pair.runIndex)).size;
  const fixedPremium = policies.includes("fixed-premium");
  const fixedEconomy = policies.includes("fixed-economy");
  const oracle = policies.includes("oracle") || Array.isArray(input.outcomes);
  const publicCorpus = input.publicCorpus === true || input.corpus?.public === true;
  const actualSettlementCost = input.costSource === "settlement_receipt"
    || input.results?.every((row) => finite(row.actualCostUsd));
  return {
    level: publicCorpus && fixedPremium && fixedEconomy && oracle && actualSettlementCost
      ? "public-comparative"
      : "internal-regression",
    publicCorpus,
    independentRuns,
    fixedPremiumBaseline: fixedPremium,
    fixedEconomyBaseline: fixedEconomy,
    oracleBaseline: oracle,
    actualSettlementCost,
    notes: [
      !publicCorpus && "Current tasks are an internal harness corpus, not a public benchmark result.",
      !fixedPremium && "A fixed premium-model quality reference is missing.",
      !fixedEconomy && "A fixed economy-model cost reference is missing.",
      !oracle && "A complete task-by-model outcome matrix is missing, so Oracle regret is unavailable.",
      !actualSettlementCost && "Cost uses Router estimates, not settlement receipts.",
    ].filter(Boolean),
  };
}

function frontierStatus(summary) {
  const successDelta = summary.deltas.successRate;
  const costRatio = summary.deltas.estimatedCostRatio;
  if (!finite(successDelta) || !finite(costRatio)) return "unavailable";
  if (successDelta >= 0 && costRatio <= 1) return "candidate-dominates-on-point-estimates";
  if (successDelta <= 0 && costRatio >= 1) return "baseline-dominates-on-point-estimates";
  return "tradeoff";
}

export function buildScorecard(input, options = {}) {
  const baselinePolicy = options.baselinePolicy ?? "v2-rules";
  const candidatePolicy = options.candidatePolicy ?? "v3-portfolio";
  const workloads = options.workloads ?? DEFAULT_WORKLOADS;
  const results = input.results ?? [];
  const policies = [...new Set(results.map((row) => row.policy))].sort();
  const pairs = makePairs(results, baselinePolicy, candidatePolicy);
  if (!pairs.length) {
    throw new Error(`No complete ${baselinePolicy}/${candidatePolicy} task-run pairs found.`);
  }
  const overall = metricFromPairs(pairs, baselinePolicy, candidatePolicy);
  const ci95 = bootstrapByTask(pairs, baselinePolicy, candidatePolicy, options.draws ?? 2_000);
  const workloadResults = workloads.map((workload) => {
    const selected = pairs.filter((pair) => workload.buckets.includes(pair.bucket));
    return {
      ...workload,
      benchmarkEquivalent: false,
      ...(selected.length
        ? metricFromPairs(selected, baselinePolicy, candidatePolicy)
        : { pairedAttempts: 0, uniqueTasks: 0, baseline: null, candidate: null, deltas: null }),
    };
  });
  const evidence = evidenceStatus(input, policies, pairs);
  return {
    schemaVersion: "2.0",
    generatedAt: new Date().toISOString(),
    benchmark: input.benchmark ?? "Router benchmark",
    sourceTimestamp: input.timestamp ?? null,
    comparedPolicies: { baseline: baselinePolicy, candidate: candidatePolicy },
    methodology: {
      inspiration: "OpenRouter-style multi-workload comparison with fixed-model references",
      workloadNote: "Named workload groups are capability analogues only; they are not scores on GPQA, tau-bench, or DRACO.",
      primaryKpis: [
        "verified task success rate",
        "estimated cost per successful task",
        "quality-cost frontier position",
      ],
      guardrails: [
        "p95 latency on jointly successful task-runs",
        "infrastructure error rate",
        "hard capability/constraint compliance when instrumented",
      ],
      confidenceIntervals: ci95?.method ?? null,
    },
    evidence,
    overall: {
      ...overall,
      ci95,
      qualityCostFrontier: frontierStatus(overall),
    },
    workloads: workloadResults,
    releaseDecision: {
      eligible: false,
      reason: evidence.level === "public-comparative"
        ? "Public evidence is present, but release thresholds must be evaluated separately."
        : "Internal regression evidence cannot support a public Router superiority claim.",
    },
  };
}

export { DEFAULT_WORKLOADS };
