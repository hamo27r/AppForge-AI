# AppForge-AI

**AI-Powered Universal App Builder**

AppForge-AI is an extensible development workspace for planning, creating, editing, testing, debugging and packaging software with AI assistance and direct source-code control.

## Product direction

- Android and iOS applications
- Responsive websites and web applications
- Desktop applications
- AI-powered tools and agents
- Three interchangeable workflows: build by conversation, guided build and manual code control
- Multiple model providers with user selection and task-based routing

## Current foundation

- React + TypeScript + Vite workspace shell.
- Workspace navigation for projects, AI builder, code studio and background activity.
- Initial dark workshop visual system documented in [DESIGN.md](./DESIGN.md).
- Persistent server-side job queue stored under `.appforge/jobs.json`.
- OpenAI-compatible model adapter reads credentials only from server environment variables.
- Background jobs can request structured project source files and save them into per-project workspaces.
- Generated code is not executed by the API server; sandboxed builds and platform packaging remain separate milestones.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

In a second terminal, start the background worker API:

```bash
npm run dev:server
```

The Vite workspace runs on its normal development port. The worker API listens on `http://127.0.0.1:4174`. Docker Engine/Desktop is required for isolated project builds.

To run an isolated build for an existing generated Node.js project, use its project ID (shown by the API/UI):

```bash
npm run build:project -- YOUR_PROJECT_ID
```

The build worker currently supports Node.js projects with a `package.json` build script. Dependency installation is offline-only; provide dependencies in the sandbox image/cache or the build will fail safely rather than enabling unrestricted network access. Set `APPFORGE_SANDBOX_IMAGE` to a trusted, prebuilt image if needed.

To enable real source generation, configure these environment variables in the worker process (for example in a local `.env` loaded by your process manager):

```bash
APPFORGE_AI_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_API_KEY=your-secret-key
APPFORGE_AI_MODEL=your-model-name
```

`.env.example` is a template only. Do not commit a real `.env` file or put provider credentials in frontend code.

## Background execution model

The worker is a separate server process, so a queued task can continue after the browser tab is closed as long as the host machine/server and worker process remain online. Jobs are persisted and interrupted running jobs are returned to the queue after a worker restart. The AI adapter can create project source files when configured. Generated code is stored as text and is not executed by this API process. A separate Docker-based build worker is available for Node.js projects; it runs with networking disabled, dropped Linux capabilities, a read-only container root, CPU/memory/process limits and a five-minute timeout. This is not yet a hosted always-on service.

## Product capabilities planned\n\nThe approved product direction, including project memory, coordinated background agents, replayable checkpoints, cross-platform parity, visual-to-code editing, model evaluation, reproducible handoff and approval notifications, is documented in [PRODUCT.md](./PRODUCT.md). These are roadmap commitments, not claims that every capability is already implemented.\n\n## Next milestones

1. Connect the isolated build worker to the background job lifecycle and expose build logs/results in the UI.
2. Add reproducible dependency caching and support for additional platform toolchains.
3. Add reviewable file diffs, checkpoints and project memory.
4. Add authenticated multi-user access, encrypted provider credentials and hosted workers.
5. Add Git integration, artifact exports and platform-specific build pipelines.

## Security

- Never commit API keys, tokens, passwords or signing credentials.
- Do not execute generated project code on the API server.
- Build and test untrusted project code only in isolated, resource-limited workers.
- Require explicit review before applying destructive file changes.
