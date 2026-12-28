# Connectors (MCP)

PerplexiCode Desktop supports the **Model Context Protocol (MCP)** through the vendored core's `McpRegistry` (`core/upstream/src/core/mcp.ts`). Connect **stdio**, **HTTP**, and **SSE** servers to give the agent external tools, resources, and slash prompts.

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/connectors-dark.png" alt="PerplexiCode Desktop Connectors (MCP) view in dark mode" />
  <img class="pc-img-light" src="/screenshots/connectors-light.png" alt="PerplexiCode Desktop Connectors (MCP) view in light mode" />
</div>

## Built-In Catalog & Custom Servers

Open **Connectors** from the sidebar (or **Settings → Connectors**):

- **Catalog install (`mcp.catalog`, `mcp.install`):** Browse general and security MCP templates (`McpCatalogTemplate`), fill in required fields (secret fields are never written in plaintext by catalog installers), choose a scope (`user`, `project`, or `local`), and install in one click.
- **Custom servers (`mcp.add`):** Add any MCP server manually by specifying its name, transport (`stdio`, `http`, or `sse`), command/args or URL, environment variables, or HTTP headers.
- **Test & inspect (`mcp.connect`, `mcp.list`):** Click **Test / Connect** to connect on demand and inspect discovered tools (`McpToolSummary[]`), resource count, and prompt names.
- **Enable / disable & remove (`mcp.setEnabled`, `mcp.remove`):** Toggle individual servers without deleting their configuration.

## Configuration Sources & Scopes

PerplexiCode Desktop reads and writes Claude Code-compatible MCP configurations across three scopes (`McpScope`):

| Scope     | Typical Source                        | Notes                                                                     |
| --------- | ------------------------------------- | ------------------------------------------------------------------------- |
| `user`    | `~/.claude.json` / `~/.perplexicode/` | Available across all workspaces.                                          |
| `project` | `<workspace>/.mcp.json`               | Shared with teammates via git; stdio servers require **Workspace Trust**. |
| `local`   | Local per-workspace overrides         | Machine-local overrides for a workspace.                                  |

## OAuth 2.0 + PKCE for Remote Servers

Remote HTTP / SSE MCP servers that advertise OAuth support show **Sign in** / **Sign out** actions (`mcp.oauthLogin`, `mcp.oauthLogout`):

- Authenticates using OAuth 2.0 + PKCE (`core/upstream/src/core/mcpOAuth.ts`).
- Tokens are stored securely bound to the server configuration and never exposed to the UI WebView (`McpServerSummary.oauth` only exposes `{ supported, loggedIn }`).

## Workspace Trust & Tool Permissions

- **Workspace Trust:** Project-scoped **stdio** MCP servers (`status: "untrusted"`) will **not** spawn until you explicitly mark the folder as trusted (`trust.set`).
- **Permission rules:** Control MCP tools with `mcp__<server>__<tool>` rules in **Settings → Permissions** (see [Hooks & Permission Rules](/guide/hooks-permissions)).
- **Protected configs:** The agent can never silently edit `.mcp*.json`, `.perplexicode/mcp.json`, or `~/.claude.json` — those paths always require explicit human approval, even in `bypassPermissions`, and are refused in Full Auto.
