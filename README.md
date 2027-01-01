# AppForge-AI

**AI-powered software building workspace**

AppForge-AI is an extensible workspace for planning, generating, editing and building software with AI assistance and direct source-code control.

## Product direction

- Android and iOS applications
- Responsive websites and web applications
- Desktop applications
- AI-powered tools and agents
- Auto, Guided and Manual workflows
- Multiple model providers and task-based model routing (provider selection is an upcoming milestone)

## Implemented foundation

- React + TypeScript + Vite workspace.
- Project list, AI builder, code studio and background activity views.
- Persistent project workspaces and project-specific memory.
- OpenAI-compatible server-side model adapter; credentials are read only from worker environment variables.
- Multi-stage AI workflow: Planner, Implementer, deterministic static checks, Reviewer and bounded Repair.
- AI generation can target an existing project and receives its saved project memory.
- Pre-change file checkpoints and a restore action in the background jobs view.
- Persistent background job queue with pause, resume, retry and cancellation. Active AI requests are aborted; active Docker builds are stopped through their recorded container ID.
- Docker-based isolated build worker with target detection for Node.js, Android Gradle, and JVM Gradle projects.
- Android builds use a separately configured Android SDK image and a persistent, per-project Gradle cache; Gradle runs offline inside the isolated container.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

In a second terminal, start the worker API:

```bash
npm run dev:server
```

The Vite workspace runs on its normal development port. The worker API listens on `http://127.0.0.1:4174`. Docker Engine/Desktop is required for isolated project builds. Android and JVM Gradle builds additionally require trusted prebuilt images and offline dependency caches.

To run an isolated build for an existing project, use its project ID:

```bash
npm run build:project -- YOUR_PROJECT_ID
```

Node.js dependency installation is offline-only. Provide dependencies in the sandbox image/cache or the build will fail safely rather than enabling unrestricted network access. Set `APPFORGE_SANDBOX_IMAGE` to a trusted, prebuilt image if needed.

For Android projects, build the bundled pinned toolchain image once on the worker host:

```bash
docker build -f docker/android/Dockerfile -t appforge-android:gradle-8.7-agp-8.6.1 docker/android
```

The image contains JDK 17, Android SDK 35, Android build tools 34/35, Gradle Wrapper 8.7, and a prewarmed Android Gradle Plugin 8.6.1 smoke-build cache. `APPFORGE_ANDROID_SANDBOX_IMAGE` can override the default image tag. The worker supports projects with Gradle Wrapper 8.7 when the wrapper JAR is present. If no wrapper JAR is supplied (common for AI-generated source-only projects), it uses the image’s pinned system Gradle 8.7. The worker runs `assembleDebug` offline with networking disabled. The per-project Gradle cache is stored under `.appforge/gradle-cache` and seeded from the trusted image. Additional libraries or plugin versions unique to a project must already be present in that project cache; the worker deliberately does not fetch arbitrary project dependencies over the network. A real Android toolchain smoke APK is built in CI. For non-Android JVM projects, configure `APPFORGE_GRADLE_SANDBOX_IMAGE`; the worker runs the Gradle `build` task offline.

## Configure an AI provider

Set these variables in the worker process:

```bash
APPFORGE_AI_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_API_KEY=your-secret-key
APPFORGE_AI_MODEL=your-model-name
```

Never commit a real `.env` file or put provider credentials in frontend code or GitHub source.

Each agent can use a different OpenAI-compatible provider/model. Role-specific settings override the shared defaults above:

```bash
APPFORGE_AI_PLANNER_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_PLANNER_API_KEY=planner-secret
APPFORGE_AI_PLANNER_MODEL=planner-model

APPFORGE_AI_IMPLEMENTER_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_IMPLEMENTER_API_KEY=builder-secret
APPFORGE_AI_IMPLEMENTER_MODEL=builder-model

APPFORGE_AI_REVIEWER_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_REVIEWER_API_KEY=reviewer-secret
APPFORGE_AI_REVIEWER_MODEL=reviewer-model

APPFORGE_AI_REPAIR_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_REPAIR_API_KEY=repair-secret
APPFORGE_AI_REPAIR_MODEL=repair-model
```

### Named provider profiles

You can define reusable provider profiles once and assign each agent to one. Profile credentials remain exclusively in the worker environment:

```bash
APPFORGE_PROVIDER_FAST_BASE_URL=https://api.openai.com/v1
APPFORGE_PROVIDER_FAST_API_KEY=profile-secret
APPFORGE_PROVIDER_FAST_MODEL=fast-model

APPFORGE_PROVIDER_REASONING_BASE_URL=https://api.openai.com/v1
APPFORGE_PROVIDER_REASONING_API_KEY=another-secret
APPFORGE_PROVIDER_REASONING_MODEL=reasoning-model

APPFORGE_AI_PLANNER_PROFILE=reasoning
APPFORGE_AI_IMPLEMENTER_PROFILE=fast
APPFORGE_AI_REVIEWER_PROFILE=reasoning
APPFORGE_AI_REPAIR_PROFILE=fast
```

Profile names use letters, numbers and underscores. When an agent selects a named profile, that profile takes precedence over the agent's direct settings and shared defaults. A selected but incomplete profile fails closed instead of silently using another credential. Omit the agent's `_PROFILE` variable to use the existing role-specific/shared fallback behavior. The Settings panel reports the selected profile name and readiness, never its secret.

For any role, an omitted role-specific value falls back to the shared `APPFORGE_AI_BASE_URL`, `APPFORGE_AI_API_KEY` and `APPFORGE_AI_MODEL`. The health endpoint reports each role's configured model name and readiness, but never returns API keys.

## Background execution and recovery

The worker is a separate server process. Queued tasks continue after the browser tab is closed as long as the host machine and worker process remain online. Jobs are persisted, and interrupted running jobs are returned to the queue after a worker restart.

Pausing an active AI request aborts that request; resuming queues the task again from the beginning. Cancelling an active Docker build asks Docker to stop its container and terminates the build process. A pre-change checkpoint is stored before generated files are applied and can be restored from the job row. Checkpoints are stored on the worker host under `.appforge/checkpoints`.

Generated code is stored as text and is never executed by the API process. Android Gradle builds use the pinned Android SDK image described above and capture generated APKs as downloadable links in the Background activity panel. The bundled image is verified by a real smoke APK build in CI. Projects that need uncached third-party dependencies fail safely in offline mode until their dependencies are prepared through a trusted process. iOS and desktop packaging pipelines are not implemented yet.

## Important limitations

- Static checks and AI review are not substitutes for real project tests.
- Agent roles can now be routed to separate OpenAI-compatible providers/models through server-only environment variables. Automatic live benchmarking and cost/quality comparison are not implemented yet.
- This is a locally hosted foundation, not yet a managed always-on cloud service.
- Android support currently targets Gradle Wrapper 8.7, Android Gradle Plugin 8.6.1-compatible projects and debug APKs; project-specific dependencies must be cached in advance.
- iOS and desktop packaging pipelines still need their platform-specific toolchains.

## Security

- Never commit API keys, tokens, passwords or signing credentials.
- Do not execute generated project code on the API server.
- Build untrusted project code only in isolated, resource-limited workers.
- Review generated changes and restore checkpoints when needed.
- Require explicit approval before destructive changes, publishing or paid resource usage.


## Interaction pattern library

The workspace includes an interactive library of ten reusable UI motion patterns:
- Toggle squash
- Hold to confirm
- Magnetic button
- Tab pill glide
- Skeleton handoff
- Button to progress
- Origin-aware menu
- Search expand
- Velocity tilt
- Liquid heart

Open **Interaction library** in the workspace to try each demo and select the patterns to include in a build brief. The selection is opt-in: AppForge adds a clear implementation instruction to the AI builder prompt, and the user reviews it before submitting. Demos are responsive and disable motion when the operating system requests reduced motion. These patterns are demonstrated in the AppForge workspace; the generated project still needs to implement the requested patterns and pass its own platform-specific tests.
