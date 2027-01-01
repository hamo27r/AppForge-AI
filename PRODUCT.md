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


## Advanced capabilities — approved product direction

These capabilities are part of the intended AppForge-AI product. They are not considered implemented until their acceptance checks pass in a real build.

### 1. Persistent project memory
Each project has a versioned, editable memory containing:
- Architecture overview, directory map and important entry points.
- Frameworks, dependencies, scripts and supported target platforms.
- Coding conventions, design tokens and product requirements.
- Decisions, rejected approaches, known issues and unresolved questions.
- Links to the commits, files and build logs that support each fact.

**Acceptance checks:** memory can be inspected and edited; updates are tied to a project revision; the agent can retrieve relevant facts without leaking information between projects; users can delete or rebuild derived memory.

### 2. Autonomous background build teams
A project can run a coordinated workflow with specialist roles:
- Planner breaks a request into bounded tasks and dependencies.
- Implementer edits project files in an isolated workspace.
- Reviewer inspects diffs, architecture and security-sensitive changes.
- Tester runs checks and reports reproducible failures.
- Repair agent proposes targeted fixes and reruns the relevant checks.

**Acceptance checks:** jobs persist across browser closure and worker restart; each role has explicit tool permissions; every file change is recorded; parallel tasks cannot silently overwrite one another; the user can pause, resume, cancel, retry and inspect each job; approval gates are enforced.

### 3. Build checkpoints and replay
Save checkpoints before and after meaningful changes, including source revision, task input, model/provider metadata, tool calls, logs and generated artifacts. Users can replay a task from a checkpoint in a new workspace and compare the resulting diff without overwriting the original project.

### 4. Cross-platform quality and parity
Maintain a platform matrix for Android, iOS, web and desktop. Track which features, tests and build targets are supported. When a shared feature changes, run relevant platform checks and show regressions separately. Do not claim parity when a target has not been built and tested.

### 5. Visual-to-code workflow
For supported web previews, allow selecting a visible component, identifying its source location and requesting a change. Show the proposed code diff and preview before applying it. Preserve responsive behavior and accessibility checks.

### 6. Model evaluation and routing
Maintain a provider-neutral model registry. Route planning, coding, vision, review and debugging tasks based on declared capabilities and user-selected preferences. Offer side-by-side evaluation on the same bounded task with quality rubric, latency, token usage and estimated cost. Never switch to a paid provider without the user's configured permission.

### 7. Reproducible delivery and handoff
Generate a handoff bundle containing source code, dependency lockfiles, setup instructions, environment-variable template without secret values, test/build report, artifact checksums and known limitations. Publishing and store submission remain explicit user-controlled actions.

### 8. Notifications and approvals
Provide in-app notifications and optional external notifications for job completion, failures, requested input and approval gates. Approval requests must identify the exact action, files, permissions, estimated cost and potential impact.

## Delivery acceptance gates

A milestone is complete only when its behavior is implemented, tested and documented:
- **Background jobs:** persistence, restart recovery, cancellation semantics, retry policy, logs and job ownership tests.
- **AI agent:** real provider adapter, streaming output, tool-call audit log, model attribution and secret-safe configuration.
- **Editor:** actual file read/write, syntax-aware editing, diff review, undo/restore and project isolation.
- **Execution:** sandboxed test/build worker with CPU, memory, time and network restrictions.
- **Cross-platform:** at least one reproducible build/test pipeline per supported target before claiming support.
- **Release:** verified artifacts, checksums, version metadata and documented signing handled outside source control.


## Interaction pattern library

AppForge provides a reusable catalog of ten interaction patterns that users can preview and opt into when drafting an application:
1. Toggle squash — tactile toggle feedback.
2. Hold to confirm — deliberate press-and-hold confirmation.
3. Magnetic button — pointer-attracted button motion.
4. Tab pill glide — animated active-tab indicator.
5. Skeleton handoff — skeleton-to-content loading transition.
6. Button to progress — action-to-progress-to-success state transition.
7. Origin-aware menu — menu expansion from its trigger origin.
8. Search expand — compact-to-expanded search interaction.
9. Velocity tilt — pointer-velocity-aware surface tilt.
10. Liquid heart — animated favorite/like feedback.

The library must provide working, accessible demos, opt-in selection, and a clear way to add the chosen patterns to the AI build brief. Implementations must respect reduced-motion preferences, support touch layouts, and avoid using motion as the only way to communicate state. The generated application must implement only the selected patterns and verify them in its own target environment.
