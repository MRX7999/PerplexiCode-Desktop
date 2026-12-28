# Releasing PerplexiCode Desktop

A push of a tag such as `v0.1.0` builds four targets and creates a **draft**, not a published release. Only the final job can write release assets. A public installer cannot use a private repository or a draft.

## Repository settings

Use Settings → Secrets and variables → Actions. Protect release tags and grant access to signing material only to trusted maintainers. Do not use production credentials in fork workflows, local config files or pull requests.

- **Pages:** choose GitHub Actions as the Pages source, then set the repository variable `PAGES_ENABLED=true`. A push to main or a manual Documentation run on main deploys the site at `/PerplexiCode-Desktop/`. Otherwise the workflow just builds the docs.
- **Code scanning:** public repositories run CodeQL automatically. For private repositories with code scanning enabled, set `CODEQL_ENABLED=true`.
- **Provenance:** public repositories attest release files automatically. On private repositories, enable `ATTESTATIONS_ENABLED=true` only if the account supports artifact attestations.
- **Upstream:** the Monday check reads the latest public release of the Kilo core and opens or updates a tracking issue. Enable Issues to allow this. The workflow never edits the snapshot.
- **GitHub token:** Actions provides `GITHUB_TOKEN` per job. No personal token is required. CI needs read-only contents access. The drift job needs issue write access, and the publisher needs contents write and OIDC/attestation permissions.

## Signing inputs

These three groups are independent. Omit an entire group to skip that type of signing. Platform signing and updater signatures serve different purposes: a valid updater signature does not satisfy Gatekeeper or SmartScreen.

### Tauri updater

Generate a key pair once on a trusted offline machine using `npm run tauri -- signer generate -w <secure-path>`. Store the private key and recovery copy outside the repository. Never rotate it without a migration plan for existing clients.

| Name                                 | Type               | Value                                                           |
| ------------------------------------ | ------------------ | --------------------------------------------------------------- |
| `TAURI_SIGNING_PRIVATE_KEY`          | Secret             | Complete contents of the Tauri private key file, not its path.  |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Secret             | Key password, or empty only for an unencrypted key.             |
| `TAURI_UPDATER_PUBKEY`               | Variable or secret | Matching public key file contents. A variable takes precedence. |

The release job requires the public key when the private key exists. It embeds the public key at compile time and enables updater artifacts. With no private key the updater stays off: no signatures or `latest.json` are published. Do not distribute an unsigned build as an automatic update.

### Apple Developer ID and notarization

Setting `APPLE_CERTIFICATE` selects the notarized build on both Mac architectures. Supply the complete group:

- **APPLE_CERTIFICATE:** base64 of the Developer ID Application certificate and private key exported as a PKCS#12 file.
- **APPLE_CERTIFICATE_PASSWORD:** password protecting that file.
- **APPLE_SIGNING_IDENTITY:** full Developer ID Application signing identity.
- **APPLE_ID:** account used for notarization.
- **APPLE_PASSWORD:** app-specific password for that account, not its login password.
- **APPLE_TEAM_ID:** team identifier for the signing identity.

Both Mac runners launch the Node executable inside the final app against its packaged `Contents/Resources/sidecar/sidecar.cjs`, checking architecture, `app.hello` and `app.bootstrap` before staging the release. Developer ID builds also verify the app and embedded Node signatures with `codesign`. This checks the packaged runtime, not just the executable downloaded before bundling.

### Windows Authenticode

- **WINDOWS_CERTIFICATE:** base64 of the PFX containing one code-signing identity and its private key.
- **WINDOWS_CERTIFICATE_PASSWORD:** password for the PFX.

The Windows job imports the PFX into the ephemeral runner's current-user certificate store, removes the temporary file, and passes the thumbprint to Tauri with SHA-256 and a timestamp server. Hardware-backed or cloud signing requires a separate integration.

## Cut a release

Use **Node.js 24.24.0** to match both the CI runtime and the Node binary bundled with the sidecar. The development workspace supports `^22.22.2 || ^24.15.0 || >=26.0.0`. When updating the runtime, update the pinned setup-node versions, the sidecar download checksums and the prerequisite checks together.

Both Mac packages require **macOS 13.5 or newer** because of the bundled runtime. When upgrading Node, recheck the binary's deployment target on both architectures against the Tauri configuration and the installer.

1. Update the root package version, workspace versions and references, Cargo version and lockfiles, changelog and documentation. Verify that the proposed tag is exactly `v` followed by the root package version.
2. Run `scripts/dev-setup.sh` or `.\scripts\dev-setup.ps1` to check prerequisites. Run `npm ci`, `npm run lint`, `npm test`, `npm run build:all` and `node --test "tests/integration/*.test.mjs"`. The production build verifies the vendored core, typechecks workspaces and runs Tauri, whose build hook prepares the sidecar, pinned Node and webview.
3. Confirm CI is green on Linux, Windows and macOS for the exact commit. Private branch pushes omit macOS to control runner costs. Use a pull request or a manual CI run for the full matrix before tagging.
4. Push the reviewed version tag. Wait for all four **Release** builds and the draft job. A failed matrix must not produce a partial draft. If a draft already exists, inspect it before retrying: the workflow intentionally does not overwrite an existing release.
5. Download the draft assets as a maintainer. Verify every file against `SHA256SUMS.txt` with `shasum -a 256 -c SHA256SUMS.txt` or `sha256sum -c SHA256SUMS.txt`. For each attested installer, run `gh attestation verify FILE --repo MRX7999/PerplexiCode-Desktop`. Checksums alone do not authenticate a publisher.
6. Install and start each build on a clean machine. Test a local conversation, quit/relaunch, and removal without deleting user data. Check signed Mac builds with `spctl --assess --type execute --verbose "/Applications/PerplexiCode Desktop.app"` and Windows installers with `Get-AuthenticodeSignature`. Document unsigned builds and any OS warnings in the release notes.
7. For a signed updater, inspect `latest.json` for both Darwin architectures, Windows x64 and Linux x64. Each URL must refer to this exact tag with a matching signature. Verify an upgrade from a previous signed build in a staging channel. Review release notes and manually publish only after all checks pass.

## Expected assets

| Target        | Installer suffix after `PerplexiCode-Desktop-` | Primary signed update                            |
| ------------- | ---------------------------------------------- | ------------------------------------------------ |
| Apple silicon | `macos-arm64.dmg`                              | `macos-arm64.app.tar.gz`                         |
| Intel Mac     | `macos-x64.dmg`                                | `macos-x64.app.tar.gz`                           |
| Windows x64   | `windows-x64-setup.exe`                        | NSIS executable                                  |
| Linux x64     | `linux-x64.AppImage` and `linux-x64.deb`       | AppImage; Debian entry when its signature exists |

The updater manifest and checksums are assembled once, after all matrix jobs finish. The install scripts only download stable public releases by default. Use `--version vX.Y.Z` or `-Version vX.Y.Z` for a specific tag and `--dry-run` or `-DryRun` for a network-free preview.

## Recovery

If an issue is caught in the draft, do not publish. Correct the source and cut a new reviewed tag. For a published regression, stop promoting that release, document the affected versions and ship a higher patched version using the same updater identity. Do not replace binaries under an existing public tag.
