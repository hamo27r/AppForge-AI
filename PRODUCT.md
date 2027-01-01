# AppForge AI — Product specification

## Vision
A universal software-building workspace that combines an AI engineering agent, a visual project environment and full source-code control. The platform should help users move from an idea to a reviewable, testable and exportable product.

## Supported project types
- Android and iOS apps
- Websites and web applications
- Desktop applications
- AI assistants, agents and automation tools

## Build modes
- **Auto:** the agent plans and implements a task, then reports changed files and verification.
- **Guided:** the agent proposes one step at a time and waits at defined checkpoints.
- **Manual:** the user works directly with files, editor, terminal and version control.
- Switching modes must preserve the same project state and history.

## Background build system
Background execution is a core product capability, not a cosmetic progress indicator.

### Required behavior
- Jobs continue when the browser or desktop UI is closed, provided the worker service remains online.
- Jobs and checkpoints survive worker restarts.
- Users can inspect status, logs, changed files, outputs and failure reasons.
- Support pause, resume, cancel, retry, priority and scheduled execution.
- Notify the user when approval or input is required and when a task finishes.
- Multiple projects may run independent jobs with configurable concurrency and resource quotas.

### Target architecture
1. API receives a validated job request and stores it durably.
2. Queue dispatcher assigns work to a worker.
3. Worker creates an isolated workspace and checks out a project revision.
4. Model router chooses an allowed provider/model for planning, coding, review or debugging.
5. Agent performs a bounded task and saves checkpoints and file diffs.
6. Sandboxed build workers run tests and platform build commands with time, memory and network limits.
7. Artifacts, logs and metadata are stored and surfaced in the workspace.
8. Approval gates protect secrets, destructive changes, publishing and paid resource use.

The first repository worker is deliberately limited to durable project-brief generation. It is not yet the full AI coding worker or an always-on hosted service.

## AI model layer
- Common provider adapter interface.
- User-selectable models and task-based automatic routing.
- Capability registry for coding, reasoning, vision, audio and long-context tasks.
- Fallback handling, timeout/retry policy and transparent model attribution.
- Per-project and per-job token/cost limits.
- API credentials stored encrypted on the server; never in source control or browser-readable project files.

## Project workspace
- Project dashboard and templates.
- File explorer, code editor, search and terminal.
- Visual preview for supported web projects.
- Diff viewer, checkpoints, undo and restore.
- Git branches, commits and pull-request workflows.
- Exportable source and build artifacts.

## Safety and reliability
- Never execute generated or imported code in the API process.
- Use isolated, ephemeral build workers with resource limits.
- Require explicit approval for destructive file operations, publishing, secret access and unexpected paid usage.
- Validate all inputs and enforce per-user authorization server-side.
- Keep audit history for agent actions and user approvals.
- Never report a build as successful without a real build result.

## Suggested differentiators
1. **Project memory map:** a structured, editable map of architecture, dependencies, conventions and decisions.
2. **Build replay:** replay a job from a saved checkpoint and compare the resulting diff.
3. **Cross-platform parity checks:** detect when a change fixes one platform but breaks another.
4. **Visual-to-code loop:** select a component in preview, describe a change and inspect the exact source diff.
5. **Autonomous test repair:** let the agent diagnose failing tests and propose a patch, with approval before applying.
6. **Model bake-off:** compare candidate models on the same bounded task using quality, latency and cost.
7. **One-click handoff:** package a reproducible project with setup notes, environment-variable template and build report.

## Delivery sequence
- Foundation: workspace shell, documented design system, CI and durable job API.
- Core editor: project/file model, editor, diff review and project persistence.
- Agent: provider adapters, streaming, tool permissions and task checkpoints.
- Background engine: durable queue, worker pool, cancellation, retries, logs and notifications.
- Execution: sandboxed builds, tests, artifacts and platform-specific pipelines.
- Productization: auth, encrypted credentials, sync, templates and hosted workers.
