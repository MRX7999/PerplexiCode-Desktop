# Install

PerplexiCode Desktop ships prebuilt packages for **macOS** (Apple Silicon and Intel), **Windows 10/11** (x64), and **Linux** (x64 `.deb` and `.AppImage`) via [GitHub Releases](https://github.com/MRX7999/PerplexiCode-Desktop/releases).

## One-Command Installers (Recommended)

The installer scripts download the right package for your OS and CPU architecture, verify its SHA-256 checksum against `SHA256SUMS.txt` from the same release, and abort on any mismatch.

<InstallTabs lang="en" />

### Installer Options

**macOS / Linux (`scripts/install.sh`):**
- `--version <vX.Y.Z>` — install a specific release tag instead of `latest`.
- `--dry-run` — print the detected platform, URL, and actions without downloading or modifying anything.
- `--uninstall` — remove the installed app binary/bundle (your `~/.perplexicode` data is preserved).

**Windows PowerShell (`scripts/install.ps1`):**
- `-Version <vX.Y.Z>` — install a specific release tag.
- `-DryRun` — preview actions without changing the system.
- `-Uninstall` — uninstall the application.

## Release Assets

You can also download installers manually from [GitHub Releases](https://github.com/MRX7999/PerplexiCode-Desktop/releases/latest):

| Platform | Minimum OS | Asset Name |
| --- | --- | --- |
| macOS (Apple Silicon, arm64) | macOS 13.5+ | `PerplexiCode-Desktop-macos-arm64.dmg` |
| macOS (Intel, x64) | macOS 13.5+ | `PerplexiCode-Desktop-macos-x64.dmg` |
| Windows (x64) | Windows 10 / 11 | `PerplexiCode-Desktop-windows-x64-setup.exe` |
| Linux Debian / Ubuntu (x64) | WebKitGTK 4.1 | `PerplexiCode-Desktop-linux-x64.deb` |
| Linux Portable (x64) | WebKitGTK 4.1 | `PerplexiCode-Desktop-linux-x64.AppImage` |

PerplexiCode Desktop bundles its own Node.js 24.24.0 runtime for the sidecar — end users do **not** need Node.js installed.

## Unsigned Build Notes

Early releases may not be signed with an Apple Developer ID or Windows Authenticode certificate.

- **macOS Gatekeeper:** If macOS reports that the app cannot be opened because the developer cannot be verified, open **System Settings → Privacy & Security** and click **Open Anyway**, or remove the quarantine attribute after verifying the SHA-256 checksum:
  ```bash
  xattr -dr com.apple.quarantine "/Applications/PerplexiCode Desktop.app"
  ```
- **Windows SmartScreen:** Click **More info → Run anyway** after verifying the installer's SHA-256 hash against `SHA256SUMS.txt`.
- **Linux AppImage:** Make the file executable (`chmod +x PerplexiCode-Desktop-linux-x64.AppImage`). On Ubuntu 22.04+, `libfuse2` (or `--appimage-extract-and-run`) is required for AppImages. On Linux systems with WebKitGTK, ensure `libwebkit2gtk-4.1-0` is installed (handled automatically by the `.deb` package).

## Build from Source

Requires **Node.js `^22.22.2 || ^24.15.0 || >=26`** (Node `24.24.0` tested in CI and recommended) and **Rust stable** via `rustup`. See the [Developer Guide](/dev/development) for platform prerequisites and build scripts.

```bash
git clone https://github.com/MRX7999/PerplexiCode-Desktop.git
cd PerplexiCode-Desktop
bash scripts/dev-setup.sh
bash scripts/npm-install-locked.sh
npm run build:all
```
