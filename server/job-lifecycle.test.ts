import assert from "node:assert/strict";
import test from "node:test";
import { getJobActionTransition } from "./job-lifecycle.ts";

test("supports the valid pause, resume, cancel, and retry transitions", () => {
  assert.equal(getJobActionTransition("queued", "pause"), "paused");
  assert.equal(getJobActionTransition("running", "pause"), "paused");
  assert.equal(getJobActionTransition("paused", "resume"), "queued");
  assert.equal(getJobActionTransition("running", "cancel"), "cancelled");
  assert.equal(getJobActionTransition("awaiting_approval", "cancel"), "cancelled");
  assert.equal(getJobActionTransition("failed", "retry"), "queued");
  assert.equal(getJobActionTransition("cancelled", "retry"), "queued");
});

test("rejects lifecycle actions that are invalid for the current state", () => {
  const statuses = ["queued", "running", "paused", "awaiting_approval", "completed", "failed", "cancelled", "rejected"] as const;
  const actions = ["pause", "resume", "cancel", "retry"] as const;
  const allowed: Record<typeof actions[number], readonly string[]> = {
    pause: ["queued", "running"], resume: ["paused"], cancel: ["queued", "running", "paused", "awaiting_approval"], retry: ["failed", "cancelled"]
  };
  for (const status of statuses) for (const action of actions) {
    assert.equal(getJobActionTransition(status, action) !== null, allowed[action].includes(status), `${action} from ${status}`);
  }
});
