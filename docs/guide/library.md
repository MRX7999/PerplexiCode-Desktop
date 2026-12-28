# Skills, Subagents & Presets

The **Library** (`library.*` and `skills.*` RPC methods) manages three reusable building blocks shared across `~/.perplexicode` and your project folders: **Subagents**, **Skills**, and **Task Presets**.

<div class="pc-shot-frame">
  <img class="pc-img-dark" src="/screenshots/library-dark.png" alt="PerplexiCode Desktop Library view showing subagents in dark mode" />
  <img class="pc-img-light" src="/screenshots/library-light.png" alt="PerplexiCode Desktop Library view showing subagents in light mode" />
</div>

## Built-In vs. User vs. Project Scopes

Every item in the Library (`LibraryItem`) belongs to one of three scopes (`LibraryScope`):

- **`builtin`** — bundled catalog items shipped with the PerplexiCode Kilo core; install them into `user` or `project` scope with one click (`library.install`).
- **`user`** — installed globally in `~/.perplexicode/` and available in every workspace.
- **`project`** — installed inside the active repository so your team can version-control them.

You can also author your own subagent, skill, or preset directly from the Library UI (`library.create`), inspect its Markdown definition (`library.read`), or remove it (`library.remove`).

## Subagents

Specialist agent definitions with tailored system prompts and restricted tool lists. Start a session as a specific subagent (`CreateSessionParams.agent`) or let **Orchestrator** mode delegate subtasks to them automatically.

## Task Presets

One-click combinations of mode, subagent, and starting prompt for recurring workflows (code review, test writing, debugging, documentation).

## Skills, Registries & Static Safety Scan

Skills extend the agent with domain-specific playbooks and instructions.

- **Search registries (`skills.search`):** Search configured skill registries (`agent.skillRegistries`: `clawhub` and/or `skills-sh`) directly from the Library view.
- **Static safety scan (`skills.install`):** Before installing a third-party skill, the core runs a static text scan (`SkillScanReport`) that returns a verdict:
  - `clean` — no suspicious patterns found; installs normally.
  - `review` — flagged findings are shown for your review; requires explicit confirmation (`allowRisky: true`).
  - `blocked` — high-risk patterns detected and blocked.
- **Auto Skill (`agent.autoSkills`):** When enabled, the agent can discover and request relevant skills during a task. In **Full Auto**, only skills found via `find_skill` in the same task with a `clean` scan verdict can install automatically (up to 3 per task, pinned in `skills-lock.json`). Note that static text scanning is a guardrail, not a formal proof that instructions are benign.
