# RouterBench Public v1 task-corpus specification

## Release composition

The release corpus contains exactly 600 stable task IDs.

| Track | Source | Tasks | Primary capability | Grading |
|---|---|---:|---|---|
| Core | IFEval | 80 | instruction following | official executable checks |
| Core | GPQA Diamond | 60 | graduate STEM reasoning | exact multiple choice |
| Core | BFCL | 60 | function/tool calling | official AST/executable checks |
| Core | MGSM | 50 | multilingual math | exact numeric answer |
| Agent | tau-bench | 60 | stateful multi-turn tools | complete-session reward |
| Agent | SWE-bench Verified | 80 | repository code repair | official repository tests |
| Agent | Terminal-Bench | 60 | terminal agent workflows | official environment tests |
| Agent | BrowseComp | 50 | web research | exact answer, then two-judge adjudication |
| Context + multimodal | RULER | 60 | 8K/32K/128K context | exact synthetic answer |
| Context + multimodal | MMMU | 40 | image-grounded reasoning | exact answer |

The 250 agent tasks run three complete sessions. A Router may select a model at
session start, but cannot switch models halfway through a benchmark session
unless a separately named step-adaptive policy is being evaluated.

## Required task record

Every task records its stable RouterBench ID, upstream ID, immutable code and
dataset revisions, task-data licence decision, source-artifact SHA-256,
taxonomy, split, adaptation, validator and required repeats. The public schema
validator rejects moving revisions, duplicate upstream tasks, unreviewed
licences, missing hashes and unsupported validators.

## Measurement integrity

1. Send `Cache-Control: no-cache` and a unique `request_id` for every measured
   inference. Cached or retry-deduplicated responses are not latency samples.
2. Randomize task and policy order deterministically per run. Randomize an
   entire agent session, never individual turns.
3. Use the same prompt envelope, tools, repository/environment snapshot,
   timeout, token budget and judge configuration for every eligible model.
4. Save each task-model-run outcome atomically. An incomplete matrix is
   resumable but cannot support a Router comparison.
5. Separate infrastructure failures from verified task failures and preserve
   actual settlement cost rather than a catalogue estimate.
6. When old and new policies select the same model for the same task-run, share
   the same fresh uncached outcome to remove provider queue noise.

## Corpus gates

- at least 600 tasks;
- at least 40% complete agent sessions;
- at least 90% machine-executable validators;
- at least 40% of tasks with three runs;
- at least four languages;
- no source above 20% and no domain above 25%;
- every configured suite complete;
- manifest, adapters, validator and selection locked by SHA-256.

Passing these gates means the corpus definition is ready. It does not mean a
Router has passed the evidence gates.

## Evidence gates

A release comparison also requires a complete outcome matrix, old and new
Router decisions, fixed economy and fixed premium baselines, an offline Oracle,
actual settlement cost, task-cluster confidence intervals, 100% hard-constraint
compliance, and the non-regression thresholds in `BENCHMARK_PLAN.md`.

## Data governance

The repository stores public references and hashes, not customer prompts,
wallets, secrets or production payloads. SWE-bench is `REFERENCE-ONLY`: its
issue text, patches and repositories are resolved inside the official evaluator
and are not redistributed by RouterBench.

