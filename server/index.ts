import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";

type JobStatus = "queued" | "running" | "completed" | "failed";
type Job = { id: string; prompt: string; status: JobStatus; createdAt: string; updatedAt: string; resultPath?: string; error?: string };
type Project = { id: string; name: string; platform: string; createdAt: string; updatedAt: string };
const dataDir = join(process.cwd(), ".appforge");
const jobsFile = join(dataDir, "jobs.json");
const projectsFile = join(dataDir, "projects.json");
const workspaceDir = join(process.cwd(), "workspace");
let jobs: Job[] = [];
let projects: Project[] = [];
let workerBusy = false;

async function persistJobs() {
  await mkdir(dataDir, { recursive: true });
  await writeFile(jobsFile, JSON.stringify(jobs, null, 2), "utf8");
}
async function persistProjects() {
  await mkdir(dataDir, { recursive: true });
  await writeFile(projectsFile, JSON.stringify(projects, null, 2), "utf8");
}
async function load() {
  try {
    jobs = JSON.parse(await readFile(jobsFile, "utf8")) as Job[];
    jobs = jobs.map(job => job.status === "running" ? { ...job, status: "queued", updatedAt: new Date().toISOString() } : job);
  } catch { jobs = []; }
  try { projects = JSON.parse(await readFile(projectsFile, "utf8")) as Project[]; }
  catch { projects = []; }
  await persistJobs();
  await persistProjects();
}
function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "http://127.0.0.1:5173",
    "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
    "access-control-allow-headers": "content-type",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(body));
}
function safeProjectPath(projectId: string, filePath: string) {
  if (!projects.some(project => project.id === projectId)) throw new Error("Project not found");
  const root = resolve(workspaceDir, projectId);
  const target = resolve(root, filePath || "README.md");
  if (target !== root && !target.startsWith(root + sep)) throw new Error("Invalid file path");
  return target;
}
async function listFiles(directory: string, root: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await listFiles(absolute, root));
    else if (entry.isFile()) result.push(relative(root, absolute).split(sep).join("/"));
  }
  return result.sort();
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
      await persistJobs();
      try {
        const safeId = job.id.replace(/[^a-zA-Z0-9-]/g, "");
        const path = join(process.cwd(), "generated", `${safeId}-project-brief.md`);
        const content = [
          "# AppForge AI — Project brief", "", `Request ID: ${job.id}`,
          `Created: ${job.createdAt}`, "", "## User request", job.prompt, "",
          "## Build workflow",
          "- Confirm the target platforms and core user journeys.",
          "- Generate a reviewable implementation plan.",
          "- Create project files in an isolated workspace.",
          "- Run checks and builds in a sandboxed executor.",
          "- Present diffs and build logs before export.", "",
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
      await persistJobs();
    }
  } finally { workerBusy = false; }
}
async function readBody(req: IncomingMessage) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_100_000) throw new Error("Request body is too large");
  }
  return JSON.parse(raw || "{}") as Record<string, unknown>;
}

await load();
const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  const url = new URL(req.url || "/", "http://127.0.0.1:4174");
  if (url.pathname === "/api/health" && req.method === "GET") return send(res, 200, { ok: true, worker: "online" });
  if (url.pathname === "/api/jobs" && req.method === "GET") return send(res, 200, { jobs });
  if (url.pathname === "/api/jobs" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 10_000) return send(res, 400, { error: "Prompt must contain 1–10,000 characters." });
      const job: Job = { id: randomUUID(), prompt, status: "queued", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      jobs.unshift(job);
      await persistJobs();
      void runWorker();
      return send(res, 202, { job });
    } catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : "Invalid request" }); }
  }
  if (url.pathname === "/api/projects" && req.method === "GET") return send(res, 200, { projects });
  if (url.pathname === "/api/projects" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const platform = typeof body.platform === "string" ? body.platform.trim() : "Web";
      if (!name || name.length > 80) return send(res, 400, { error: "Project name must contain 1–80 characters." });
      const project: Project = { id: randomUUID(), name, platform: platform.slice(0, 40), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      const root = join(workspaceDir, project.id);
      await mkdir(root, { recursive: true });
      await writeFile(join(root, "README.md"), `# ${name}\n\nProject workspace created by AppForge-AI.\n\nPlatform: ${project.platform}\n`, "utf8");
      projects.unshift(project);
      await persistProjects();
      return send(res, 201, { project });
    } catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : "Could not create project" }); }
  }
  const filesMatch = url.pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/files$/i);
  if (filesMatch && req.method === "GET") {
    try {
      const root = safeProjectPath(filesMatch[1], "");
      await mkdir(root, { recursive: true });
      return send(res, 200, { files: await listFiles(root, root) });
    } catch (error) { return send(res, 404, { error: error instanceof Error ? error.message : "Project not found" }); }
  }
  const fileMatch = url.pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/file$/i);
  if (fileMatch && (req.method === "GET" || req.method === "PUT")) {
    try {
      const projectId = fileMatch[1];
      const filePath = url.searchParams.get("path") || "README.md";
      const target = safeProjectPath(projectId, filePath);
      if (req.method === "GET") {
        const content = await readFile(target, "utf8");
        return send(res, 200, { path: filePath, content });
      }
      const body = await readBody(req);
      if (typeof body.content !== "string" || body.content.length > 1_000_000) return send(res, 400, { error: "File content must be text up to 1 MB." });
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, body.content, "utf8");
      const project = projects.find(item => item.id === projectId);
      if (project) { project.updatedAt = new Date().toISOString(); await persistProjects(); }
      return send(res, 200, { saved: true, path: filePath });
    } catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : "File operation failed" }); }
  }
  return send(res, 404, { error: "Not found" });
});
server.listen(4174, "127.0.0.1", () => process.stdout.write("AppForge background worker API listening on http://127.0.0.1:4174\n"));
