import assert from "node:assert/strict";
import test from "node:test";
import { createProjectPlan, generateProjectFiles, type ImplementationPlan } from "./ai-provider.ts";

function withProvider(run: () => Promise<void>) {
  return async () => {
    const oldKey = process.env.APPFORGE_AI_API_KEY;
    const oldModel = process.env.APPFORGE_AI_MODEL;
    const oldBase = process.env.APPFORGE_AI_BASE_URL;
    const oldFetch = globalThis.fetch;
    process.env.APPFORGE_AI_API_KEY = "test-key";
    process.env.APPFORGE_AI_MODEL = "test-model";
    process.env.APPFORGE_AI_BASE_URL = "https://provider.example/v1";
    try { await run(); }
    finally {
      if (oldKey === undefined) delete process.env.APPFORGE_AI_API_KEY; else process.env.APPFORGE_AI_API_KEY = oldKey;
      if (oldModel === undefined) delete process.env.APPFORGE_AI_MODEL; else process.env.APPFORGE_AI_MODEL = oldModel;
      if (oldBase === undefined) delete process.env.APPFORGE_AI_BASE_URL; else process.env.APPFORGE_AI_BASE_URL = oldBase;
      globalThis.fetch = oldFetch;
    }
  };
}

test("createProjectPlan returns a validated plan without generating source files", withProvider(async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ steps: ["Create the app shell", "Add the requested screen"], risks: ["External service credentials may be required"] }) } }] }), { status: 200 });
  }) as typeof fetch;
  const plan = await createProjectPlan("Create an Android notes app");
  assert.deepEqual(plan.steps, ["Create the app shell", "Add the requested screen"]);
  assert.equal(plan.risks?.length, 1);
  assert.equal(calls, 1);
}));

test("createProjectPlan rejects malformed or empty plans", withProvider(async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ steps: [], risks: "not-an-array" }) } }]
  }), { status: 200 })) as typeof fetch;
  await assert.rejects(() => createProjectPlan("Build a small app"), /invalid implementation plan/i);
}));

test("generateProjectFiles uses the exact approved plan and skips a second planning call", withProvider(async () => {
  const approvedPlan: ImplementationPlan = { steps: ["Create README and app entry point"], risks: [] };
  const roles: string[] = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
    const system = body.messages[0]?.content || "";
    const role = system.match(/You are the (\w+) agent/)?.[1] || "unknown";
    roles.push(role);
    const result = role === "Implementer"
      ? { files: [{ path: "README.md", content: "# AppForge test project" }] }
      : { approved: true, issues: [] };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(result) } }] }), { status: 200 });
  }) as typeof fetch;

  const files = await generateProjectFiles("Create a simple project", undefined, undefined, approvedPlan);
  assert.deepEqual(files, [{ path: "README.md", content: "# AppForge test project" }]);
  assert.deepEqual(roles, ["Implementer", "Reviewer"]);
}));
