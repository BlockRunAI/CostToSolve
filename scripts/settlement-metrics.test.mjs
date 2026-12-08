import assert from "node:assert/strict";
import test from "node:test";

import {
  benchmarkOverheadSettlementUsd,
  benchmarkSettlementUsd,
  hasCompleteSettlementAttribution,
  routedSettlementUsd,
  walletSettlementUsd,
} from "./lib/settlement-metrics.mjs";

test("uses the SDK ledger as authoritative settlement and exposes benchmark overhead", () => {
  const row = {
    settledCostUsd: 0,
    settlementLedgerCostUsd: 0.011944,
    evaluatorSettledCostUsd: 0.02,
    fixedUserSimulatorSettledCostUsd: 0.03,
  };
  assert.equal(routedSettlementUsd(row), 0.011944);
  assert.equal(benchmarkSettlementUsd(row), 0.031944);
  assert.equal(benchmarkOverheadSettlementUsd(row), 0.05);
  assert.equal(walletSettlementUsd(row), 0.061944);
  assert.equal(hasCompleteSettlementAttribution(row), false);
});

test("falls back to usage-event settlement when an adapter has no ledger field", () => {
  const row = { settledCostUsd: 0.4 };
  assert.equal(routedSettlementUsd(row), 0.4);
  assert.equal(hasCompleteSettlementAttribution(row), true);
});
