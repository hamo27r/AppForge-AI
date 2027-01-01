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
- Background worker currently processes requests into durable project-brief artifacts under `generated/`.
- The worker is a foundation only: AI code generation, isolated build sandboxes and real platform packaging are not yet connected.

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

The Vite workspace runs on its normal development port. The worker API listens on `http://127.0.0.1:4174`.

## Background execution model

The worker is a separate server process, so a queued task can continue after the browser tab is closed as long as the host machine/server and worker process remain online. Jobs are persisted and interrupted running jobs are returned to the queue after a worker restart. This is not yet a hosted always-on service.

## Product capabilities planned\n\nThe approved product direction, including project memory, coordinated background agents, replayable checkpoints, cross-platform parity, visual-to-code editing, model evaluation, reproducible handoff and approval notifications, is documented in [PRODUCT.md](./PRODUCT.md). These are roadmap commitments, not claims that every capability is already implemented.\n\n## Next milestones

1. Connect the UI to the persistent job API and expose job history and results.
2. Add secure model-provider adapters and streaming generation.
3. Create isolated project workspaces and reviewable file diffs.
4. Add sandboxed build/test workers, logs, retries, cancellation and resource limits.
5. Add Git integration, artifact exports and platform-specific build pipelines.
6. Add authentication, encrypted provider credentials, project sync and hosted workers.

## Security

- Never commit API keys, tokens, passwords or signing credentials.
- Do not execute generated project code on the API server.
- Build and test untrusted project code only in isolated, resource-limited workers.
- Require explicit review before applying destructive file changes.
