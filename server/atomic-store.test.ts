import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { atomicWriteJson } from "./atomic-store.ts";

test("atomically writes readable JSON and leaves no temporary files", async () => {
  const root = await mkdtemp(join(tmpdir(), "appforge-atomic-store-"));
  try {
    const path = join(root, "state", "jobs.json");
    await atomicWriteJson(path, [{ id: "job-1", status: "queued" }]);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), [{ id: "job-1", status: "queued" }]);
    assert.deepEqual(await readdir(join(root, "state")), ["jobs.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("serializes concurrent writes so the latest requested snapshot wins", async () => {
  const root = await mkdtemp(join(tmpdir(), "appforge-atomic-order-"));
  try {
    const path = join(root, "jobs.json");
    await Promise.all([
      atomicWriteJson(path, { revision: 1, status: "queued" }),
      atomicWriteJson(path, { revision: 2, status: "running" }),
      atomicWriteJson(path, { revision: 3, status: "completed" })
    ]);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), { revision: 3, status: "completed" });
    assert.deepEqual(await readdir(root), ["jobs.json"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a failed write does not poison later writes to the same destination", async () => {
  const root = await mkdtemp(join(tmpdir(), "appforge-atomic-recovery-"));
  try {
    const path = join(root, "state.json");
    await assert.rejects(atomicWriteJson(path, undefined));
    await atomicWriteJson(path, { recovered: true });
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), { recovered: true });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
