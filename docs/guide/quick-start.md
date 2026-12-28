# Quick Start

Get from a fresh install to your first Chat, Cowork task, and Code session in a few minutes.

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/onboarding-dark.png" alt="PerplexiCode Desktop first-run onboarding wizard in dark mode" />
  <img class="pc-img-light" src="/screenshots/onboarding-light.png" alt="PerplexiCode Desktop first-run onboarding wizard in light mode" />
</div>

## 1. Connect an Account (or Local Model)

When you launch PerplexiCode Desktop for the first time, the onboarding dialog lets you choose how to power the agent:

- **Sign in with Perplexity (recommended):** Opens an isolated sign-in window controlled by the Rust shell. Once you log in to `perplexity.ai`, the shell captures the session cookie, passes it directly to the sidecar (`shell.loginCookies`), and stores it in your OS keychain. The main UI WebView never sees your cookie.
- **Import from `pcode` CLI / VS Code extension:** If you already use PerplexiCode Kilo or `pcode`, click **Import from CLI** (`accounts.importCli`) to reuse your existing accounts.
- **Paste a Cookie:** Manually paste a `Cookie` header from DevTools if you prefer not to use the sign-in window (`accounts.addCookie`).
- **Use an OpenAI-Compatible / Local Endpoint:** Switch the provider to **OpenAI-compatible** in onboarding or **Settings → Accounts & Providers** and point it at Ollama (`http://localhost:11434/v1`), LM Studio, or any OpenAI API-compatible server.

## 2. Your First Chat

1. Select the **Chat** tab in the top bar (or click **New session** in the sidebar).
2. Pick a model and optionally toggle **Thinking** or a **Compute Mode** (for example, Search or Deep Research).
3. Ask a question or attach files (attached images are previewed locally in the composer, though the current vendored core does not yet forward image payloads to the model). Web search is enabled by default in Chat sessions, and citations appear inline with the answer.
4. When the model produces structured HTML, SVG, Mermaid diagrams, or standalone code, open it in the **Artifacts** panel to preview it inside a sandboxed iframe.

## 3. Your First Cowork Task

1. Switch to the **Cowork** tab and pick a working folder on your machine.
2. Describe the outcome you want — for example, summarizing a folder of Markdown notes into a structured report or cleaning up CSV files.
3. Cowork starts in **Orchestrator** mode: the agent breaks the job into steps, tracks progress in the live **Todo** panel, and delegates subtasks when needed.
4. Review and approve any file writes or commands as they appear. Files produced by the task are surfaced in the **Artifacts** list for quick inspection.

## 4. Your First Code Session

1. Switch to the **Code** tab and select a local git repository.
2. Choose a mode (**Code**, **Architect**, **Ask**, **Debug**, **Orchestrator**, or **Review**) and a permission mode (**Ask** is the safe default).
3. Optionally enable **Isolated Git Worktree** so the agent works on a separate branch/checkout without touching your main working tree until you click **Apply**.
4. Describe your change — use `@` mentions to reference files or `@repo` for the structural repository map.
5. Inspect every proposed edit in the inline diff card, approve or reject commands, and use **Checkpoints** to rewind both files and conversation if you want to try a different direction.
