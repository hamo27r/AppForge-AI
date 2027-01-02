import assert from "node:assert/strict";
import test from "node:test";
import { recoverInterruptedJobs } from "./job-state.ts";

test("returns interrupted running jobs to the queue with a recovery log", () => {
  const jobs = [{
    id: "running-1", status: "running", attempts: 2,
    logs: ["[old] Worker started."], updatedAt: "2027-01-01T10:00:00.000Z"
  }];
  const recovered = recoverInterruptedJobs(jobs, "2027-01-02T12:00:00.000Z");
  assert.equal(recovered[0].status, "queued");
  assert.equal(recovered[0].attempts, 2);
  assert.equal(recovered[0].updatedAt, "2027-01-02T12:00:00.000Z");
  assert.match(recovered[0].logs[1], /Worker restarted/);
  assert.equal(jobs[0].status, "running", "recovery must not mutate the loaded snapshot");
});

test("initializes missing attempts and logs for legacy job records", () => {
  const recovered = recoverInterruptedJobs([{ id: "legacy", status: "queued" }], "2027-01-02T12:00:00.000Z");
  assert.equal(recovered[0].attempts, 0);
  assert.deepEqual(recovered[0].logs, []);
});

test("preserves paused, awaiting approval, and terminal jobs", () => {
  const statuses = ["queued", "paused", "awaiting_approval", "completed", "failed", "cancelled", "rejected"];
  const recovered = recoverInterruptedJobs(statuses.map((status, index) => ({ id: String(index), status })));
  assert.deepEqual(recovered.map(job => job.status), statuses);
});
