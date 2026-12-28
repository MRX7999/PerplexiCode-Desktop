# Remote Core (`pcode serve`) & Project (Space) Mode

## Remote Core (`pcode serve`)

You can run the PerplexiCode agent core as a remote daemon on a build server, Linux box, or container using `pcode serve` (from PerplexiCode Kilo) and connect PerplexiCode Desktop as a client — while keeping your Perplexity session cookies strictly local on your desktop machine.

### Connecting from Desktop

Open **Settings → Remote Core** (`remote.status`, `remote.connect`, `remote.disconnect`):

1. Start `pcode serve` on the remote host on a `0600` Unix domain socket (for example over an SSH tunnel) or a TLS WebSocket (`wss://`). Plain `ws://` endpoints are rejected.
2. Store the bearer token in your OS keychain (saved bearer tokens are never returned to the UI — `remote.connect` reads the token from the keychain behind the shell).
3. Enter the **Endpoint** (`wss://...` or an absolute Unix socket path) and click **Connect**. The remote working directory is reported by the server (`remoteCwd` is server-reported, not user-entered).

Remote Core applies to **new non-worktree Code and Cowork sessions** (not Chat). File operations and commands for those sessions run on the remote host while model requests continue to originate from your local desktop sidecar. Local file read, list, and search tools are limited when the desktop client and remote host do not share a filesystem.

## Project (Space) Mode _(Experimental)_

Perplexity Pro / Max subscriptions include **Spaces** (formerly Projects), which let you upload workspace files so Perplexity can index them across turns.

Open **Settings → Project (Space) Mode** (`space.status`, `space.sync`, `space.reset`):

- **Opt-in only:** Controlled by `agent.projectMode`, `agent.projectAutoUpload`, and `agent.projectMaxFiles`.
- **Secret filtering:** Before uploading, `core/upstream/src/agent/projectSync.ts` skips secret file paths (`.env`, keys, credentials) and scans content for secret leaks.
- **Sync & Reset:** Click **Sync** (`space.sync`) to upload eligible workspace files to the linked Perplexity Space, or **Reset** (`space.reset`) to clear local sync state.

::: warning Experimental
Project (Space) mode uploads selected workspace source files to your Perplexity Space. Review what is included before enabling it on private repositories.
:::
