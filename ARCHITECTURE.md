# AppForge AI — Runtime architecture

## Runtime boundaries

The browser UI is an authenticated client, not the execution environment. It submits jobs and displays durable server state. Closing the UI must not terminate a server-side job.

### Control plane
- Authenticates the user and verifies project/job ownership.
- Validates requests and policy constraints.
- Stores job state, approvals, audit events and project metadata.
- Exposes job status, logs, diffs and artifact metadata through an API.

### Queue and scheduler
- Persists queued jobs before acknowledging submission.
- Schedules by priority, project limits and worker capacity.
- Supports deduplication keys to avoid accidental duplicate submissions.
- Uses leases/heartbeats so abandoned work can be recovered after worker loss.
- Applies bounded retries with backoff; never retries destructive or publish actions automatically.

### Worker plane
- Runs each task in an isolated workspace at a pinned project revision.
- Receives narrowly scoped permissions and short-lived credentials.
- Saves checkpoints and structured logs as work progresses.
- Uses a separate sandbox for untrusted build/test commands.
- Publishes results only after validating workspace and job ownership.

## Job lifecycle

`queued → running → completed | failed | cancelled`

A job may enter `paused` at a safe checkpoint. Pause is cooperative: a running command must reach a supported checkpoint before it is considered paused. Cancellation requests stop work at the next safe boundary and terminate the sandbox when supported. A retry creates a new attempt linked to the original job; it does not erase prior logs.

Every state transition records:
- Job and project identifiers.
- Actor or worker identity.
- Previous and next state.
- Timestamp and reason.
- Attempt/checkpoint identifiers.

## Data model (initial proposal)

- `projects`: owner, name, platform targets, repository binding, settings.
- `project_memory`: project, revision, structured facts, source references, updated time.
- `jobs`: project, owner, prompt, mode, priority, state, attempt count, timestamps.
- `job_events`: append-only state transitions and audit records.
- `job_checkpoints`: job, attempt, source revision, workspace snapshot reference.
- `job_artifacts`: job, artifact type, storage key, checksum, size.
- `model_runs`: provider/model, task role, usage, latency, outcome.
- `approvals`: requested action, exact diff/scope, decision, actor and timestamp.

## Security requirements
- Never run generated source code inside the API process.
- Use isolated ephemeral workers, least-privilege permissions and resource quotas.
- Deny network access in build sandboxes by default; allow explicit per-task exceptions.
- Keep model API keys server-side and encrypt credentials at rest.
- Redact secrets from logs and artifacts.
- Enforce project ownership on every API operation.
- Require approval for destructive changes, secret access, publishing and paid usage beyond configured limits.

## Current implementation boundary

The repository currently has a small Node HTTP worker that persists a simple job list and writes project-brief Markdown files. It is a development foundation only. It does not yet provide hosted always-on workers, authenticated multi-user access, sandboxed code execution, AI model calls, robust distributed queue semantics or production security. The architecture above is the target design, not a claim of completed implementation.
