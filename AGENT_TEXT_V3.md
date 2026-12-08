# RouterBench Public Agent-text v3

Agent-text v3 is the primary Router release corpus. It is text-only and favors
complete Agent trajectories over single-turn tool-selection microbenchmarks.
The 600 public cases are pinned by immutable source revision and task identity.

| Role | Public workloads | Tasks | Share |
|---|---|---:|---:|
| Strict Agent execution | tau2-bench, SWE-bench Verified, Terminal-Bench, BrowseComp | 350 | 58.3% |
| Agent control | IFEval | 80 | 13.3% |
| Core guardrail | GPQA Diamond, MGSM | 110 | 18.3% |
| Text long context | RULER | 60 | 10.0% |
| **Agent-focused total** | Strict execution + control | **430** | **71.7%** |

All 600 cases are text-only. The retained legacy track label
`context-multimodal` contains only the 60 RULER text cases; it is preserved so
the locked Public v1 validator remains byte-for-byte unchanged.

The headline score weights strict Agent execution at 70%, Agent control at 10%,
long context at 10%, and Core at 10%. Core gains cannot compensate for an Agent
regression, and capability violations are hard failures.

One complete comparison run means 600 cases through the old Router and the same
600 cases through the new Router. Stateful and environment suites execute their
full capped trajectories in their official runtimes; a single first-turn model
response is not an end-to-end Agent result.

The strict Agent allocation is 100 tau2-bench sessions, 80 SWE-bench Verified
repository repairs, 80 Terminal-Bench environments, and 90 BrowseComp research
tasks. IFEval adds 80 instruction-control cases. GPQA Diamond, MGSM, and RULER
act as quality and long-context guardrails rather than driving the Agent score.
