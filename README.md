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

For Android projects, configure `APPFORGE_ANDROID_SANDBOX_IMAGE` to a trusted image containing a compatible JDK, Android SDK, shell utilities, and the Gradle wrapper distribution/dependencies already cached for offline use. The worker runs `./gradlew --offline --no-daemon assembleDebug` with networking disabled. The Gradle cache is persisted separately per project under `.appforge/gradle-cache`; populate it through a trusted preparation process before an offline build. For non-Android JVM projects, configure `APPFORGE_GRADLE_SANDBOX_IMAGE`; the worker runs the Gradle `build` task offline.

## Configure an AI provider

Set these variables in the worker process:

```bash
APPFORGE_AI_BASE_URL=https://api.openai.com/v1
APPFORGE_AI_API_KEY=your-secret-key
APPFORGE_AI_MODEL=your-model-name
```

Never commit a real `.env` file or put provider credentials in frontend code or GitHub source.

## Background execution and recovery

The worker is a separate server process. Queued tasks continue after the browser tab is closed as long as the host machine and worker process remain online. Jobs are persisted, and interrupted running jobs are returned to the queue after a worker restart.

Pausing an active AI request aborts that request; resuming queues the task again from the beginning. Cancelling an active Docker build asks Docker to stop its container and terminates the build process. A pre-change checkpoint is stored before generated files are applied and can be restored from the job row. Checkpoints are stored on the worker host under `.appforge/checkpoints`.

Generated code is stored as text and is never executed by the API process. Android and JVM Gradle target detection is implemented, but a real Android APK build still depends on a correctly prepared Android build image and offline Gradle/SDK caches. iOS and desktop packaging pipelines are not implemented yet.

## Important limitations

- Static checks and AI review are not substitutes for real project tests.
- The AI workflow currently uses the configured model for each agent role; independent model routing and provider comparison are not yet implemented.
- This is a locally hosted foundation, not yet a managed always-on cloud service.
- Android, iOS and desktop packaging pipelines still need their platform-specific toolchains.

## Security

- Never commit API keys, tokens, passwords or signing credentials.
- Do not execute generated project code on the API server.
- Build untrusted project code only in isolated, resource-limited workers.
- Review generated changes and restore checkpoints when needed.
- Require explicit approval before destructive changes, publishing or paid resource usage.
