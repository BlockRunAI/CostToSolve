#!/usr/bin/env python3
import hashlib
import json
import sys
from pathlib import Path

import pyarrow.parquet as pq

if len(sys.argv) != 4:
    raise SystemExit("usage: python scripts/adapters/mmmu.py <parquet-dir> <manifest.json> <output-dir>")

source_dir = Path(sys.argv[1]).resolve()
manifest_path = Path(sys.argv[2]).resolve()
output_dir = Path(sys.argv[3]).resolve()
output_dir.mkdir(parents=True, exist_ok=True)


def sha256(value: bytes | str) -> str:
    if isinstance(value, str):
        value = value.encode("utf-8")
    return hashlib.sha256(value).hexdigest()


def row_fingerprint(row: dict) -> str:
    image_hashes = []
    for index in range(1, 8):
        image = row.get(f"image_{index}")
        if not image:
            continue
        data = image.get("bytes") if isinstance(image, dict) else None
        image_hashes.append(sha256(data or str(image.get("path", ""))))
    stable = {"id": row["id"], "question": row["question"], "options": row["options"], "answer": row["answer"], "images": image_hashes}
    return sha256(json.dumps(stable, sort_keys=True, ensure_ascii=False, separators=(",", ":")))


manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
by_subject = {}
for task in manifest["tasks"]:
    if task["source"] != "mmmu":
        continue
    subject, upstream_id = task["upstreamId"].split(":", 1)
    by_subject.setdefault(subject, []).append((task, upstream_id))

records = []
for subject, selected in by_subject.items():
    rows = {str(row["id"]): row for row in pq.read_table(source_dir / f"{subject}.parquet").to_pylist()}
    for task, upstream_id in selected:
        row = rows.get(upstream_id)
        if not row or row_fingerprint(row) != task["sourceArtifactSha256"]:
            raise RuntimeError(f"source mismatch for {task['id']}")
        image_paths = []
        task_dir = output_dir / task["id"]
        task_dir.mkdir(parents=True, exist_ok=True)
        for index in range(1, 8):
            image = row.get(f"image_{index}")
            if not image:
                continue
            data = image.get("bytes")
            if data is None:
                raise RuntimeError(f"missing embedded image bytes for {task['id']} image {index}")
            suffix = Path(image.get("path") or "image.png").suffix or ".png"
            image_path = task_dir / f"image-{index}{suffix}"
            image_path.write_bytes(data)
            image_paths.append(str(image_path))
        records.append({
            "id": task["id"], "source": "mmmu", "upstreamId": task["upstreamId"],
            "prompt": row["question"], "options": row["options"], "imagePaths": image_paths,
            "validator": {"kind": "exact", "answer": row["answer"]},
        })

jsonl = output_dir / "materialized.jsonl"
jsonl.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in records), encoding="utf-8")
print(json.dumps({"output": str(jsonl), "tasks": len(records), "images": sum(len(row["imagePaths"]) for row in records)}, indent=2))

