export type RecoverableJob = {
  status: string;
  attempts?: number;
  logs?: string[];
  updatedAt?: string;
};

/**
 * Convert jobs interrupted by a process restart back into the durable queue.
 * Terminal and user-controlled states are preserved.
 */
export function recoverInterruptedJobs<T extends RecoverableJob>(
  jobs: T[],
  now = new Date().toISOString()
): T[] {
  return jobs.map(job => {
    const wasRunning = job.status === "running";
    const recovered = {
      ...job,
      ...(wasRunning ? { status: "queued", updatedAt: now } : {}),
      attempts: job.attempts ?? 0,
      logs: [...(job.logs ?? [])]
    } as T;
    if (wasRunning) {
      recovered.logs!.push(`[${now}] Worker restarted; job returned to the queue for recovery.`);
    }
    return recovered;
  });
}
