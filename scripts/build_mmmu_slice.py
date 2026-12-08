#!/usr/bin/env python3
import hashlib
import json
import sys
from pathlib import Path

import pyarrow.parquet as pq

if len(sys.argv) < 3:
    raise SystemExit("usage: python scripts/build_mmmu_slice.py <parquet-dir> <output.json> [count=40]")

source_dir = Path(sys.argv[1]).resolve()
output_path = Path(sys.argv[2]).resolve()
target = int(sys.argv[3]) if len(sys.argv) > 3 else 40
subjects = [
    "Accounting", "Art", "Biology", "Chemistry", "Clinical_Medicine",
    "Computer_Science", "Economics", "Geography", "History", "Math",
]
if target < len(subjects) or target % len(subjects):
    raise SystemExit(f"count must be a positive multiple of {len(subjects)}")

seed = "routerbench-public-v1-2026-07"
code_revision = "bc168a9119d986d7cdf1e07b1eeb96ed3e8f92fa"
dataset_revision = "98e6ac0cb9b7b2cd2c991b85a50762edc4aedc68"
per_subject = target // len(subjects)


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
    stable = {
        "id": row["id"], "question": row["question"], "options": row["options"],
        "answer": row["answer"], "images": image_hashes,
    }
    return sha256(json.dumps(stable, sort_keys=True, ensure_ascii=False, separators=(",", ":")))


tasks = []
for subject in subjects:
    path = source_dir / f"{subject}.parquet"
    rows = pq.read_table(path).to_pylist()
    rows = [row for row in rows if any(row.get(f"image_{index}") for index in range(1, 8))]
    rows.sort(key=lambda row: sha256(f"{seed}:{subject}:{row['id']}"))
    selected = rows[:per_subject]
    if len(selected) != per_subject:
        raise RuntimeError(f"{subject} has only {len(selected)} image-bearing validation rows")
    for row in selected:
        task_id = f"mmmu-{subject.lower().replace('_', '-')}-{row['id']}"
        tasks.append({
            "id": task_id,
            "public": True,
            "source": "mmmu",
            "upstreamId": f"{subject}:{row['id']}",
            "upstreamRevision": code_revision,
            "datasetRevision": dataset_revision,
            "license": "Apache-2.0",
            "licenseUrl": "https://huggingface.co/datasets/MMMU/MMMU/blob/main/README.md",
            "taskDataLicenseReviewed": True,
            "bucket": "multimodal",
            "track": "context-multimodal",
            "domain": f"mmmu-{subject.lower().replace('_', '-')}",
            "language": "en",
            "modality": "image",
            "interaction": "single_turn",
            "costClass": "medium",
            "split": "validation",
            "adaptation": "Preserve official question, options and image payloads; normalize only the transport envelope.",
            "validator": {"kind": "exact", "adapter": "mmmu", "answerType": row.get("question_type", "unknown")},
            "artifactRef": f"https://huggingface.co/datasets/MMMU/MMMU/tree/{dataset_revision}/{subject}#validation:{row['id']}",
            "sourceArtifactSha256": row_fingerprint(row),
            "repeats": 1,
            "dimensions": ["multimodal", subject, row.get("img_type", "unknown"), row.get("question_type", "unknown")],
        })

tasks.sort(key=lambda task: task["id"])
manifest = {
    "schemaVersion": "2.0",
    "corpus": "RouterBench Public v1 — MMMU multimodal slice",
    "selection": {
        "seed": seed,
        "algorithm": f"SHA-256 rank of image-bearing validation rows; {per_subject} tasks from each of 10 disciplines",
        "generatedFromRevision": dataset_revision,
    },
    "tasks": tasks,
}
output_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(json.dumps({"output": str(output_path), "tasks": len(tasks), "subjects": {subject: per_subject for subject in subjects}}, indent=2))

