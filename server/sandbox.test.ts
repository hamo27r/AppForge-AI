import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { detectBuildTarget } from "./sandbox.ts";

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
    await writeFile(join(root, "gradlew"), "#!/bin/sh\\n");
    await writeFile(join(root, "settings.gradle.kts"), 'rootProject.name = "CatalogDemo"\\n');
    await mkdir(join(root, "app"));
    await writeFile(join(root, "app", "build.gradle.kts"), 'plugins { alias(libs.plugins.android.application) }\\nandroid { namespace = "example.app" }\\n');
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
