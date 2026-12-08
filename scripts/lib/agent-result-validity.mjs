const agentSources = new Set(["tau-bench", "swe-bench-verified", "terminal-bench", "browsecomp"]);

export const cappedTerminationReasons = new Set([
  "budget",
  "cap_exceeded",
  "max_steps",
  "max_turns",
  "resource_cap",
]);

export const isAgentE2E = (row) => row?.evaluationLayer
  ? row.evaluationLayer === "agent_e2e"
  : agentSources.has(row?.source);

export const hasBenchmarkErrors = (row) => (row?.benchmarkErrors ?? []).length > 0;

export const hasAgentExecutionError = (row) => isAgentE2E(row)
  && [row?.terminalReason, row?.terminationReason, ...(row?.agentTerminationReasons ?? [])]
    .some((reason) => reason === "error");

export const hasAgentCapTermination = (row) => isAgentE2E(row) && (row?.trajectoryCapped === true
  || cappedTerminationReasons.has(row?.terminalReason)
  || cappedTerminationReasons.has(row?.terminationReason)
  || (row?.agentTerminationReasons ?? []).some((reason) => cappedTerminationReasons.has(reason)));

const terminalBarriers = (row) => row?.terminalIdleBarriers;
const hasTerminalBarriers = (row) => Array.isArray(terminalBarriers(row)) && terminalBarriers(row).length > 0;
const terminalBarriersClean = (row) => hasTerminalBarriers(row)
  && terminalBarriers(row).every((barrier) => barrier?.idle === true);
const terminalBarriersAreGuardrailCleanup = (row) => hasTerminalBarriers(row)
  && terminalBarriers(row).every((barrier) => barrier?.idle === true || barrier?.forcedInterrupt === true);

// A completed Agent trajectory that exhausts a product or task budget is a
// real quality outcome, not missing evidence. It is scoreable only when the
// model actually ran and the adapter/benchmark itself remained healthy.
export const isScoredAgentGuardrailOutcome = (row) => hasAgentCapTermination(row)
  && row?.status === "completed"
  && row?.prematureTermination !== true
  && Number(row?.modelTurns) > 0
  && !hasBenchmarkErrors(row)
  && !hasAgentExecutionError(row)
  && (row?.source !== "terminal-bench" || terminalBarriersAreGuardrailCleanup(row));

// Invalid premature termination is reserved for missing/untrustworthy
// evidence. Clean budget exhaustion remains visible but is scored using the
// official task result (normally a quality failure).
export const hasInvalidPrematureTermination = (row) => {
  if (row?.prematureTermination === true) return true;
  if (hasAgentCapTermination(row) && !isScoredAgentGuardrailOutcome(row)) return true;
  if (row?.source !== "terminal-bench") return false;
  if (isScoredAgentGuardrailOutcome(row)) return false;
  return !terminalBarriersClean(row);
};

