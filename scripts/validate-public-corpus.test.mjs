import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";

const run = promisify(execFile);
const cwd = new URL("..", import.meta.url).pathname;
const pin = "f7bbbb2ccdf479001d6467c9e34af59e44a840f9";
const catalog = { sources: [{ id: "public-suite", status: "prequalified", revision: pin, taskDataLicense: "MIT" }] };
const task = {
  id: "public-001", public: true, source: "public-suite", upstreamId: "issue-001",
  upstreamRevision: pin, license: "MIT", licenseUrl: "https://example.test/license",
  taskDataLicenseReviewed: true, bucket: "code_agent", track: "agent", domain: "software-engineering",
  language: "en", modality: "text", interaction: "agent_session", costClass: "high", split: "test",
  adaptation: "none", validator: { kind: "tests" }, artifactRef: "https://example.test/task",
  sourceArtifactSha256: "a".repeat(64), repeats: 3,
};
const selection = { seed: "test-seed", algorithm: "stable-hash-v1", generatedFromRevision: pin };

async function validate(tasks) {
  const dir = await mkdtemp(join(tmpdir(), "router-public-corpus-"));
  const manifest = join(dir, "corpus.json");
  const catalogPath = join(dir, "catalog.json");
  await Promise.all([
    writeFile(manifest, JSON.stringify({ schemaVersion: "2.0", corpus: "test", selection, tasks })),
    writeFile(catalogPath, JSON.stringify(catalog)),
  ]);
  return run(process.execPath, ["scripts/validate-public-corpus.mjs", manifest, catalogPath], { cwd });
}

test("accepts a source-pinned public task with mature metadata", async () => {
  const { stdout } = await validate([task]);
  assert.match(stdout, /"valid": true/);
});

test("rejects missing licence review, moving pins, and duplicate upstream tasks", async () => {
  await assert.rejects(() => validate([{ ...task, taskDataLicenseReviewed: false }]), /licence review/);
  await assert.rejects(() => validate([{ ...task, upstreamRevision: "b".repeat(40) }]), /catalog pin/);
  await assert.rejects(() => validate([task, { ...task, id: "public-002" }]), /duplicate upstream task/);
});
