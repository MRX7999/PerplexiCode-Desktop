# OpenAI-Compatible & Local Models

In addition to Perplexity subscriptions, PerplexiCode Desktop includes the core's `OpenAICompatibleProvider` (`core/upstream/src/core/openaiProvider.ts`). You can run the full agent loop (Chat, Cowork, Code, MCP tools, diffs, checkpoints, worktrees) against **Ollama**, **LM Studio**, **vLLM**, **OpenAI**, or any server implementing the `/v1/chat/completions` API.

## Configuring an Endpoint

Open **Settings → Accounts & Providers** (or switch provider during onboarding):

1. Set **Provider** (`settings.provider`) to **`openai`**.
2. Set **Base URL** (`settings.openai.baseUrl`), for example:
   - **Ollama (local):** `http://127.0.0.1:11434/v1`
   - **LM Studio (local):** `http://127.0.0.1:1234/v1`
   - **vLLM (local):** `http://127.0.0.1:8000/v1`
   - **OpenAI:** `https://api.openai.com/v1`
3. Set **Model** (`settings.openai.model`), for example `qwen2.5-coder:32b`, `deepseek-r1:14b`, or `gpt-4.1`.
4. Optionally set an **API Key** via the password field (`settings.setOpenAIKey`). For local servers like Ollama that do not require authentication, you can leave the key empty (pass `""` to clear an existing key).

## Secret Storage

Your OpenAI-compatible API key is stored in the OS keychain via the Rust shell's `secrets.set` host request. The UI only ever receives `hasApiKey: boolean` in `OpenAIProviderConfig`.

## Behaviour Differences vs. Perplexity

- **No Perplexity web search / compute modes:** Perplexity-specific compute modes (`research`, `labs`, `computer`) and Perplexity thread setup layers (`contextLayers`) apply only when `provider` is `"perplexity"`.
- **Local inference (not guaranteed zero egress):** Pointing at `127.0.0.1` keeps LLM prompts and completions on your machine, though remote MCP servers, web tools (`web_fetch`), Project (Space) sync, or periodic update checks on signed builds can still make outbound requests if enabled.
- **Automated testing:** This same provider powers offline integration and end-to-end tests against a local mock OpenAI server (`tests/support/mock-openai.mjs`).
