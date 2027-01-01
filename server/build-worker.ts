import { resolve } from "node:path";
import { runSandboxedBuild } from "./sandbox.ts";

const projectId = process.argv[2] || "";
if (!/^[a-f0-9-]{20,40}$/i.test(projectId)) {
  process.stderr.write("Usage: npm run build:project -- <project-id>\n");
  process.exitCode = 2;
} else {
  const root = resolve(process.cwd(), "workspace", projectId);
  try {
    const result = await runSandboxedBuild(root);
    process.stdout.write(`BUILD SUCCEEDED\nCommand: ${result.command}\n${result.output}\n`);
  } catch (error) {
    process.stderr.write(`BUILD FAILED\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
