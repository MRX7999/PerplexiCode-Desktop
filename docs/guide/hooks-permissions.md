# Hooks & Permission Rules

PerplexiCode Desktop uses the layered permission and hook engine from the vendored PerplexiCode Kilo core (`core/upstream/src/core/permissions.ts`, `core/upstream/src/core/hooks.ts`, `core/upstream/src/core/gate.ts`).

## Layered Permission Rules

Open **Settings → Permissions** (`permissions.get`, `permissions.setRules`) to inspect and edit rules across scopes (`PermissionRuleLayer`):

| Scope     | Description                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------ |
| `user`    | Global rules in `~/.perplexicode/settings.json` / `~/.claude/settings.json`.                     |
| `project` | Shared repository rules in `<workspace>/.perplexicode/settings.json` or `.claude/settings.json`. |
| `local`   | Machine-local overrides for a single workspace.                                                  |
| `managed` | Read-only organization/system policy layer when present.                                         |

Each layer defines three lists plus an optional `defaultMode`:

- **`allow`** — tools or commands allowed without prompting (e.g., `Bash(git status:*)`, `mcp__github__list_issues`).
- **`ask`** — tools or commands that always prompt for confirmation (and are **refused** in Full Auto).
- **`deny`** — tools or commands that are always blocked, regardless of permission mode or Full Auto.

### Segment-Level Shell Evaluation

When the agent runs `execute_command`, the core's shell parser (`core/upstream/src/agent/shellParser.ts`) tokenizes the command into individual segments across `;`, `&&`, `||`, `|`, `&`, newlines, wrappers (`env`, `nice`, `timeout`), and nested shells (`bash -c`, `sh -c`, `cmd /c`, `powershell -Command`). Every segment must independently pass `deny` and `allow` checks; a single denied segment denies the entire command, and unparseable syntax, command substitutions (`$(...)`), or non-`/dev/null` redirections force interactive confirmation.

### Protected Configuration Paths

Writes or shell commands targeting agent, MCP, or hook configuration files — `.perplexicode/settings*.json`, `.perplexicode/hooks/**`, `hooks/**`, `.mcp*.json`, `.perplexicode/mcp.json`, `.claude/**`, `~/.claude.json` — **always require explicit human confirmation** (even in `acceptEdits` or `bypassPermissions`) and are refused in Full Auto.

## Hooks

Hooks (`hooks.list`, `HookSummary`) let you run custom shell scripts on lifecycle events such as `PreToolUse` or `Stop`, filtered by a `matcher`.

- **Workspace Trust required:** Project-scoped hooks (`scope: "project"`, `trusted: false`) never execute until you explicitly trust the workspace (`trust.get`, `trust.set`).
- **Safety guarantee:** A hook can tighten policy (return `ask` or `deny`), but cannot override mandatory `ask` protections on protected config paths.
