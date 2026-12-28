#!/usr/bin/env bash
set -euo pipefail
missing=0
need() { printf 'Missing: %s\n' "$*" >&2; missing=1; }
check() { command -v "$1" >/dev/null || need "$1"; }
for tool in git npm curl tar; do check "$tool"; done
if ! node -e '
  const [major, minor, patch] = process.versions.node.split(".").map(Number);
  const ok = major >= 26 || (major === 24 && minor >= 15) || (major === 22 && (minor > 22 || (minor === 22 && patch >= 2)));
  process.exit(ok ? 0 : 1);
' 2>/dev/null; then
  need 'Node.js ^22.22.2, ^24.15.0 or >=26.0.0 (24.24.0 recommended)'
fi
for tool in rustc cargo; do
  "$tool" --version >/dev/null 2>&1 || need "working $tool (install stable via rustup)"
done
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64|Darwin-x86_64)
    IFS=. read -r major minor _ <<< "$(sw_vers -productVersion)"
    ((major > 13 || (major == 13 && minor >= 5))) || need 'macOS 13.5 or newer'
    if ! xcode-select -p >/dev/null 2>&1 || ! xcrun --find clang >/dev/null 2>&1; then
      need 'Xcode Command Line Tools (xcode-select --install)'
    fi
    for tool in hdiutil osascript shasum; do check "$tool"; done ;;
  Linux-x86_64)
    for tool in file wget pkg-config patchelf xdg-open gcc g++ make; do check "$tool"; done
    if command -v dpkg-query >/dev/null; then
      for pkg in build-essential libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev libsecret-1-dev; do
        [[ $(dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null || true) == 'install ok installed' ]] || need "$pkg"
      done
    else
      for lib in webkit2gtk-4.1 openssl ayatana-appindicator3-0.1 librsvg-2.0 dbus-1 libsecret-1; do
        pkg-config --exists "$lib" || need "$lib development package"
      done
      [[ -f /usr/include/xdo.h || -f /usr/local/include/xdo.h ]] || need 'libxdo development headers'
    fi ;;
  *) need 'supported platform (macOS arm64/x64 or Linux x64)' ;;
esac
if ((missing)); then exit 1; fi
echo 'Prerequisites available. From the repository root: npm ci && npm run build:all'
