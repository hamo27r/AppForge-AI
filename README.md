# AppForge-AI

**AI-Powered Universal App Builder**

AppForge-AI is an extensible, multi-platform development environment designed to help people create, edit, test, debug, and package software with AI assistance and direct control over the source code.

## Product direction

AppForge-AI aims to support:

- Android and iOS applications
- Responsive websites and web applications
- Desktop applications
- AI-powered tools and agents

Users can switch between three workflows at any time:

1. **Build by conversation** — describe an outcome and let the platform plan and implement it.
2. **Guided build** — work through implementation steps with explanations and checkpoints.
3. **Manual mode** — edit project files and code directly with full control.

## AI model orchestration

The platform is designed for multiple model providers, with:

- User-selectable models
- Task-based automatic model routing
- Extensible provider adapters
- Clear reporting of model capabilities and configuration
- Secure handling of credentials outside source control

Provider integrations will be added behind a common interface. No provider is assumed to be configured until its integration and credentials are supplied.

## Core engineering principles

- Real project files and reproducible builds, not mock previews.
- Explicit visibility into generated changes.
- Safe, reviewable file operations.
- Build, test, and diagnostic feedback as first-class workflows.
- Modular architecture so platforms and model providers can be added independently.
- Secrets must never be committed to the repository.
- No claim of a successful build without an actual build result.

## Initial development milestones

1. Repository foundation, product specification, and architecture.
2. App shell and workspace navigation.
3. Project creation and file explorer.
4. Code editor and change review.
5. AI conversation and guided implementation workflows.
6. Model-provider abstraction and routing.
7. Build, test, and diagnostics pipeline.
8. Platform-specific export and packaging workflows.

## Repository status

This repository is at the foundation stage. Features listed above describe the product direction; they are not claims that those features are already implemented.

## License

A license will be selected before public distribution. Until then, all rights are reserved by the repository owner.
