# Models, Compute Modes & Routing Presets

PerplexiCode Desktop gives you full control over which model handles each step of your task, whether Thinking is enabled, and which Perplexity compute mode runs the request.

## Model Selection & Thinking

Every session carries a `ModelSelection` (`baseModelId`, `thinking`, `webSearch`, `computeMode`):

- **Model catalog:** Loaded from the vendored SHA-256-verified snapshot (`core/upstream/src/api/bundledModelsConfig.json`) and refreshed from your Perplexity account capabilities (`models.list` with `refresh: true`). Models your active accounts cannot access are clearly marked (`available: false`).
- **Thinking:** When a model supports extended reasoning (`supportsThinking: true`), toggle **Thinking** in the composer. Reasoning blocks stream separately and can be shown or collapsed via `ui.showReasoning`.
- **Route transparency:** Every request records its actual route (`routeLine`: `<requested> → <actual>, <reason>`). Enable `agent.stopOnFallback` in settings if you want the agent to halt rather than silently fall back to another model.

## Perplexity Compute Modes

Choose how Perplexity executes a request (`ComputeMode` in `packages/protocol/src/wire.ts`):

| Compute Mode       | Description                                                 |
| ------------------ | ----------------------------------------------------------- |
| `search`           | Standard Perplexity model request with optional web search. |
| `computer`         | Perplexity Computer harness (default tier).                 |
| `light`            | Computer harness — light compute budget.                    |
| `standard`         | Computer harness — standard compute budget.                 |
| `high`             | Computer harness — high compute budget.                     |
| `ultra`            | Computer harness — maximum compute budget (plan-dependent). |
| `research`         | Deep Research mode for multi-source synthesis.              |
| `agentic_research` | Agentic Research mode.                                      |
| `labs`             | Perplexity Labs mode.                                       |

If your active account's plan does not include a chosen compute mode, the core falls back cleanly and reports the reason in the request's `routeLine`.

## Multi-Model Routing & Presets

**Multi-Model Routing** (`agent.modelRouting`, RPC methods `routing.get`, `routing.set`, `routing.applyPreset`, `routing.reset`) lets you assign different models, Thinking settings, and compute modes to specific agent roles (for example, planning vs. coding vs. review vs. compaction).

- **Presets:** Apply a built-in routing preset in **Settings → Models & Routing** (`routing.applyPreset`) to configure all roles in one click, or customize individual roles.
- **Cross-Model Review:** Enable `agent.crossModelReview` (and optionally set `agent.crossModelReviewModel`) so a second model family reviews the agent's changes before `attempt_completion`.

## Context Layers (Core v4.6.0)

Perplexity threads accept roughly 40,000 characters per message. With `agent.contextLayers: "auto"` (default), large workspaces automatically split into:

1. **Setup message(s):** Agent instructions, full `AGENTS.md` / workspace rules, and `@repo` map (sent once per thread).
2. **Task message:** Your task and `@` mentions with maximum room for code.
3. **Follow-ups:** Only the latest tool result or reply (up to `agent.threadToolResultMaxChars`, default 16,000 chars).

Set `agent.contextLayers` to `"always"` to always use a setup message, or `"off"` to send self-contained single messages.
