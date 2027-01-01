import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

type JobStatus = "queued" | "running" | "completed" | "failed";
type Job = { id: string; prompt: string; status: JobStatus; createdAt: string; updatedAt: string; resultPath?: string; error?: string };
const dataDir = join(process.cwd(), ".appforge");
const jobsFile = join(dataDir, "jobs.json");
const outputDir = join(process.cwd(), "generated");
let jobs: Job[] = [];
let workerBusy = false;

async function persist() {
  await mkdir(dataDir, { recursive: true });
  await writeFile(jobsFile, JSON.stringify(jobs, null, 2), "utf8");
}
async function load() {
  try {
    jobs = JSON.parse(await readFile(jobsFile, "utf8")) as Job[];
    // A process restart safely returns interrupted jobs to the queue.
    jobs = jobs.map(job => job.status === "running" ? { ...job, status: "queued", updatedAt: new Date().toISOString() } : job);
  } catch {
    jobs = [];
  }
  await persist();
}
function send(res: import("node:http").ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "http://localhost:5173", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" });
  res.end(JSON.stringify(body));
}
async function runWorker() {
  if (workerBusy) return;
  workerBusy = true;
  try {
    while (true) {
      const job = jobs.find(item => item.status === "queued");
      if (!job) break;
      job.status = "running";
      job.updatedAt = new Date().toISOString();
      await persist();
      try {
        // This first executor creates a durable, reviewable project brief.
        // AI code generation and sandboxed build executors are added in later milestones.
        const safeId = job.id.replace(/[^a-zA-Z0-9-]/g, "");
        const path = join(outputDir, `${safeId}-project-brief.md`);
        const content = [
          "# AppForge AI — Project brief",
          "",
          `Request ID: ${job.id}`,
          `Created: ${job.createdAt}`,
          "",
          "## User request",
          job.prompt,
          "",
          "## Build workflow",
          "- Confirm the target platforms and core user journeys.",
          "- Generate a reviewable implementation plan.",
          "- Create project files in an isolated workspace.",
          "- Run checks and builds in a sandboxed executor.",
          "- Present diffs and build logs before export.",
          "",
          "> This artifact records the request. It is not an application build."
        ].join("\n");
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, content, "utf8");
        job.resultPath = path;
        job.status = "completed";
      } catch (error) {
        job.status = "failed";
        job.error = error instanceof Error ? error.message : "Unknown worker error";
      }
      job.updatedAt = new Date().toISOString();
      await persist();
    }
  } finally {
    workerBusy = false;
  }
}
async function readBody(req: import("node:http").IncomingMessage) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (raw.length > 20_000) throw new Error("Request body is too large");
  return JSON.parse(raw || "{}") as Record<string, unknown>;
}

await load();
const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.url === "/api/health" && req.method === "GET") return send(res, 200, { ok: true, worker: "online" });
  if (req.url === "/api/jobs" && req.method === "GET") return send(res, 200, { jobs });
  if (req.url === "/api/jobs" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 10_000) return send(res, 400, { error: "Prompt must contain 1–10,000 characters." });
      const job: Job = { id: randomUUID(), prompt, status: "queued", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      jobs.unshift(job);
      await persist();
      void runWorker();
      return send(res, 202, { job });
    } catch (error) {
      return send(res, 400, { error: error instanceof Error ? error.message : "Invalid request" });
    }
  }
  return send(res, 404, { error: "Not found" });
});
server.listen(4174, "127.0.0.1", () => {
  process.stdout.write("AppForge background worker API listening on http://127.0.0.1:4174\n");
});
