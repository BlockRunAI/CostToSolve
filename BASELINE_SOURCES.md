# Benchmark sources and boundaries

## BlockRun model-performance benchmark

Source files in the [ClawRouter](https://github.com/BlockRunAI/ClawRouter) repository:

- `benchmark-results.json`: raw end-to-end outcomes.
- `benchmark-merged.json`: the performance records merged with pricing and
  intelligence-index fields.
- `scripts/benchmark.py`: reproducible request harness.

Measured dimensions: end-to-end non-streaming latency through the x402 path,
output throughput, token usage, error rate, price, and external intelligence
index. It is valuable because it measures the experience through BlockRun,
not isolated provider latency.

Known boundaries: snapshot date 2026-03-16; 39 models; two requests/model;
three short Python coding prompts; 256 maximum output tokens. It does not
measure model quality per task, tool schema validity, vision, long context,
or a router policy.

## RouterBench extension

RouterBench retains the existing benchmark as a model-profile prior and adds
the missing policy evaluation: the same task is executed across all eligible
candidate models, then V2 and V3 decisions are replayed over that matrix.
That lets us calculate success-at-cost, p95 latency, constraint compliance,
and regret against the least-cost successful eligible model (offline oracle).

## External references

- RouteLLM: routing thresholds and quality/cost curve evaluation.
- RouterBench / LLMRouterBench: task-model outcome matrices and oracle regret.
- TwinRouterBench: whole-agent-session evaluation for dynamic routing.
- SWE-bench Verified: external coding-agent correctness validation.
