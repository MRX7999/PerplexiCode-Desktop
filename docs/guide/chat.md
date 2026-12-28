# Chat Workspace

The **Chat** workspace is designed for everyday conversations, research, writing, and brainstorming without binding the session to a local project directory.

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/chat-dark.png" alt="PerplexiCode Desktop Chat workspace in dark mode" />
  <img class="pc-img-light" src="/screenshots/chat-light.png" alt="PerplexiCode Desktop Chat workspace in light mode" />
</div>

## How Chat Sessions Work

- **Scratch directory:** Each Chat session receives an isolated private scratch directory managed by the sidecar so the agent never touches your repositories unless you explicitly open Cowork or Code.
- **Default mode:** Starts in **Ask** mode with **Web Search** enabled so answers draw on live Perplexity citations.
- **Model & compute controls:** Switch models, toggle **Thinking** (reasoning blocks), toggle web search (`auto`, `always`, `never`), or pick a Perplexity **Compute Mode** directly from the composer.

## Attachments, Citations & Follow-Ups

- **Attachments:** Attach files, images (previewed locally in the composer; the current vendored core does not yet forward image payloads to the model), or pasted text snippets (`Attachment` wire type).
- **Citations:** When Perplexity returns web sources, they are rendered alongside the response (`meta.citations`) with clickable links opened safely via the OS browser.
- **Follow-up chips:** When the model suggests next steps (`suggestions`), click a chip to send it immediately or switch modes.
- **Prompt enhancer:** Click the enhance action (`sessions.enhancePrompt`) to rewrite a rough draft into a clearer prompt using your active model.

## Artifacts Panel

When a response contains a self-contained HTML page, SVG graphic, Mermaid diagram, Markdown document, or code block, PerplexiCode Desktop surfaces it in the **Artifacts** panel:

- **Sandboxed preview:** HTML/SVG artifacts render inside an isolated iframe with restricted sandbox permissions so untrusted generated scripts cannot access the Tauri IPC bridge or your local files.
- **Source & copy:** Switch between rendered preview and syntax-highlighted source, or copy/export the artifact.

## History, Pinning & Export

- All Chat sessions are saved locally and grouped by date in the sidebar.
- Pin frequently referenced threads, archive old ones, search across titles and previews, or export any conversation as **Markdown** or **JSON** (`sessions.export`).
