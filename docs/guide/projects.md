# Projects, Instructions & Context

**Projects** group related sessions, an optional local folder, custom instructions, and a Workspace Trust flag in the sidebar (`projects.*` RPC methods).

## Creating and Managing Projects

- **Folder-bound projects (sidebar UI):** Click the **New Project** button in the sidebar to pick a local folder or git repository. New Cowork and Code sessions created inside the project inherit its working directory, custom instructions (`instructions`), and Workspace Trust setting (`trusted`).
- **Filtering & instructions:** Edit a project's name and custom instructions from the project header, toggle its Workspace Trust status, and filter session history by project (`sessions.list` with `projectId`). (The underlying `projects.create` RPC also accepts a folderless project if called programmatically.)

## Workspace Rules Files

In addition to per-project `instructions` and global `agent.customInstructions` / `agent.modeInstructions`, the vendored core automatically loads repository instruction files when present in the workspace:

- `AGENTS.md`
- `.kilocode/rules`
- `.roo/rules`
- `.clinerules`
- `~/.kilocode/rules`

Remember that repository rule files come from the workspace and are treated as **untrusted input** with respect to security boundaries: instructions inside a repository cannot enable Full Auto, override `permissions.deny`, or bypass protected config paths.

## Context Inspector

Open the **Context Inspector** (`context.inspect`) inside any active session to see exactly what is consuming the context budget (`usedChars` / `maxChars`):

- Every item (`ContextItem`) lists its label, kind, character count, and whether it is removable.
- Toggle **Exclude** (`context.setExcluded`) on removable items to free up space without restarting the session.
- Trigger manual **Compaction** (`sessions.compact`) whenever a long thread approaches the limit, or adjust `agent.autoCompactThreshold` and `agent.autoCompactKeepSteps` in Settings.
