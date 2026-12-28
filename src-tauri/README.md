# PerplexiCode Desktop native shell

The Rust process owns the desktop integration, credentials, and one Node child. React uses `app/src/lib/shell.ts` for native commands and `app/src/lib/rpc.ts` for typed sidecar calls. The desktop build never starts a WebSocket server.

## Build prerequisites

Use a current stable Rust toolchain, Node 24 LTS, npm, Git, curl and tar. Install repository dependencies from the repository root with `scripts/npm-install-locked.sh`. Tauri CLI is project-local. See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for toolchain setup.

- **macOS 13.5 or later:** Xcode Command Line Tools, Apple Silicon or Intel. For an Intel build from Apple Silicon, install the Rust target `x86_64-apple-darwin` and set `PCD_TARGET=x86_64-apple-darwin` for the build. Build the two architectures separately, not as one universal binary. The embedded Node executable has the same target as the app.
- **Windows 10/11 x64:** Visual Studio Build Tools with Desktop development with C++, the Windows SDK, Rust MSVC (`x86_64-pc-windows-msvc`), WebView2 Evergreen Runtime, and the system bsdtar (ZIP support). Use the NSIS installer target.
- **Linux x64:** WebKitGTK 4.1, the system tray libraries, a session D-Bus and an unlocked Secret Service provider (GNOME Keyring or appropriately configured KWallet). On Ubuntu 24.04 install the build packages below; GNOME Shell may also need an AppIndicator extension for the tray.

```sh
sudo apt-get install build-essential pkg-config curl wget file libwebkit2gtk-4.1-dev \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev
```

## Development and packaging

From the repository root, `npm run dev` builds the sidecar, stages resources, starts Vite at 127.0.0.1:1420 and invokes Tauri. Development launches system Node on `packages/sidecar/dist/sidecar.cjs`. Run the command appropriate for your build host:

```sh
npx tauri build --bundles app,dmg
PCD_TARGET=x86_64-apple-darwin npx tauri build --target x86_64-apple-darwin --bundles app,dmg
npx tauri build --bundles nsis
npx tauri build --bundles appimage,deb
```

The app version comes from the root package.json. The build hook invokes `scripts/prepare-sidecar.mjs` to stage the bundled JS and run `scripts/fetch-node.mjs`. The latter downloads the matching [Node 24.24.0 distribution](https://nodejs.org/dist/v24.24.0/) and checks both the upstream SHASUMS256.txt and checked-in SHA-256 digest before extraction. Cached archives are rehashed on each use. Updating Node requires updating all four digests and reviewing the supported OS versions. The Node license is bundled alongside the JS resource.

Set `TAURI_UPDATER_PUBKEY` to the release signing **public** key at compile time. Empty or missing means the updater plugin is not initialized, and the UI reports it unavailable. Signed releases enable `bundle.createUpdaterArtifacts` through a build config override. Publish signed bundles and the update manifest at [latest.json](https://github.com/MRX7999/PerplexiCode-Desktop/releases/latest/download/latest.json). Updater signatures are separate from operating-system code signing and notarization.

## Verification

Cargo by itself does not run the Tauri CLI hooks. Stage the resources first. Use an isolated profile and no live account for smoke tests:

```sh
export PERPLEXICODE_HOME="$(mktemp -d)"
npm run build:sidecar
node scripts/prepare-sidecar.mjs
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
npx tauri build --debug --no-bundle
PCD_SMOKE_TEST=1 src-tauri/target/debug/perplexicode-desktop
```

On Windows use a fresh temporary directory and set the environment variables via PowerShell. In debug builds only, `PCD_SMOKE_TEST=1` disables native credential access and exits three seconds after the first successful protocol handshake. Check stderr for `[pcd] app.hello OK` and `[pcd] webview RPC handshake OK`. The first proves the child responded; the second proves a webview made a successful bootstrap or hello request. The CLI build, even with `--debug`, uses the packaged Node binary rather than looking up Node on PATH.

Use `PCD_SMOKE_TEST=quick` in an interactive debug session to exercise Quick Entry. This opens and focuses the 680 × 180 window, then refocuses the main window and checks that Quick Entry hides. Keep the app in the foreground for this test.

## Runtime boundaries

- **Local UI:** capabilities apply to main and quick-entry only. Main owns dialogs, credential commands, updates, and preferences. The application does not expose a filesystem or shell execution plugin. The native opener accepts only HTTP, HTTPS and mailto. Deep links support `perplexicode://new?prompt=...` and `perplexicode://session/<id>`; treat prompts as drafts, never authorization to execute.
- **Sign-in:** a dedicated incognito webview has no IPC capability. The native host sends the cookie header straight to the child and clears the isolated window. The login command resolves successfully only after a positive account-storage acknowledgement. Neither the header nor host credential frames are emitted to app windows.
- **Storage:** the keyring service is `dev.perplexicode.desktop`. A failed keychain operation returns `keychain_unavailable`, not a silent file fallback. Unlock the OS store and check Secret Service availability on Linux. Explicitly launching with `PCD_SECRET_BACKEND=file` instead stores account secrets in plaintext in `desktop/secrets.json` under the PerplexiCode data directory (0600 on Unix, profile ACL protection on Windows). There is no automatic credential migration. Remote bearer tokens always require the OS store.
- **Process lifecycle:** newline JSON requests receive process-wide IDs, a 300-second timeout and generation-specific reply routing. Loss of the child fails pending calls; automatic restarts back off from 1 to 30 seconds. The supervisor sends a shutdown notification, closes stdin and force-stops an unresponsive child. The app log directory contains rotating `sidecar.log` and `sidecar.log.1` files. No RPC payloads are logged by the shell.
- **Quick Entry:** Alt+Space is the default. A platform-reserved accelerator can fail to register; choose another in settings or use the tray. An empty accelerator disables the global shortcut. Window state persists only for the main window.
