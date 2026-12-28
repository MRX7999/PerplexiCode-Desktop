# Cowork Workspace

The **Cowork** workspace lets you pick any folder on your machine and delegate an outcome-driven task to the agent — preparing reports, organizing files, converting data, drafting specs, or auditing documents.

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/cowork-dark.png" alt="PerplexiCode Desktop Cowork workspace with plan progress and subtasks in dark mode" />
  <img class="pc-img-light" src="/screenshots/cowork-light.png" alt="PerplexiCode Desktop Cowork workspace with plan progress and subtasks in light mode" />
</div>

## How Cowork Works

1. **Pick a folder:** Select any local directory (no git repository required). File reads and writes are scoped to that folder unless you explicitly approve outside-workspace access.
2. **Orchestrator mode by default:** Cowork starts in **Orchestrator** mode so the agent can break a multi-step goal into a structured plan, spawn specialist subtasks, and report back cleanly.
3. **Live Todo & Progress panel:** As the agent calls `update_todo_list`, the Cowork panel shows every step (`pending`, `in_progress`, `completed`) in real time.
4. **Subtasks:** Complex tasks split into tracked subtasks (`subtasks`), each with its own message stream and status indicator.
5. **Produced files as artifacts:** Files created or edited during the task are listed as artifacts so you can inspect diffs or preview rendered output without leaving the app.

## Approvals & Safety

- Every file write and shell command goes through the same policy gate as the Code workspace.
- By default (`permissionMode: "default"`), edits and commands wait for your explicit approval. When the window is unfocused, the Tauri shell raises a native OS notification so you know the agent is waiting.
- You can remember an approval rule for the current **session**, **project**, or **user** scope directly from the approval prompt (`sessions.respond` with `remember`).

## When to Use Cowork vs. Code

- Use **Cowork** for document folders, research bundles, spreadsheets/CSVs, or multi-step operational work where you care about the produced deliverables and todo progress.
- Use **Code** for git repositories where you want inline code diffs, CodeMirror file editing, git status/staging inspection, checkpoints, and isolated git worktrees.
