#!/usr/bin/env python3
import hashlib
import json
import sys
from pathlib import Path

if len(sys.argv) < 3:
    raise SystemExit("usage: python scripts/build_swe_verified_slice.py <swe-bench-verified.arrow|parquet> <output.json> [count=80|all]")

source_path = Path(sys.argv[1]).resolve()
output_path = Path(sys.argv[2]).resolve()
target_arg = sys.argv[3] if len(sys.argv) > 3 else "80"
target = None if target_arg == "all" else int(target_arg)
repos = [
    "astropy/astropy", "django/django", "matplotlib/matplotlib", "pallets/flask",
    "psf/requests", "pydata/xarray", "pytest-dev/pytest", "pylint-dev/pylint",
    "scikit-learn/scikit-learn", "sphinx-doc/sphinx", "sympy/sympy",
]
# Flask has only one Verified task, so the balanced release slice uses the ten
# projects with at least eight cases.
repos.remove("pallets/flask")
if target is not None and (target < len(repos) or target % len(repos)):
    raise SystemExit(f"count must be a positive multiple of {len(repos)}")

seed = "routerbench-public-v1-2026-07"
harness_revision = "f7bbbb2ccdf479001d6467c9e34af59e44a840f9"
dataset_revision = "c104f840cc67f8b6eec6f759ebc8b2693d585d4a"
per_repo = target // len(repos) if target is not None else None


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


if source_path.suffix == ".parquet":
    import pyarrow.parquet as parquet
    rows = parquet.read_table(str(source_path)).to_pylist()
else:
    import pyarrow as pa
    import pyarrow.ipc as ipc
    with pa.memory_map(str(source_path), "r") as source:
        rows = ipc.open_stream(source).read_all().to_pylist()


def make_task(row):
    instance_id = row["instance_id"]
    repo = row["repo"]
    return {
        "id": f"swe-{instance_id}",
        "public": True,
        "source": "swe-bench-verified",
        "upstreamId": instance_id,
        "upstreamRevision": harness_revision,
        "datasetRevision": dataset_revision,
        "license": "REFERENCE-ONLY",
        "licenseUrl": "https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified",
        "taskDataLicenseReviewed": True,
        "bucket": "code_agent",
        "track": "agent",
        "domain": f"code-repair-{repo.replace('/', '-')}",
        "language": "en",
        "modality": "text",
        "interaction": "agent_session",
        "costClass": "high",
        "split": "test",
        "adaptation": "Reference the official Verified instance and execute from its pinned base commit; do not copy issue, patch or repository content into RouterBench.",
        "validator": {"kind": "tests", "adapter": "swe-bench", "harness": "official"},
        "artifactRef": f"https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified/tree/{dataset_revision}#instance_id={instance_id}",
        "sourceArtifactSha256": sha256(row["problem_statement"]),
        "repeats": 3,
        "dimensions": ["code-agent", repo, row.get("difficulty") or "unknown"],
    }

if target is None:
    # This is a candidate pool, not a result-selected benchmark slice: retain
    # every public Verified task from the pinned dataset revision. A later
    # preregistration step performs outcome-blind ID hashing and exclusions.
    tasks = [make_task(row) for row in rows]
    algorithm = "all public SWE-bench Verified test rows from the pinned dataset revision; no outcome filtering"
else:
    tasks = []
    for repo in repos:
        candidates = [row for row in rows if row["repo"] == repo]
        by_difficulty = {}
        for row in candidates:
            by_difficulty.setdefault(row.get("difficulty") or "unknown", []).append(row)
        for difficulty_rows in by_difficulty.values():
            difficulty_rows.sort(key=lambda row: sha256(f"{seed}:{repo}:{row['instance_id']}"))
        selected = []
        difficulties = sorted(by_difficulty)
        while len(selected) < per_repo:
            progressed = False
            for difficulty in difficulties:
                if by_difficulty[difficulty] and len(selected) < per_repo:
                    selected.append(by_difficulty[difficulty].pop(0))
                    progressed = True
            if not progressed:
                break
        if len(selected) != per_repo:
            raise RuntimeError(f"{repo} has only {len(selected)} selectable rows")
        tasks.extend(make_task(row) for row in selected)
    algorithm = f"10 repositories × {per_repo} cases; round-robin across difficulty strata, SHA-256 rank within each stratum"

tasks.sort(key=lambda task: task["id"])
manifest = {
    "schemaVersion": "2.0",
    "corpus": "RouterBench Public v1 — SWE-bench Verified code-agent slice",
    "selection": {
        "seed": seed,
        "algorithm": algorithm,
        "outcomeBlind": True,
        "generatedFromRevision": dataset_revision,
    },
    "tasks": tasks,
}
output_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
repository_counts = {}
for task in tasks:
    repository_counts[task["dimensions"][1]] = repository_counts.get(task["dimensions"][1], 0) + 1
print(json.dumps({"output": str(output_path), "tasks": len(tasks), "repositories": repository_counts}, indent=2))
