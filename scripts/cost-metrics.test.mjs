import test from "node:test";
import assert from "node:assert/strict";

import { benchmarkCostUsd, normalizedTokenCost } from "./lib/cost-metrics.mjs";

test("reconstructs cost from actual input and output usage", () => {
  const pricing = new Map([["vendor/model", { inputPrice: 2, outputPrice: 10 }]]);
  const result = normalizedTokenCost([
    {
      model: "vendor/model",
      inputTokens: 1_000,
      cacheCreationInputTokens: 100,
      cacheReadInputTokens: 400,
      outputTokens: 200,
      settledCostUsd: 0.5,
    },
  ], pricing);
  assert.deepEqual(result.errors, []);
  assert.equal(result.totalUsd, 0.005);
  assert.equal(result.calls[0].effectiveInputTokens, 1_500);
  assert.equal(result.calls[0].settledCostUsd, 0.5);
});

test("fails closed when a routed model has no canonical token price", () => {
  const result = normalizedTokenCost([
    { model: "unknown/model", inputTokens: 1, outputTokens: 1 },
  ], new Map());
  assert.equal(result.totalUsd, null);
  assert.match(result.errors.join(" "), /no canonical token price/);
});

test("selects the new benchmark cost fields before the legacy alias", () => {
  assert.equal(benchmarkCostUsd({ benchmarkCostUsd: 1, normalizedTokenCostUsd: 2, actualCostUsd: 3 }), 1);
  assert.equal(benchmarkCostUsd({ normalizedTokenCostUsd: 2, actualCostUsd: 3 }), 2);
  assert.equal(benchmarkCostUsd({ actualCostUsd: 3 }), 3);
});
