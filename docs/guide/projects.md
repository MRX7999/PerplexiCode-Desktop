# Projects, Instructions & Context

**Projects** group related sessions, an optional local folder, custom instructions, and a Workspace Trust flag in the sidebar (`projects.*` RPC methods).

## Creating and Managing Projects

- **Chat-only projects:** Omit `path` to group research or writing Chat sessions under shared custom instructions (`instructions`).
- **Folder-bound projects:** Set `path` to a local folder or git repository. New Cowork and Code sessions created inside the project inherit its working directory, instructions, and trust setting (`trusted`).
- **Pinning & organization:** Pin active projects to the top of the sidebar, assign an icon or color, and filter session history by project (`sessions.list` with `projectId`).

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
