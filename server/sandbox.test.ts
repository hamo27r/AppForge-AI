import assert from "node:assert/strict";
import { chmod, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { detectBuildTarget, runSandboxedBuild } from "./sandbox.ts";

async function withProject(run: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "appforge-build-target-"));
  try { await run(root); }
  finally { await rm(root, { recursive: true, force: true }); }
}

test("detects Android Gradle projects", async () => {
  await withProject(async root => {
    await writeFile(join(root, "gradlew"), "#!/bin/sh\n");
    await writeFile(join(root, "settings.gradle.kts"), 'rootProject.name = "Demo"\n');
    await mkdir(join(root, "app"));
    await writeFile(join(root, "app", "build.gradle.kts"), 'plugins { id("com.android.application") }\n');
    assert.equal(await detectBuildTarget(root), "android-gradle");
  });
});

test("detects Android projects using version-catalog plugin aliases", async () => {
  await withProject(async root => {
    await writeFile(join(root, "gradlew"), "#!/bin/sh\n");
    await writeFile(join(root, "settings.gradle.kts"), 'rootProject.name = "CatalogDemo"\n');
    await mkdir(join(root, "app"));
    await writeFile(join(root, "app", "build.gradle.kts"), 'plugins { alias(libs.plugins.android.application) }\nandroid { namespace = "example.app" }\n');
    assert.equal(await detectBuildTarget(root), "android-gradle");
  });
});

test("detects ordinary Gradle projects", async () => {
  await withProject(async root => {
    await writeFile(join(root, "gradlew"), "#!/bin/sh\n");
    await writeFile(join(root, "settings.gradle"), 'rootProject.name = "Library"\n');
    await writeFile(join(root, "build.gradle"), "plugins { id 'java' }\n");
    assert.equal(await detectBuildTarget(root), "gradle-jvm");
  });
});

test("detects Node.js projects", async () => {
  await withProject(async root => {
    await writeFile(join(root, "package.json"), JSON.stringify({ scripts: { build: "tsc" } }));
    assert.equal(await detectBuildTarget(root), "node");
  });
});

test("rejects unsupported project layouts", async () => {
  await withProject(async root => {
    await assert.rejects(detectBuildTarget(root), /Unsupported project/);
  });
});

test("does not follow a symbolic Gradle wrapper", async () => {
  await withProject(async root => {
    const realWrapper = join(root, "real-gradlew");
    await writeFile(realWrapper, "#!/bin/sh\n");
    await symlink(realWrapper, join(root, "gradlew"));
    await writeFile(join(root, "settings.gradle"), 'rootProject.name = "Unsafe"\n');
    await writeFile(join(root, "build.gradle"), "plugins { id 'java' }\n");
    await assert.rejects(detectBuildTarget(root), /Unsupported project/);
  });
});


async function withMockDocker(run: (root: string, argsFile: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "appforge-mock-docker-"));
  const bin = join(root, "bin");
  await mkdir(bin);
  const argsFile = join(root, "docker-args.txt");
  const docker = join(bin, "docker");
  await writeFile(docker, '#!/bin/sh\nprintf "%s\n" "$@" > "$APPFORGE_TEST_DOCKER_ARGS_FILE"\necho "mock build complete"\n');
  await chmod(docker, 0o755);
  const oldPath = process.env.PATH;
  const oldArgs = process.env.APPFORGE_TEST_DOCKER_ARGS_FILE;
  process.env.PATH = `${bin}:${oldPath || ""}`;
  process.env.APPFORGE_TEST_DOCKER_ARGS_FILE = argsFile;
  try { await run(root, argsFile); }
  finally {
    if (oldPath === undefined) delete process.env.PATH; else process.env.PATH = oldPath;
    if (oldArgs === undefined) delete process.env.APPFORGE_TEST_DOCKER_ARGS_FILE; else process.env.APPFORGE_TEST_DOCKER_ARGS_FILE = oldArgs;
    await rm(root, { recursive: true, force: true });
  }
}

test("runs Node builds in a network-disabled Docker container", async () => {
  await withMockDocker(async (root, argsFile) => {
    const project = join(root, "node-project");
    await mkdir(project);
    await writeFile(join(project, "package.json"), JSON.stringify({ scripts: { build: "vite build" } }));
    const result = await runSandboxedBuild(project);
    const args = await readFile(argsFile, "utf8");
    assert.match(result.command, /node build/);
    assert.ok(args.includes("--network\nnone"));
    assert.match(args, /node:22-alpine/);
    assert.match(args, /npm run build/);
  });
});

test("runs Android builds offline with a per-project Gradle cache", async () => {
  await withMockDocker(async (root, argsFile) => {
    const project = join(root, "android-project");
    await mkdir(join(project, "app"), { recursive: true });
    await mkdir(join(project, "gradle", "wrapper"), { recursive: true });
    await writeFile(join(project, "gradle", "wrapper", "gradle-wrapper.properties"), "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.7-bin.zip\n");
    await writeFile(join(project, "settings.gradle.kts"), 'rootProject.name = "Demo"\n');
    await writeFile(join(project, "app", "build.gradle.kts"), 'plugins { id("com.android.application") }\n');
    const previousImage = process.env.APPFORGE_ANDROID_SANDBOX_IMAGE;
    process.env.APPFORGE_ANDROID_SANDBOX_IMAGE = "appforge-android-test:local";
    try {
      const result = await runSandboxedBuild(project);
      const args = await readFile(argsFile, "utf8");
      assert.match(result.command, /android-gradle build/);
      assert.match(args, /appforge-android-test:local/);
      assert.ok(args.includes("--network\nnone"));
      assert.match(args, /--offline/);
      assert.match(args, /assembleDebug/);
      assert.ok(args.includes("/gradle-cache"));
      assert.ok(args.includes("cp -a /opt/appforge-gradle-seed"));
      assert.ok(args.includes("gradle --offline --no-daemon --stacktrace assembleDebug"));
    } finally {
      if (previousImage === undefined) delete process.env.APPFORGE_ANDROID_SANDBOX_IMAGE;
      else process.env.APPFORGE_ANDROID_SANDBOX_IMAGE = previousImage;
    }
  });
});


test("rejects Android projects whose Gradle wrapper does not match the pinned image", async () => {
  await withMockDocker(async root => {
    const project = join(root, "android-project");
    await mkdir(join(project, "app"), { recursive: true });
    await mkdir(join(project, "gradle", "wrapper"), { recursive: true });
    await writeFile(join(project, "gradlew"), "#!/bin/sh\n");
    await writeFile(join(project, "settings.gradle.kts"), 'rootProject.name = "Demo"\n');
    await writeFile(join(project, "app", "build.gradle.kts"), 'plugins { id("com.android.application") }\n');
    await writeFile(join(project, "gradle", "wrapper", "gradle-wrapper.properties"), "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.9-bin.zip\n");
    await writeFile(join(project, "gradle", "wrapper", "gradle-wrapper.jar"), "wrapper jar placeholder");
    await assert.rejects(runSandboxedBuild(project), /supports Gradle Wrapper 8.7 only/);
  });
});
