# Code Workspace

The **Code** workspace binds a session to a local git repository and pairs the conversation with a live workbench (file tree, CodeMirror 6 editor, git changes/diff viewer, and command output).

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/code-dark.png" alt="PerplexiCode Desktop Code workspace with inline diff approval and repository file tree in dark mode" />
  <img class="pc-img-light" src="/screenshots/code-light.png" alt="PerplexiCode Desktop Code workspace with inline diff approval and repository file tree in light mode" />
</div>

## Six Agent Modes

| Mode             | Purpose                                             | Allowed Tool Groups                             |
| ---------------- | --------------------------------------------------- | ----------------------------------------------- |
| **Code**         | Write, modify, and refactor code                    | Read, edit, command, MCP, web, mode switch      |
| **Architect**    | Design and plan before implementation               | Read, edit Markdown only, MCP, web, mode switch |
| **Ask**          | Explain code and answer questions                   | Read, MCP, web, mode switch                     |
| **Debug**        | Systematic diagnosis, reproduction, and fixes       | Read, edit, command, MCP, web, mode switch      |
| **Orchestrator** | Decompose large tasks into parallel subtasks        | Mode switch, subtasks                           |
| **Review**       | Inspect local diffs and catch defects before commit | Read, command, MCP, web, mode switch            |

Switch modes at any time from the composer or let the agent request a mode switch (`ask_kind: "mode_switch"`). In core v4.6.0, mode switches send only the delta (new role, tools, and rules) instead of repeating the full system prompt.

## Permission Modes & Approvals

PerplexiCode Desktop supports the four Claude Code-compatible permission modes (`PermissionMode`):

| Mode                             | Behaviour                                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| `default` (**Ask**)              | Prompts before edits and shell commands unless matched by an `allow` rule or `autoApprove` toggle. |
| `acceptEdits` (**Accept edits**) | Automatically approves in-workspace file edits; shell commands and protected paths still ask.      |
| `plan` (**Plan**)                | Read-only planning; prevents modifying files or running mutating commands.                         |
| `bypassPermissions` (**Bypass**) | Skips routine approval prompts, while still enforcing `deny` rules and protected config paths.     |

<div class="pc-diagram">
  <img src="/diagrams/approval-flow.svg" alt="Approval message flow between UI, Tauri shell, and Sidecar" />
</div>

### Inline Diff Review

Proposed edits (`apply_diff`, `write_to_file`, `insert_content`, `search_and_replace`) render as a structured unified diff (`DiffLine[]`, additions/deletions count). When approval is required (that is, when not auto-approved by `acceptEdits`, `bypassPermissions`, an `allow` rule, or `autoApprove`), the card shows **Approve** and **Reject** actions — plus optional feedback text to steer the agent instead of rejecting outright.

## Full Auto and Its Refusals

**Full Auto** (`agent.fullAuto` or per-session toggle) is an opt-in mode for unattended tasks: the agent approves routine steps, answers its own follow-up questions, can install static-scanned `clean` skills (up to 3 per task, pinned in `skills-lock.json`), and extends the request limit up to twice before stopping.

Full Auto is **not** a bypass of safety guardrails. Any action that normally requires human confirmation for security reasons is **refused** rather than silently approved:

- Rules matched by `permissions.ask` or hooks that return `ask`
- Commands matched by `deniedCommands` or `permissions.deny`
- `sudo` (or `runas` / `gsudo` on Windows) without an explicit allow rule
- Commands referencing secret files or tokens
- Edits to protected agent/MCP/hook configuration paths (`.perplexicode/settings*.json`, `.perplexicode/hooks/**`, `.mcp*.json`, `.claude/**`, `~/.claude.json`)
- Edits outside the active workspace or worktree boundary

Every refusal and self-answered question is logged in the conversation and the session journal. For untrusted repositories, combine Full Auto with an **Isolated Git Worktree** or a container/VM.

## Checkpoints & Rewind

The core records an atomic **checkpoint** (`CheckpointSummary`) around file edits performed through the core's file tools (arbitrary changes made by shell commands or external editors are not tracked as checkpoints).

- Click **Rewind** on any checkpoint (`sessions.rewind`) to restore **both** the core-edited files on disk and the conversation history to the exact state before that step.
- Compaction (`sessions.compact`) summarizes long conversations while preserving your original task wording and recent tool steps.

## Isolated Git Worktrees

Enable **Worktree** when creating a Code session in a git repository to run the task inside a dedicated git worktree (`core/upstream/src/core/worktree.ts`):

- Your main working tree stays completely untouched while the agent edits files and runs tests.
- When the task finishes, PerplexiCode Desktop displays a **Worktree Result Card** (`WorktreeResultCard`) with the changed file list, total additions/deletions, unified diff, and verification status (`verified`, `needs_review`, `failed`, `blocked`, `no_changes`).
- Choose **Apply** (`sessions.worktree` with `action: "apply"`) to apply the diff to your main repo, or **Discard** (`action: "discard"`) to remove the worktree cleanly. Nothing is committed or pushed automatically.

## Context Mentions & Repo Map

Type `@` in the composer to attach repository context (`fs.search`):

- `@relative/path` (for example `@src/app.ts`) — attach a specific workspace file or directory
- `@repo` — structural symbol, import, and test map of the repository
