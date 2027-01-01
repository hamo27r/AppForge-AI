export type GeneratedFile = { path: string; content: string };

export class ProviderConfigurationError extends Error {
  constructor(message: string) { super(message); this.name = "ProviderConfigurationError"; }
}

export async function generateProjectFiles(prompt: string): Promise<GeneratedFile[]> {
  const apiKey = process.env.APPFORGE_AI_API_KEY;
  const model = process.env.APPFORGE_AI_MODEL;
  const baseUrl = (process.env.APPFORGE_AI_BASE_URL || "https://api.openai.com/v1").replace(/\\/+$/, "");
  if (!apiKey || !model) {
    throw new ProviderConfigurationError(
      "AI provider is not configured. Set APPFORGE_AI_API_KEY and APPFORGE_AI_MODEL on the server; never put credentials in the browser or Git repository."
    );
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "authorization": `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: [
            "You are AppForge-AI, a senior software engineer.",
            "Return a JSON object with exactly one property named files.",
            "files must be an array of objects with string properties path and content.",
            "Generate a small, coherent, runnable starter implementation for the user's request.",
            "Include a README.md with setup and run instructions.",
            "Use relative file paths only. Do not use absolute paths, parent traversal, hidden paths, or symlinks.",
            "Do not include secrets, credentials, or claims that tests were run.",
            "Keep the generated project self-contained and explain any dependencies in README.md."
          ].join(" ")
        },
        { role: "user", content: prompt }
      ]
    }),
    signal: AbortSignal.timeout(90_000)
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1200);
    throw new Error(`AI provider returned HTTP ${response.status}: ${detail}`);
  }
  const payload = await response.json() as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = payload.choices?.[0]?.message?.content;
  if (!raw) throw new Error("AI provider returned an empty response.");
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error("AI provider response was not valid JSON."); }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { files?: unknown }).files)) {
    throw new Error("AI provider response must contain a files array.");
  }
  const files = (parsed as { files: unknown[] }).files;
  if (files.length < 1 || files.length > 40) throw new Error("Generated project must contain between 1 and 40 files.");
  return files.map((entry, index) => {
    if (!entry || typeof entry !== "object") throw new Error(`Generated file ${index + 1} is invalid.`);
    const file = entry as Record<string, unknown>;
    if (typeof file.path !== "string" || typeof file.content !== "string") {
      throw new Error(`Generated file ${index + 1} must have string path and content fields.`);
    }
    if (file.path.length > 180 || file.content.length > 500_000) {
      throw new Error(`Generated file ${index + 1} exceeds the allowed size.`);
    }
    return { path: file.path, content: file.content };
  });
}
