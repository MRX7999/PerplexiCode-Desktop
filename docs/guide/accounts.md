# Accounts & Multi-Account Rotation

PerplexiCode Desktop connects to your Perplexity Pro / Max subscription without API keys and supports multiple accounts with automatic quota tracking and failover.

## Adding an Account

Open **Settings → Accounts** (or the onboarding dialog):

| Method                                  | How It Works                                                                                                                                                                                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Isolated Sign-In Window**             | Opens a dedicated Tauri WebView for `perplexity.ai`. Once you log in, the Rust shell captures the session cookie, passes it directly to the sidecar via `shell.loginCookies`, and stores it in your OS keychain. The main UI WebView never touches the cookie. |
| **Import from `pcode` CLI / Extension** | Calls `accounts.importCli` to import accounts already saved in `~/.perplexicode` by PerplexiCode Kilo or `pcode`.                                                                                                                                              |
| **Manual Cookie Paste**                 | Calls `accounts.addCookie` with a pasted `Cookie` header or session token and an optional alias.                                                                                                                                                               |

## Account Status & Quotas

Each account entry (`AccountSummary`) displays:

- **Alias & color tag** (editable via `accounts.update`)
- **Plan tier** (e.g., Pro, Max) and account email (when reported by the session)
- **Status** (`active`, cooldown timestamp, error count, daily query count)
- **Live quota lines** (for example, remaining Pro searches), refreshable anytime via **Refresh** (`accounts.refresh`)
- **Enabled toggle** so you can temporarily pause an account without removing it

## Rotation & Failover

When you add more than one enabled Perplexity account, the vendored `RotationEngine` (`core/upstream/src/api/rotationEngine.ts`) spreads load and handles errors automatically:

- Configure rotation in **Settings → Accounts** (`settings.rotation.enabled` and optional `settings.rotation.maxRequestsPerMinute`).
- On rate-limit, quota exhaustion, or auth errors, the engine places the failing account on cooldown (`cooldownUntil`) and fails over to the next healthy account whose plan supports the requested model.
- Saved account credentials remain in your OS keychain (`secrets.get` / `secrets.set` / `secrets.delete` host methods) and are never returned to the UI or written to session journals or logs. (Manually pasted cookies pass through the UI briefly only during the write-only save call; browser dev mode without Tauri defaults to the local file backend.)
