# CostToSolve

CostToSolve is a public, reproducible benchmark for LLM routers: systems that
pick which model should serve a request. It measures what a routing choice is
worth in practice, as **cost per successful task** on real agent workloads.

This repository holds the corpus manifests, source adapters, validators and
scoring code. It is maintained by [BlockRun](https://blockrun.ai), which also
sells access to many of the models a router chooses between. That is why
everything here is built so that anyone can rerun it and check us.

## What is here

| Path | Contents |
|---|---|
| `corpora/routerbench-public-agent-text-v3.json` | The released corpus: 600 text tasks from 8 public benchmarks |
| `corpora/routerbench-public-agent-text-v3.lock.json` | Hash lock over the manifest, selection, source catalog, validators and adapters |
| `sources/public-source-catalog.json` | Every upstream source: repository, pinned revision, licence, data handling |
| `scripts/adapters/` | One adapter per source: fetches the pinned upstream task and runs its official checker |
| `scripts/lib/`, `scripts/score-*.mjs`, `scripts/scorecard-core.mjs` | Answer validation, result validity, cost metrics and scoring |
| `config/` | The selection config for Agent-text v3 and its invalid-case list |
| `fixtures/` | Small examples for the smoke test |
| `AGENT_TEXT_V3.md`, `TASK_CORPUS_SPEC.md`, `PUBLIC_CORPUS_POLICY.md`, `BASELINE_SOURCES.md` | Corpus design, record schema, publication policy and source notes |

Agent-text v3, by source: τ-bench 100, BrowseComp 90, IFEval 80, SWE-bench
Verified 80, Terminal-Bench 80, RULER 60, GPQA Diamond 60, MGSM 50.
See `AGENT_TEXT_V3.md` for the buckets and the headline weighting.

## No task data is copied here

Every task record is a pointer: a stable id, the upstream task id, the exact
40-character upstream revision, the task licence, the validator, and a hash of
the upstream artifact. Adapters materialize prompts, repositories and images
from the pinned upstream source at evaluation time. This follows
`PUBLIC_CORPUS_POLICY.md`: code licences and task-data licences are reviewed
separately, and SWE-bench Verified is used reference-only.

No user traffic, customer prompts or wallet data are in this repository, and
none ever will be. Production routing outcomes are not benchmark data.

## Check it

Node 22 or later. No dependencies are needed for the checks below.

```bash
npm test                          # unit tests for validators, metrics and corpus tooling
npm run smoke                     # scores a small fixture end to end
npm run validate:agent-text-v3    # every record is source-pinned, licensed and well-formed
npm run check:agent-text-v3-lock  # the corpus matches its lock
npm run audit:agent-text-v3       # selection balance against the config
```

Running a full evaluation needs model API access and the upstream evaluators
(Docker for SWE-bench and Terminal-Bench); see each adapter.

## Results

**Public results start with the first measured run on this corpus.** They will
be added under `results/` with the run id, the router version, the model pool,
`n`, confidence intervals and cost per successful task, so each number can be
traced and rerun. Earlier internal router experiments used other task pools and
are not published here.

We report cost per successful task. We do not claim that a router picks better
than a person or a fixed model unless a pre-registered release gate passes.

## Licence

Code in this repository: MIT (see `LICENSE`). Upstream tasks remain under their
own licences, listed per source in `sources/public-source-catalog.json` and per
task in the corpus.

Issues and reruns that disagree with us are welcome.

## Name

CostToSolve was published as "RouterBench" on 2026-12-07 and renamed the next day
to avoid confusion with Martian's RouterBench (Hu et al., 2024, arXiv:2403.12031),
an unrelated earlier benchmark. Corpus files keep their `routerbench-public-*`
file names and ids so existing locks and hashes stay valid.
