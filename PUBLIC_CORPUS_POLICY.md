# RouterBench public-corpus policy

## Purpose

`RouterBench Public v1` is the release-evaluation corpus for Router policies.
It is public, reproducible, and source-backed. A benchmark run may execute on a
developer laptop, CI worker, or controlled evaluator; **that does not make the
corpus local or private**.

The existing small fixtures are retained only for harness regression tests. No
public quality, cost, or Router-improvement claim may cite them as the sole
corpus.

## Publication model

We publish a task manifest, source adapters, validators, selection lock, and
result artifacts. We do not automatically vendor raw upstream prompts, source
repositories, images, or dataset blobs. An adapter retrieves an upstream task
at the immutable revision in the source catalog. Vendoring is permitted only
after task-data redistribution terms have been recorded and approved.

This is deliberately stricter than checking a repository's `LICENSE`: code
licensing and underlying task/data licensing are distinct.

## Required public-task record

Every record in a release manifest must contain:

| Field | Requirement |
|---|---|
| `id` | Stable RouterBench ID, unique within the release |
| `public` | Literal `true` |
| `source` | Source ID registered in `sources/public-source-catalog.json` |
| `upstreamId` | Original public task/instance ID |
| `upstreamRevision` | Exact 40-character upstream Git commit |
| `license` / `licenseUrl` | Applicable source/task licence and canonical URL |
| `bucket` | One of the published task-shape buckets |
| `adaptation` | What RouterBench changes, or `none` |
| `validator` | Machine-checkable success contract |
| `artifactRef` | Public upstream pointer or an allowed vendored artifact |

The validator rejects a manifest if a source is unknown, not pre-qualified,
not pinned, mismatched with its catalog pin, or missing any required field.
The release CI additionally verifies that every selected record has a
task-level licensing review, not just a source-level repository licence.

## Public v1 sources

| Source | Tasks | Router coverage | Publication mode |
|---|---:|---|---|
| IFEval | 80 | instruction following | pinned IDs + upstream checks |
| GPQA Diamond | 60 | expert reasoning | pinned row digests |
| BFCL | 60 | function calling | pinned IDs + official evaluator |
| MGSM | 50 | multilingual reasoning | pinned row digests |
| tau-bench | 60 | stateful tool agents | complete-session invocations |
| SWE-bench Verified | 80 | code agents | reference-only IDs + official tests |
| Terminal-Bench | 60 | terminal agents | pinned dataset/task IDs |
| BrowseComp | 50 | web research | pinned encrypted-source IDs |
| RULER | 60 | long context | deterministic synthetic configurations |
| MMMU | 40 | multimodal reasoning | pinned dataset rows; scratch-only images |

HELMET remains catalogued research input but is not in Public v1 because its
underlying task dependencies require separate reviews. A source being public
does **not** automatically grant rights to redistribute every upstream datum;
the catalog records whether RouterBench may reference, materialize or vendor it.

## Reproducibility and anti-contamination

1. A release has a `corpus.lock.json` listing selected RouterBench IDs,
   upstream IDs, pins, manifest SHA-256, adapter SHA-256, and validator SHA-256.
2. Pinning happens before collecting model outcomes. Changing a case, source
   commit, validator, or adapter creates a new corpus version.
3. Public regression cases are intentionally inspectable. They are useful for
   reproducibility, not a sole anti-contamination signal. A public leaderboard
   should pair them with a separately governed rotating holdout.
4. Do not train or tune a Router against the locked test subset after outcome
   collection begins. Use a named development split and publish the split rule.
5. No production prompt, customer identifier, wallet, key, private repository,
   or private tool payload belongs in the public corpus.

## Acceptance sequence

1. Verify source and data/split licence; record the decision.
2. Pin upstream commit and implement a deterministic adapter.
3. Select cases by a published, seeded rule; create the lock file.
4. Run `npm run validate:public-corpus -- <manifest>` in CI.
5. Execute all eligible models under the same harness and publish aggregated
   results plus raw, safely publishable per-task outcomes.

The policy is intentionally independent of any individual BlockRun product.
