import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";

const run = promisify(execFile);
const targets = { chat: 150, code: 100, debug: 100, agent_tools: 75, long_context: 50, vision: 25 };
const records = Object.entries(targets).flatMap(([bucket, count]) =>
  Array.from({ length: count + 3 }, (_, index) => ({
    id: `${bucket}-${index}`,
    prompt: `redacted ${bucket} task ${index}`,
    bucket,
    redacted: true,
    validator: { kind: "contains", values: ["ok"] },
  })),
);

async function stratify(input, seed = "stable-seed") {
  const dir = await mkdtemp(join(tmpdir(), "router-stratify-"));
  const source = join(dir, "source.json");
  const result = join(dir, "result.json");
  await writeFile(source, JSON.stringify(input));
  await run(process.execPath, ["scripts/stratify-router-corpus.mjs", source, result, seed], { cwd: new URL("..", import.meta.url).pathname });
  return JSON.parse(await readFile(result, "utf8"));
}

test("builds the exact 500-task deterministic synthetic fixture", async () => {
  const first = await stratify(records);
  const second = await stratify([...records].reverse());
  assert.equal(first.taskCount, 500);
  assert.deepEqual(first.tasks.map((task) => task.id), second.tasks.map((task) => task.id));
  assert.deepEqual(Object.fromEntries(Object.entries(first.coverage).map(([bucket, value]) => [bucket, value.selected])), targets);
});

test("rejects a record that has not been approved as redacted", async () => {
  const unsafe = records.map((task) => ({ ...task }));
  unsafe[0].redacted = false;
  await assert.rejects(() => stratify(unsafe), /not marked redacted/);
});
