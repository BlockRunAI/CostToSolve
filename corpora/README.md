# Public corpus manifests

`routerbench-public-agent-text-v3.json` is the released corpus: 600 text tasks
across agentic, tool, long-context, reasoning, instruction-following and
multilingual buckets. `routerbench-public-agent-text-v3.lock.json`
cryptographically locks the manifest, the selection, the source catalog, the
validators and every source adapter. Check it with
`npm run check:agent-text-v3-lock`.

The `-browsecomp`, `-tau` and `-terminal` files and the
`routerbench-public-v1-<source>.json` files are per-source selections that the
release was assembled from; they make selection review easier. The example
manifest is a one-task schema illustration only.

Every record is a pointer: a stable id, the upstream task id, the exact
40-character upstream revision, the task licence, the validator and a hash of
the upstream artifact. No task text, image, repository or patch is copied into
this repository; adapters materialize them from the pinned upstream source in
evaluator scratch space. No user traffic, customer prompt or wallet data is
present.
