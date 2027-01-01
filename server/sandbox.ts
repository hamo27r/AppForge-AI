import { spawn } from "node:child_process";
import { readFile, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

type PackageManifest = { scripts?: Record<string, string> };

export async function runSandboxedBuild(projectRoot: string, signal?: AbortSignal): Promise<{ command: string; output: string }> {
  const root = resolve(projectRoot);
  let manifest: PackageManifest;
  try {
    manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8")) as PackageManifest;
  } catch {
    throw new Error("Sandbox build currently supports Node.js projects with a valid package.json.");
  }
  if (!manifest.scripts?.build) {
    throw new Error("No package.json build script was found. Source generation succeeded, but no build was run.");
  }

  const image = process.env.APPFORGE_SANDBOX_IMAGE || "node:22-alpine";
  const uid = typeof process.getuid === "function" ? process.getuid() : 1000;
  const gid = typeof process.getgid === "function" ? process.getgid() : 1000;
  const command = "if [ -f package-lock.json ]; then npm ci --offline --ignore-scripts; elif [ -f pnpm-lock.yaml ]; then corepack pnpm install --offline --ignore-scripts; elif [ -f yarn.lock ]; then corepack yarn install --offline --ignore-scripts; fi && npm run build";
  const cidFile = join(tmpdir(), `appforge-${randomUUID()}.cid`);
  const args = [
    "run", "--rm", "--cidfile", cidFile, "--network", "none",
    "--cpus", "1", "--memory", "1024m", "--memory-swap", "1024m",
    "--pids-limit", "128", "--security-opt", "no-new-privileges",
    "--cap-drop", "ALL", "--read-only",
    "--tmpfs", "/tmp:rw,nosuid,nodev,noexec,size=128m",
    "--user", `${uid}:${gid}`,
    "-v", `${root}:/workspace:rw`, "-w", "/workspace",
    image, "sh", "-lc", command
  ];

  return await new Promise((resolvePromise, reject) => {
    const child = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let output = "";
    let settled = false;
    const append = (chunk: Buffer) => {
      output = (output + chunk.toString("utf8")).slice(-60_000);
    };
    const stopContainer = async () => {
      try {
        const containerId = (await readFile(cidFile, "utf8")).trim();
        if (!containerId) return;
        await new Promise<void>(resolveStop => {
          const stopper = spawn("docker", ["stop", "--time", "3", containerId], { stdio: "ignore", windowsHide: true });
          const stopTimer = setTimeout(() => { stopper.kill("SIGKILL"); resolveStop(); }, 5_000);
          stopTimer.unref();
          stopper.once("close", () => { clearTimeout(stopTimer); resolveStop(); });
          stopper.once("error", () => { clearTimeout(stopTimer); resolveStop(); });
        });
      } catch { /* Container may not have been created yet. */ }
    };
    const terminate = () => {
      void stopContainer().finally(() => child.kill("SIGTERM"));
      const killTimer = setTimeout(() => child.kill("SIGKILL"), 8_000);
      killTimer.unref();
    };
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      void unlink(cidFile).catch(() => undefined);
    };
    const onAbort = () => { if (!settled) terminate(); };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    if (signal?.aborted) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      terminate();
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(`Sandbox build timed out after 5 minutes.\n${output}`));
      }
    }, 300_000);
    timer.unref();
    child.on("error", error => {
      clearTimeout(timer);
      cleanup();
      if (!settled) {
        settled = true;
        reject(new Error(`Could not start Docker sandbox: ${error.message}. Install Docker Engine/Desktop and ensure the daemon is running.`));
      }
    });
    child.on("close", code => {
      clearTimeout(timer);
      cleanup();
      if (settled) return;
      settled = true;
      if (signal?.aborted) reject(new Error("Sandbox build cancelled."));
      else if (code !== 0) reject(new Error(`Sandbox build failed (exit code ${code}).\n${output}`));
      else resolvePromise({ command: "docker run (isolated npm run build)", output });
    });
  });
}
