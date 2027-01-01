import { spawn } from "node:child_process";
import { lstat, mkdir, readFile, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { createHash, randomUUID } from "node:crypto";

type PackageManifest = { scripts?: Record<string, string> };

export type BuildTarget = "android-gradle" | "gradle-jvm" | "node";

async function isRegularFile(path: string): Promise<boolean> {
  try {
    const info = await lstat(path);
    return info.isFile() && !info.isSymbolicLink();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function detectBuildTarget(projectRoot: string): Promise<BuildTarget> {
  const root = resolve(projectRoot);
  const hasWrapper = await isRegularFile(resolve(root, "gradlew"));
  const hasSettings = await isRegularFile(resolve(root, "settings.gradle")) ||
    await isRegularFile(resolve(root, "settings.gradle.kts"));
  if (hasSettings) {
    const gradleFiles = [
      "build.gradle", "build.gradle.kts",
      "app/build.gradle", "app/build.gradle.kts"
    ];
    for (const file of gradleFiles) {
      const path = resolve(root, file);
      if (!(await isRegularFile(path))) continue;
      const source = await readFile(path, "utf8");
      if (/com\.android\.(application|library)|com\.android\.tools\.build:gradle|libs\.plugins\.android|^\s*android\s*\{/m.test(source)) {
        return "android-gradle";
      }
    }
    if (hasWrapper) return "gradle-jvm";
  }
  if (await isRegularFile(resolve(root, "package.json"))) return "node";
  throw new Error("Unsupported project: provide package.json for Node.js or gradlew plus settings.gradle for Gradle/Android.");
}

export async function runSandboxedBuild(projectRoot: string, signal?: AbortSignal): Promise<{ command: string; output: string }> {
  const root = resolve(projectRoot);
  const target = await detectBuildTarget(root);
  let image: string;
  let command: string;
  let resources: string[];
  if (target === "android-gradle") {
    image = process.env.APPFORGE_ANDROID_SANDBOX_IMAGE || "appforge-android:gradle-8.7-agp-8.6.1";
    if (!image) {
      throw new Error("Android build detected, but APPFORGE_ANDROID_SANDBOX_IMAGE is not configured. Set it to a trusted image containing Android SDK, Java, Gradle wrapper support, and the project's offline dependency cache.");
    }
    const wrapperJar = await isRegularFile(resolve(root, "gradle/wrapper/gradle-wrapper.jar"));
    if (wrapperJar) {
      const wrapperProperties = await readFile(resolve(root, "gradle/wrapper/gradle-wrapper.properties"), "utf8").catch(() => "");
      const wrapperVersion = wrapperProperties.match(/gradle-([0-9]+\.[0-9]+(?:\.[0-9]+)?)-(?:bin|all)\.zip/)?.[1];
      if (wrapperVersion !== "8.7") {
        throw new Error(`The bundled Android sandbox currently supports Gradle Wrapper 8.7 only; this project declares ${wrapperVersion || "an unknown version"}. Use a matching build image before building this project.`);
      }
    }
    command = 'if [ ! -f /gradle-cache/.appforge-seed-ready ]; then cp -a /opt/appforge-gradle-seed/. /gradle-cache/; fi; export GRADLE_USER_HOME=/gradle-cache; export ANDROID_USER_HOME=/tmp/.android; mkdir -p "$ANDROID_USER_HOME"; test -n "$ANDROID_HOME$ANDROID_SDK_ROOT" || { echo "Android SDK is missing from the configured build image."; exit 20; }; if [ -f gradle/wrapper/gradle-wrapper.jar ] && [ -f gradlew ]; then sh ./gradlew --offline --no-daemon --stacktrace assembleDebug; else gradle --offline --no-daemon --stacktrace assembleDebug; fi';
    resources = ["--cpus", "2", "--memory", "4096m", "--memory-swap", "4096m", "--pids-limit", "256", "--tmpfs", "/tmp:rw,nosuid,nodev,size=512m"];
  } else if (target === "gradle-jvm") {
    image = process.env.APPFORGE_GRADLE_SANDBOX_IMAGE || "";
    if (!image) throw new Error("Gradle project detected, but APPFORGE_GRADLE_SANDBOX_IMAGE is not configured.");
    command = "export GRADLE_USER_HOME=/gradle-cache; sh ./gradlew --offline --no-daemon --stacktrace build";
    resources = ["--cpus", "2", "--memory", "2048m", "--memory-swap", "2048m", "--pids-limit", "192", "--tmpfs", "/tmp:rw,nosuid,nodev,size=256m"];
  } else {
    let manifest: PackageManifest;
    try {
      manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8")) as PackageManifest;
    } catch {
      throw new Error("Node.js project has an invalid package.json.");
    }
    if (!manifest.scripts?.build) {
      throw new Error("No package.json build script was found. Source generation succeeded, but no build was run.");
    }
    image = process.env.APPFORGE_SANDBOX_IMAGE || "node:22-alpine";
    command = "if [ -f package-lock.json ]; then npm ci --offline --ignore-scripts; elif [ -f pnpm-lock.yaml ]; then corepack pnpm install --offline --ignore-scripts; elif [ -f yarn.lock ]; then corepack yarn install --offline --ignore-scripts; fi && npm run build";
    resources = ["--cpus", "1", "--memory", "1024m", "--memory-swap", "1024m", "--pids-limit", "128", "--tmpfs", "/tmp:rw,nosuid,nodev,noexec,size=128m"];
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : 1000;
  const gid = typeof process.getgid === "function" ? process.getgid() : 1000;

  let gradleCacheDir = "";
  if (target !== "node") {
    const cacheKey = createHash("sha256").update(root).digest("hex").slice(0, 20);
    gradleCacheDir = resolve(process.cwd(), ".appforge", "gradle-cache", cacheKey);
    await mkdir(gradleCacheDir, { recursive: true });
    const cacheInfo = await lstat(gradleCacheDir);
    if (!cacheInfo.isDirectory() || cacheInfo.isSymbolicLink()) throw new Error("Gradle cache path must be a regular directory.");
  }
  const cidFile = join(tmpdir(), `appforge-${randomUUID()}.cid`);
  const args = [
    "run", "--rm", "--cidfile", cidFile, "--network", "none",
    ...resources,
    "--security-opt", "no-new-privileges",
    "--cap-drop", "ALL", "--read-only",
    ...(target === "node" ? [] : ["-v", `${gradleCacheDir}:/gradle-cache:rw`]),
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
      else resolvePromise({ command: `docker run (isolated ${target} build)`, output });
    });
  });
}
