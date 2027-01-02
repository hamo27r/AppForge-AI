import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { createProjectPlan, generateProjectFiles, getAiProviderMetrics, getAiProviderStatus, type ImplementationPlan } from "./ai-provider.ts";
import { runSandboxedBuild } from "./sandbox.ts";
import { atomicWriteJson } from "./atomic-store.ts";
import { recoverInterruptedJobs } from "./job-state.ts";
import { getJobActionTransition, resolveWorkerFinalStatus } from "./job-lifecycle.ts";

type JobStatus = "queued" | "running" | "paused" | "awaiting_approval" | "completed" | "failed" | "cancelled" | "rejected";
type JobArtifact = { name: string; path: string };
type Job = { id: string; prompt: string; taskType?: "generate" | "plan" | "build"; plan?: ImplementationPlan; status: JobStatus; createdAt: string; updatedAt: string; resultPath?: string; projectId?: string; checkpointPath?: string; rolledBackAt?: string; artifacts?: JobArtifact[]; error?: string; attempts: number; logs: string[] };
type ProjectMemory = { summary: string; platform: string; stack: string[]; conventions: string[]; decisions: string[]; knownIssues: string[]; updatedAt: string };
type Project = { id: string; name: string; platform: string; createdAt: string; updatedAt: string; memory?: ProjectMemory };
const dataDir = join(process.cwd(), ".appforge");
const jobsFile = join(dataDir, "jobs.json");
const projectsFile = join(dataDir, "projects.json");
const providerRoutingFile = join(dataDir, "provider-routing.json");
const agentRoles = ["planner", "implementer", "reviewer", "repair"] as const;
type AgentRoleKey = typeof agentRoles[number];
let providerRouting: Partial<Record<AgentRoleKey, string>> = {};
const environmentProviderRouting: Partial<Record<AgentRoleKey, string>> = Object.fromEntries(agentRoles.flatMap(role => {
  const profile = process.env[`APPFORGE_AI_${role.toUpperCase()}_PROFILE`]?.trim();
  return profile && /^[A-Z0-9_]{1,40}$/i.test(profile) ? [[role, profile.toUpperCase()]] : [];
}));
function listProviderProfiles() {
  const names = new Set<string>();
  for (const key of Object.keys(process.env)) {
    const match = key.match(/^APPFORGE_PROVIDER_([A-Z0-9_]+)_(?:API_KEY|MODEL|BASE_URL)$/);
    if (match) names.add(match[1]);
  }
  return [...names].sort().map(name => ({
    name,
    model: process.env[`APPFORGE_PROVIDER_${name}_MODEL`] || null,
    configured: Boolean(process.env[`APPFORGE_PROVIDER_${name}_API_KEY`] && process.env[`APPFORGE_PROVIDER_${name}_MODEL`])
  }));
}
function applyProviderRouting() {
  for (const role of agentRoles) {
    const key = `APPFORGE_AI_${role.toUpperCase()}_PROFILE`;
    const profile = providerRouting[role] || environmentProviderRouting[role];
    if (profile) process.env[key] = profile;
    else delete process.env[key];
  }
}
const workspaceDir = join(process.cwd(), "workspace");
let jobs: Job[] = [];
let projects: Project[] = [];
let workerBusy = false;
const activeControllers = new Map<string, AbortController>();

function log(job: Job, message: string) {
  job.logs.push(`[${new Date().toISOString()}] ${message}`);
  if (job.logs.length > 100) job.logs = job.logs.slice(-100);
  job.updatedAt = new Date().toISOString();
}
async function persistJobs() {
  await atomicWriteJson(jobsFile, jobs);
}
async function persistProjects() {
  await atomicWriteJson(projectsFile, projects);
}
async function load() {
  try {
    jobs = JSON.parse(await readFile(jobsFile, "utf8")) as Job[];
    jobs = recoverInterruptedJobs(jobs);
  } catch { jobs = []; }
  try { projects = JSON.parse(await readFile(projectsFile, "utf8")) as Project[]; }
  catch { projects = []; }
  try {
    const saved = JSON.parse(await readFile(providerRoutingFile, "utf8")) as Record<string, unknown>;
    providerRouting = {};
    for (const role of agentRoles) {
      const profile = saved[role];
      if (typeof profile === "string" && /^[A-Z0-9_]{1,40}$/.test(profile)) providerRouting[role] = profile;
    }
    applyProviderRouting();
  } catch { providerRouting = {}; }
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
async function safeWorkspaceFilePath(root: string, filePath: string) {
  const normalized = filePath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  if (!normalized || normalized.startsWith("/") || segments.some(part => !part || part === "." || part === ".." || part.startsWith("."))) {
    throw new Error("Invalid project file path.");
  }
  const absoluteRoot = resolve(root);
  const rootInfo = await lstat(absoluteRoot);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error("Project workspace root is not a regular directory.");
  const target = resolve(absoluteRoot, normalized);
  if (!target.startsWith(absoluteRoot + sep)) throw new Error("Invalid project file path.");
  let current = absoluteRoot;
  for (const part of segments.slice(0, -1)) {
    current = join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error("Project path contains a non-directory or symbolic link.");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") break;
      throw error;
    }
  }
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error("Project file is not a regular file.");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return target;
}
function safeProjectPath(projectId: string, filePath: string) {
  if (!projects.some(project => project.id === projectId)) throw new Error("Project not found");
  const root = resolve(workspaceDir, projectId);
  const target = filePath ? resolve(root, filePath) : root;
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
async function createCheckpoint(projectId: string, jobId: string, root: string, files: Array<{ path: string; content: string }>) {
  const checkpointRoot = join(dataDir, "checkpoints", projectId, jobId);
  await mkdir(checkpointRoot, { recursive: true });
  const entries: Array<{ path: string; existed: boolean }> = [];
  for (const file of files) {
    const normalized = file.path.replace(/\\/g, "/");
    const segments = normalized.split("/");
    if (!normalized || normalized.startsWith("/") || segments.some(part => !part || part === "." || part === ".." || part.startsWith("."))) {
      throw new Error(`Unsafe generated file path rejected before checkpoint: ${file.path}`);
    }
    const target = await safeWorkspaceFilePath(root, normalized);
    let info;
    try { info = await lstat(target); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (info) {
      if (info.isSymbolicLink() || !info.isFile()) throw new Error(`Cannot checkpoint non-regular project file: ${normalized}`);
      const backup = resolve(checkpointRoot, normalized);
      if (!backup.startsWith(checkpointRoot + sep)) throw new Error("Checkpoint path escaped its workspace.");
      await mkdir(dirname(backup), { recursive: true });
      await copyFile(target, backup);
      entries.push({ path: normalized, existed: true });
    } else {
      entries.push({ path: normalized, existed: false });
    }
  }
  await writeFile(join(checkpointRoot, "manifest.json"), JSON.stringify({ projectId, jobId, createdAt: new Date().toISOString(), entries }, null, 2), "utf8");
  return relative(process.cwd(), checkpointRoot).split(sep).join("/");
}
async function readProjectFilesForAI(root: string): Promise<Array<{ path: string; content: string }>> {
  const paths = await listFiles(root, root);
  const result: Array<{ path: string; content: string }> = [];
  let totalBytes = 0;
  for (const path of paths) {
    if (result.length >= 30) break;
    const target = resolve(root, path);
    const info = await lstat(target);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 40_000 || totalBytes + info.size > 180_000) continue;
    const content = await readFile(target, "utf8");
    const size = Buffer.byteLength(content, "utf8");
    if (totalBytes + size > 180_000) continue;
    result.push({ path, content });
    totalBytes += size;
  }
  return result;
}

async function collectBuildArtifacts(projectRoot: string, jobId: string): Promise<JobArtifact[]> {
  const found: string[] = [];
  const ignored = new Set([".git", ".gradle", "node_modules", ".appforge"]);
  async function walk(directory: string): Promise<void> {
    if (found.length >= 20) return;
    let entries;
    try { entries = await readdir(directory, { withFileTypes: true }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      if (found.length >= 20) break;
      if (entry.isSymbolicLink()) continue;
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!ignored.has(entry.name)) await walk(absolute);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".apk")) {
        const info = await lstat(absolute);
        if (info.isFile() && !info.isSymbolicLink() && info.size > 0 && info.size <= 500 * 1024 * 1024) found.push(absolute);
      }
    }
  }
  await walk(projectRoot);
  const artifactRoot = resolve(dataDir, "artifacts", jobId);
  await mkdir(artifactRoot, { recursive: true });
  const artifacts: JobArtifact[] = [];
  for (let index = 0; index < found.length; index += 1) {
    const source = found[index];
    const relativeName = relative(projectRoot, source).split(sep).join("__");
    const name = relativeName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-180) || `app-${index + 1}.apk`;
    const destination = resolve(artifactRoot, name);
    await copyFile(source, destination);
    artifacts.push({ name, path: relative(process.cwd(), destination).split(sep).join("/") });
  }
  return artifacts;
}

const wait = (ms: number) => new Promise(resolveWait => setTimeout(resolveWait, ms));
async function runWorker() {
  if (workerBusy) return;
  workerBusy = true;
  try {
    while (true) {
      const job = jobs.find(item => item.status === "queued");
      if (!job) break;
      job.status = "running";
      job.attempts += 1;
      log(job, `Worker started (attempt ${job.attempts}).`);
      await persistJobs();
      const controller = new AbortController();
      activeControllers.set(job.id, controller);
      try {
        if (job.taskType === "plan") {
          log(job, "Preparing an implementation plan. No project files will be changed before approval.");
          await persistJobs();
          const targetProject = job.projectId ? projects.find(item => item.id === job.projectId) : undefined;
          if (job.projectId && !targetProject) throw new Error("The target project no longer exists.");
          const existingRoot = targetProject ? safeProjectPath(targetProject.id, "") : undefined;
          const existingFiles = existingRoot ? await readProjectFilesForAI(existingRoot) : [];
          const plan = await createProjectPlan(job.prompt, targetProject ? {
            name: targetProject.name, platform: targetProject.platform,
            memory: targetProject.memory, files: existingFiles
          } : undefined, controller.signal);
          if (job.status !== "running") {
            log(job, "Planning finished after job state changed; no approval request was created.");
          } else {
            job.plan = plan;
            job.status = "awaiting_approval";
            log(job, "Plan is ready for review. No source files have been generated or modified.");
          }
          await persistJobs();
          continue;
        }
        if (job.taskType === "build") {
          if (!job.projectId) throw new Error("Build job is missing its project ID.");
          const root = safeProjectPath(job.projectId, "");
          log(job, "Starting isolated Docker build for the selected project.");
          await persistJobs();
          const result = await runSandboxedBuild(root, controller.signal);
          if (result.command.includes("android-gradle")) {
            job.artifacts = await collectBuildArtifacts(root, job.id);
            if (job.artifacts.length === 0) throw new Error("Android Gradle build returned success but no APK was found under the project workspace.");
            log(job, `Captured ${job.artifacts.length} APK artifact(s) for download.`);
          }
          const finalStatus = resolveWorkerFinalStatus(job.status, "completed");
          if (finalStatus !== "completed") {
            log(job, `Build finished after job state changed to ${finalStatus}; result was not marked successful.`);
          } else {
            job.status = finalStatus;
            log(job, `Sandbox build passed. ${result.command}`);
            if (result.output) log(job, result.output.slice(-3000));
          }
          await persistJobs();
          continue;
        }
        log(job, "Requesting project source files from the configured AI provider.");
        await persistJobs();
        const targetProject = job.projectId ? projects.find(item => item.id === job.projectId) : undefined;
        if (job.projectId && !targetProject) throw new Error("The target project no longer exists.");
        const existingRoot = targetProject ? safeProjectPath(targetProject.id, "") : undefined;
        const existingFiles = existingRoot ? await readProjectFilesForAI(existingRoot) : [];
        const files = await generateProjectFiles(job.prompt, targetProject ? {
          name: targetProject.name,
          platform: targetProject.platform,
          memory: targetProject.memory,
          files: existingFiles
        } : undefined, controller.signal, job.plan);
        if (job.status !== "running") {
          log(job, `Generation finished after job state changed to ${job.status}; output was not applied.`);
          await persistJobs();
          continue;
        }
        const project: Project = targetProject ?? {
          id: randomUUID(),
          name: job.prompt.slice(0, 64).replace(/\\s+/g, " ").trim() || "AI generated project",
          platform: "AI generated",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        const root = targetProject ? safeProjectPath(targetProject.id, "") : join(workspaceDir, project.id);
        await mkdir(root, { recursive: true });
        job.checkpointPath = await createCheckpoint(project.id, job.id, root, files);
        log(job, `Recovery checkpoint saved: ${job.checkpointPath}`);
        await persistJobs();
        for (const file of files) {
          if (job.status !== "running") {
            log(job, `File application stopped because the job is now ${job.status}.`);
            break;
          }
          const normalized = file.path.replace(/\\/g, "/");
          const segments = normalized.split("/");
          if (!normalized || normalized.startsWith("/") || segments.some(part => !part || part === "." || part === ".." || part.startsWith("."))) {
            throw new Error(`Unsafe generated file path rejected: ${file.path}`);
          }
          const target = await safeWorkspaceFilePath(root, normalized);
          await mkdir(dirname(target), { recursive: true });
          await writeFile(target, file.content, "utf8");
          log(job, `Created ${normalized}`);
          await persistJobs();
        }
        if (resolveWorkerFinalStatus(job.status, "completed") === "completed") {
          project.updatedAt = new Date().toISOString();
          if (!targetProject) projects.unshift(project);
          await persistProjects();
          job.projectId = project.id;
          job.resultPath = `workspace/${project.id}/`;
          job.status = "completed";
          log(job, `AI generated ${files.length} project files in ${targetProject ? "the existing project" : "a new project"}. No generated code was executed.`);
        } else {
          log(job, `Job state changed to ${job.status}; generated files were not marked as a successful completion.`);
        }
      } catch (error) {
        if (resolveWorkerFinalStatus(job.status, "failed") === "failed") {
          job.status = "failed";
          job.error = error instanceof Error ? error.message : "Unknown worker error";
          log(job, `Job failed: ${job.error}`);
        } else {
          log(job, `Worker stopped after job state changed to ${job.status}.`);
        }
      } finally {
        activeControllers.delete(job.id);
      }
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
if (jobs.some(job => job.status === "queued")) void runWorker();
const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  const url = new URL(req.url || "/", "http://127.0.0.1:4174");
  if (url.pathname === "/api/health" && req.method === "GET") { const ai = getAiProviderStatus(); const metrics = await getAiProviderMetrics(); return send(res, 200, { ok: true, worker: "online", aiProviderConfigured: ai.configured, agents: ai.agents, providerMetrics: metrics, providerProfiles: listProviderProfiles() }); }
  if (url.pathname === "/api/provider-profiles" && req.method === "GET") {
    const ai = getAiProviderStatus();
    return send(res, 200, { profiles: listProviderProfiles(), agents: ai.agents });
  }
  if (url.pathname === "/api/provider-profiles/assignment" && req.method === "PUT") {
    const body = await readBody(req);
    const role = typeof body.role === "string" ? body.role.toLowerCase() : "";
    const profile = body.profile;
    if (!agentRoles.includes(role as AgentRoleKey)) return send(res, 400, { error: "Choose a valid agent role." });
    if (profile !== null && (typeof profile !== "string" || !/^[A-Za-z0-9_]{1,40}$/.test(profile))) return send(res, 400, { error: "Choose a valid provider profile or environment default." });
    const normalized = typeof profile === "string" ? profile.toUpperCase() : null;
    if (normalized && !listProviderProfiles().some(item => item.name === normalized && item.configured)) return send(res, 400, { error: "That profile is not fully configured on the worker host." });
    const next = { ...providerRouting };
    if (normalized) next[role as AgentRoleKey] = normalized;
    else delete next[role as AgentRoleKey];
    await mkdir(dataDir, { recursive: true });
    await writeFile(providerRoutingFile, JSON.stringify(next, null, 2), "utf8");
    providerRouting = next;
    applyProviderRouting();
    const ai = getAiProviderStatus();
    return send(res, 200, { profiles: listProviderProfiles(), agents: ai.agents });
  }


  const artifactListMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/artifacts$/i);
  if (artifactListMatch && req.method === "GET") {
    const job = jobs.find(item => item.id === artifactListMatch[1]);
    if (!job) return send(res, 404, { error: "Job not found." });
    return send(res, 200, { artifacts: (job.artifacts ?? []).map((artifact, index) => ({ name: artifact.name, url: `/api/jobs/${job.id}/artifacts/${index}` })) });
  }
  const artifactDownloadMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/artifacts\/(\d+)$/i);
  if (artifactDownloadMatch && req.method === "GET") {
    const job = jobs.find(item => item.id === artifactDownloadMatch[1]);
    const artifact = job?.artifacts?.[Number(artifactDownloadMatch[2])];
    if (!job || !artifact) return send(res, 404, { error: "Build artifact not found." });
    try {
      const artifactBase = resolve(dataDir, "artifacts", job.id);
      const target = resolve(process.cwd(), artifact.path);
      if (!target.startsWith(artifactBase + sep)) throw new Error("Invalid artifact location.");
      const info = await lstat(target);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 500 * 1024 * 1024) throw new Error("Artifact is not a regular downloadable file.");
      res.writeHead(200, {
        "content-type": "application/vnd.android.package-archive",
        "content-length": info.size,
        "content-disposition": `attachment; filename="${artifact.name}"`,
        "x-content-type-options": "nosniff"
      });
      const stream = createReadStream(target);
      stream.on("error", () => { if (!res.headersSent) send(res, 500, { error: "Could not read build artifact." }); else res.destroy(); });
      stream.pipe(res);
      return;
    } catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : "Artifact download failed." }); }
  }

  if (url.pathname === "/api/jobs" && req.method === "GET") return send(res, 200, { jobs });
  const rejectMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/reject$/i);
  if (rejectMatch && req.method === "POST") {
    const job = jobs.find(item => item.id === rejectMatch[1]);
    if (!job) return send(res, 404, { error: "Job not found." });
    if (job.status !== "awaiting_approval" || !job.plan) return send(res, 409, { error: "This job is not waiting for an approval decision." });
    job.status = "rejected";
    log(job, "Implementation plan rejected by the user. No project files were generated or changed.");
    await persistJobs();
    return send(res, 200, { job });
  }

  const approveMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/approve$/i);
  if (approveMatch && req.method === "POST") {
    const job = jobs.find(item => item.id === approveMatch[1]);
    if (!job) return send(res, 404, { error: "Job not found." });
    if (job.status !== "awaiting_approval" || !job.plan) return send(res, 409, { error: "This job is not waiting for an approval decision." });
    job.taskType = "generate";
    job.status = "queued";
    job.error = undefined;
    log(job, "Implementation approved by the user. The worker may now generate source files.");
    await persistJobs();
    void runWorker();
    return send(res, 202, { job });
  }

  if (url.pathname === "/api/jobs" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt || prompt.length > 10_000) return send(res, 400, { error: "Prompt must contain 1–10,000 characters." });
      const projectId = typeof body.projectId === "string" ? body.projectId : undefined;
      if (projectId && !projects.some(project => project.id === projectId)) return send(res, 404, { error: "Target project not found." });
      const mode = body.mode === "Guided" ? "Guided" : "Auto";
      const job: Job = { id: randomUUID(), prompt, taskType: mode === "Guided" ? "plan" : "generate", projectId, status: "queued", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), attempts: 0, logs: [] };
      log(job, mode === "Guided" ? "Guided request queued for planning only. Approval will be required before implementation." : "Request accepted and persisted in the background queue.");
      jobs.unshift(job);
      await persistJobs();
      void runWorker();
      return send(res, 202, { job });
    } catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : "Invalid request" }); }
  }
  const jobAction = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/(pause|resume|cancel|retry)$/i);
  if (jobAction && req.method === "POST") {
    const job = jobs.find(item => item.id === jobAction[1]);
    if (!job) return send(res, 404, { error: "Job not found" });
    const action = jobAction[2] as "pause" | "resume" | "cancel" | "retry";
    const nextStatus = getJobActionTransition(job.status, action);
    if (!nextStatus) return send(res, 409, { error: `Cannot ${action} a ${job.status} job.` });
    job.status = nextStatus;
    if (action === "pause" || action === "cancel") activeControllers.get(job.id)?.abort();
    if (action === "resume" || action === "retry") { job.error = undefined; job.resultPath = undefined; if (action === "retry") job.artifacts = undefined; }
    log(job, `Job ${action} requested.`);
    await persistJobs();
    if (job.status === "queued") void runWorker();
    return send(res, 200, { job });
  }
  const rollbackMatch = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)\/rollback$/i);
  if (rollbackMatch && req.method === "POST") {
    const job = jobs.find(item => item.id === rollbackMatch[1]);
    if (!job) return send(res, 404, { error: "Job not found." });
    if ((job.status !== "completed" && job.status !== "failed") || !job.projectId || !job.checkpointPath || job.rolledBackAt) {
      return send(res, 409, { error: "This job has no available recovery checkpoint." });
    }
    try {
      const checkpointBase = resolve(dataDir, "checkpoints");
      const checkpointRoot = resolve(process.cwd(), job.checkpointPath);
      if (!checkpointRoot.startsWith(checkpointBase + sep)) throw new Error("Invalid checkpoint location.");
      const manifest = JSON.parse(await readFile(join(checkpointRoot, "manifest.json"), "utf8")) as {
        projectId?: string; jobId?: string; entries?: Array<{ path: string; existed: boolean }>;
      };
      if (manifest.projectId !== job.projectId || manifest.jobId !== job.id || !Array.isArray(manifest.entries)) {
        throw new Error("Checkpoint manifest is invalid.");
      }
      const projectRoot = safeProjectPath(job.projectId, "");
      for (const entry of manifest.entries) {
        if (!entry || typeof entry.path !== "string" || typeof entry.existed !== "boolean") throw new Error("Invalid checkpoint entry.");
        const normalized = entry.path.replace(/\\/g, "/");
        const segments = normalized.split("/");
        if (!normalized || normalized.startsWith("/") || segments.some(part => !part || part === "." || part === ".." || part.startsWith("."))) {
          throw new Error("Unsafe path in checkpoint manifest.");
        }
        const target = await safeWorkspaceFilePath(projectRoot, normalized);
        if (entry.existed) {
          const backup = resolve(checkpointRoot, normalized);
          if (!backup.startsWith(checkpointRoot + sep)) throw new Error("Checkpoint backup path escaped checkpoint workspace.");
          const backupInfo = await lstat(backup);
          if (!backupInfo.isFile() || backupInfo.isSymbolicLink()) throw new Error("Checkpoint backup is not a regular file.");
          await mkdir(dirname(target), { recursive: true });
          await copyFile(backup, target);
        } else {
          try {
            const targetInfo = await lstat(target);
            if (targetInfo.isSymbolicLink() || !targetInfo.isFile()) throw new Error("Refusing to remove a non-regular generated path.");
            await unlink(target);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
          }
        }
      }
      job.rolledBackAt = new Date().toISOString();
      const restoredProject = projects.find(item => item.id === job.projectId);
      if (restoredProject) { restoredProject.updatedAt = job.rolledBackAt; await persistProjects(); }
      log(job, "Project files restored from the pre-generation checkpoint.");
      await persistJobs();
      return send(res, 200, { restored: true, job });
    } catch (error) {
      return send(res, 400, { error: error instanceof Error ? error.message : "Checkpoint restore failed." });
    }
  }
  const buildMatch = url.pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/build$/i);
  if (buildMatch && req.method === "POST") {
    const project = projects.find(item => item.id === buildMatch[1]);
    if (!project) return send(res, 404, { error: "Project not found" });
    const job: Job = {
      id: randomUUID(), prompt: `Build project: ${project.name}`, taskType: "build",
      projectId: project.id, status: "queued", createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(), attempts: 0, logs: []
    };
    log(job, "Build request accepted and persisted.");
    jobs.unshift(job);
    await persistJobs();
    void runWorker();
    return send(res, 202, { job });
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
      await writeFile(join(root, "README.md"), `# ${name}\\n\\nProject workspace created by AppForge-AI.\\n\\nPlatform: ${project.platform}\\n`, "utf8");
      projects.unshift(project);
      await persistProjects();
      return send(res, 201, { project });
    } catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : "Could not create project" }); }
  }
  const memoryMatch = url.pathname.match(/^\/api\/projects\/([a-f0-9-]+)\/memory$/i);
  if (memoryMatch && (req.method === "GET" || req.method === "PUT")) {
    const project = projects.find(item => item.id === memoryMatch[1]);
    if (!project) return send(res, 404, { error: "Project not found" });
    if (req.method === "GET") return send(res, 200, { memory: project.memory ?? null });
    try {
      const body = await readBody(req);
      const asTextList = (value: unknown, field: string) => {
        if (!Array.isArray(value) || value.length > 100 || value.some(item => typeof item !== "string" || item.length > 500)) {
          throw new Error(`Memory field ${field} must be an array of up to 100 strings (500 characters each).`);
        }
        return value as string[];
      };
      if (typeof body.summary !== "string" || body.summary.length > 10_000) {
        return send(res, 400, { error: "Memory summary must be text up to 10,000 characters." });
      }
      const memory: ProjectMemory = {
        summary: body.summary,
        platform: typeof body.platform === "string" ? body.platform.slice(0, 80) : project.platform,
        stack: asTextList(body.stack ?? [], "stack"),
        conventions: asTextList(body.conventions ?? [], "conventions"),
        decisions: asTextList(body.decisions ?? [], "decisions"),
        knownIssues: asTextList(body.knownIssues ?? [], "knownIssues"),
        updatedAt: new Date().toISOString()
      };
      project.memory = memory;
      project.updatedAt = memory.updatedAt;
      await persistProjects();
      return send(res, 200, { saved: true, memory });
    } catch (error) {
      return send(res, 400, { error: error instanceof Error ? error.message : "Invalid project memory" });
    }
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
      const projectRoot = safeProjectPath(projectId, "");
      const target = await safeWorkspaceFilePath(projectRoot, filePath);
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
server.listen(4174, "127.0.0.1", () => process.stdout.write("AppForge background worker API listening on http://127.0.0.1:4174\\n"));
