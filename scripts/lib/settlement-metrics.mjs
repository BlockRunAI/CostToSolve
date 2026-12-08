const finiteOrZero = (value) => Number.isFinite(value) ? value : 0;

export const routedSettlementUsd = (row) => Number.isFinite(row.settlementLedgerCostUsd)
  ? row.settlementLedgerCostUsd
  : finiteOrZero(row.settledCostUsd);

export const evaluatorSettlementUsd = (row) => finiteOrZero(row.evaluatorSettledCostUsd);

export const benchmarkSettlementUsd = (row) => routedSettlementUsd(row) + evaluatorSettlementUsd(row);

export const benchmarkOverheadSettlementUsd = (row) => (
  finiteOrZero(row.fixedUserSimulatorSettledCostUsd) + evaluatorSettlementUsd(row)
);

export const walletSettlementUsd = (row) => (
  routedSettlementUsd(row) + benchmarkOverheadSettlementUsd(row)
);

export const hasCompleteSettlementAttribution = (row, toleranceUsd = 1e-6) => {
  if (!Number.isFinite(row.settlementLedgerCostUsd) || !Number.isFinite(row.settledCostUsd)) return true;
  return Math.abs(row.settlementLedgerCostUsd - row.settledCostUsd) <= toleranceUsd;
};
