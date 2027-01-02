import assert from "node:assert/strict";
import test from "node:test";
import { resolveWorkerFinalStatus } from "./job-lifecycle.ts";

test("only a running worker can publish completed or failed", () => {
  assert.equal(resolveWorkerFinalStatus("running", "completed"), "completed");
  assert.equal(resolveWorkerFinalStatus("running", "failed"), "failed");
});

test("worker completion cannot overwrite pause, cancellation, or other changed states", () => {
  const states = ["queued", "paused", "awaiting_approval", "completed", "failed", "cancelled", "rejected"] as const;
  for (const state of states) {
    assert.equal(resolveWorkerFinalStatus(state, "completed"), state);
    assert.equal(resolveWorkerFinalStatus(state, "failed"), state);
  }
});
