#!/usr/bin/env python3
import hashlib
import json
import sys
from pathlib import Path

if len(sys.argv) != 4:
    raise SystemExit("usage: python scripts/adapters/swe-bench.py <swe-bench-verified.arrow|rows.json> <manifest.json> <invocations.jsonl>")

source_path = Path(sys.argv[1]).resolve()
manifest_path = Path(sys.argv[2]).resolve()
output_path = Path(sys.argv[3]).resolve()

if source_path.is_dir() or source_path.suffix == ".json":
    json_paths = sorted(source_path.glob("swe-rows-*.json")) if source_path.is_dir() else [source_path]
    source_rows = []
    for json_path in json_paths:
        raw = json.loads(json_path.read_text(encoding="utf-8"))
        batch = [item.get("row", item) for item in raw.get("rows", raw)] if isinstance(raw, dict) else raw
        source_rows.extend(batch)
    rows = {row["instance_id"]: row for row in source_rows}
else:
    import pyarrow as pa
    import pyarrow.ipc as ipc
    with pa.memory_map(str(source_path), "r") as source:
        rows = {row["instance_id"]: row for row in ipc.open_stream(source).read_all().to_pylist()}
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
invocations = []
for task in manifest["tasks"]:
    if task["source"] != "swe-bench-verified":
        continue
    row = rows.get(task["upstreamId"])
    digest = hashlib.sha256(row["problem_statement"].encode("utf-8")).hexdigest() if row else None
    if not row or digest != task["sourceArtifactSha256"]:
        raise RuntimeError(f"source mismatch for {task['id']}")
    invocations.append({
        **row,
        "id": task["id"], "source": task["source"], "instanceId": task["upstreamId"],
        "datasetRevision": task["datasetRevision"], "baseCommit": row["base_commit"],
        "repo": row["repo"], "problemStatement": row["problem_statement"],
        "trials": task["repeats"],
        "executionContract": "official SWE-bench Verified image/repository and test harness; complete agent session; task-level model pin",
    })

output_path.write_text("".join(json.dumps(row) + "\n" for row in invocations), encoding="utf-8")
print(json.dumps({"output": str(output_path), "tasks": len(invocations)}, indent=2))
