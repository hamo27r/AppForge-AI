import assert from "node:assert/strict";
import test from "node:test";
import { createProjectPlan, generateProjectFiles, getAiProviderMetrics, getAiProviderStatus, type ImplementationPlan } from "./ai-provider.ts";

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

test("Planner can use a role-specific provider while other roles keep shared defaults", withProvider(async () => {
  const keys = ["APPFORGE_AI_PLANNER_BASE_URL", "APPFORGE_AI_PLANNER_API_KEY", "APPFORGE_AI_PLANNER_MODEL"] as const;
  const previous = keys.map(key => process.env[key]);
  let capturedUrl = "";
  let capturedAuthorization = "";
  let capturedModel = "";
  try {
    process.env.APPFORGE_AI_PLANNER_BASE_URL = "https://planner.example/v1/";
    process.env.APPFORGE_AI_PLANNER_API_KEY = "planner-only-secret";
    process.env.APPFORGE_AI_PLANNER_MODEL = "planner-specialized";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedAuthorization = new Headers(init?.headers).get("authorization") || "";
      capturedModel = (JSON.parse(String(init?.body)) as { model: string }).model;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ steps: ["Plan the app"], risks: [] }) } }] }), { status: 200 });
    }) as typeof fetch;
    await createProjectPlan("Create a small web app");
    assert.equal(capturedUrl, "https://planner.example/v1/chat/completions");
    assert.equal(capturedAuthorization, "Bearer planner-only-secret");
    assert.equal(capturedModel, "planner-specialized");
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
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

test("provider metrics record real role, model, duration and outcome without request content", withProvider(async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ steps: ["Measure the request"], risks: [] }) } }]
  }), { status: 200 })) as typeof fetch;
  await createProjectPlan("Create a metrics test project");
  const metrics = await getAiProviderMetrics();
  assert.ok(metrics.sampleSize > 0);
  assert.ok(metrics.recent.some(item => item.role === "Planner" && item.model === "test-model" && item.outcome === "success"));
  assert.ok(metrics.recent.every(item => !("prompt" in item) && !("input" in item)));
}));


test("provider status reports safe configuration source without exposing credentials", () => {
  const keys = ["APPFORGE_AI_API_KEY", "APPFORGE_AI_MODEL", "APPFORGE_AI_PLANNER_API_KEY", "APPFORGE_AI_PLANNER_MODEL"] as const;
  const previous = keys.map(key => process.env[key]);
  try {
    process.env.APPFORGE_AI_API_KEY = "shared-secret-value";
    process.env.APPFORGE_AI_MODEL = "shared-model";
    delete process.env.APPFORGE_AI_PLANNER_API_KEY;
    process.env.APPFORGE_AI_PLANNER_MODEL = "planner-model";
    const status = getAiProviderStatus();
    assert.deepEqual(status.agents.planner, { configured: true, model: "planner-model", configurationSource: "role-specific", profile: null });
    assert.equal(status.agents.implementer.configurationSource, "shared");
    assert.equal(JSON.stringify(status).includes("shared-secret-value"), false);
    assert.equal(JSON.stringify(status).includes("API_KEY"), false);
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});


test("a named provider profile overrides shared credentials for its selected agent", withProvider(async () => {
  const keys = [
    "APPFORGE_AI_PLANNER_PROFILE",
    "APPFORGE_PROVIDER_FAST_PLANNER_BASE_URL",
    "APPFORGE_PROVIDER_FAST_PLANNER_API_KEY",
    "APPFORGE_PROVIDER_FAST_PLANNER_MODEL"
  ] as const;
  const previous = keys.map(key => process.env[key]);
  let capturedUrl = "";
  let capturedAuthorization = "";
  let capturedModel = "";
  try {
    process.env.APPFORGE_AI_PLANNER_PROFILE = "fast_planner";
    process.env.APPFORGE_PROVIDER_FAST_PLANNER_BASE_URL = "https://fast.example/v1/";
    process.env.APPFORGE_PROVIDER_FAST_PLANNER_API_KEY = "profile-secret";
    process.env.APPFORGE_PROVIDER_FAST_PLANNER_MODEL = "fast-planner-v2";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedAuthorization = new Headers(init?.headers).get("authorization") || "";
      capturedModel = (JSON.parse(String(init?.body)) as { model: string }).model;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ steps: ["Use profile"], risks: [] }) } }] }), { status: 200 });
    }) as typeof fetch;
    await createProjectPlan("Create a small web app");
    assert.equal(capturedUrl, "https://fast.example/v1/chat/completions");
    assert.equal(capturedAuthorization, "Bearer profile-secret");
    assert.equal(capturedModel, "fast-planner-v2");
    const status = getAiProviderStatus();
    assert.deepEqual(status.agents.planner, {
      configured: true, model: "fast-planner-v2", configurationSource: "profile", profile: "fast_planner"
    });
    assert.equal(JSON.stringify(status).includes("profile-secret"), false);
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
}));

test("an explicitly selected incomplete profile fails closed instead of falling back to shared credentials", withProvider(async () => {
  const previousProfile = process.env.APPFORGE_AI_PLANNER_PROFILE;
  const previousKey = process.env.APPFORGE_PROVIDER_MISSING_PROFILE_API_KEY;
  const previousModel = process.env.APPFORGE_PROVIDER_MISSING_PROFILE_MODEL;
  try {
    process.env.APPFORGE_AI_PLANNER_PROFILE = "missing_profile";
    delete process.env.APPFORGE_PROVIDER_MISSING_PROFILE_API_KEY;
    delete process.env.APPFORGE_PROVIDER_MISSING_PROFILE_MODEL;
    await assert.rejects(() => createProjectPlan("Create a small web app"), /profile "missing_profile".*incomplete/i);
  } finally {
    if (previousProfile === undefined) delete process.env.APPFORGE_AI_PLANNER_PROFILE;
    else process.env.APPFORGE_AI_PLANNER_PROFILE = previousProfile;
    if (previousKey === undefined) delete process.env.APPFORGE_PROVIDER_MISSING_PROFILE_API_KEY;
    else process.env.APPFORGE_PROVIDER_MISSING_PROFILE_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.APPFORGE_PROVIDER_MISSING_PROFILE_MODEL;
    else process.env.APPFORGE_PROVIDER_MISSING_PROFILE_MODEL = previousModel;
  }
}));
