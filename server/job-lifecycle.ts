export type JobLifecycleStatus = "queued" | "running" | "paused" | "awaiting_approval" | "completed" | "failed" | "cancelled" | "rejected";
export type JobLifecycleAction = "pause" | "resume" | "cancel" | "retry";

/** Return the next state for a user-requested lifecycle action, or null when invalid. */
export function getJobActionTransition(status: JobLifecycleStatus, action: JobLifecycleAction): JobLifecycleStatus | null {
  const allowed: Record<JobLifecycleAction, readonly JobLifecycleStatus[]> = {
    pause: ["queued", "running"],
    resume: ["paused"],
    cancel: ["queued", "running", "paused", "awaiting_approval"],
    retry: ["failed", "cancelled"]
  };
  if (!allowed[action].includes(status)) return null;
  if (action === "pause") return "paused";
  if (action === "resume" || action === "retry") return "queued";
  return "cancelled";
}

/** Only a currently running worker may publish a terminal outcome. */
export function resolveWorkerFinalStatus(current: JobLifecycleStatus, outcome: "completed" | "failed"): JobLifecycleStatus {
  return current === "running" ? outcome : current;
}
