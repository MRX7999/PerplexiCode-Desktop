#!/usr/bin/env bash
# Install a published release. Never removes user data or bypasses Gatekeeper.
set -euo pipefail
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }
usage() { echo "Usage: bash install.sh [--version vX.Y.Z] [--dry-run] [--uninstall]"; }
dry=false
remove=false
version=latest
while (($#)); do
  case "$1" in
    --version) (($# > 1)) || fail "Missing version"; version=$2; shift ;;
    --dry-run) dry=true ;;
    --uninstall) remove=true ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; fail "Unknown option: $1" ;;
  esac
  shift
done

base=https://github.com/MRX7999/PerplexiCode-Desktop/releases
if [[ $version == latest ]]; then
  base+=/latest/download
else
  [[ $version =~ ^v?[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.-]+)?$ ]] || fail "Expected vX.Y.Z"
  base+="/download/v${version#v}"
fi

app='/Applications/PerplexiCode Desktop.app'
bin="$HOME/.local/bin/perplexicode-desktop"
entry="${XDG_DATA_HOME:-$HOME/.local/share}/applications/perplexicode-desktop.desktop"
# Tauri derives the Debian package name from the kebab-cased product name.
pkg=perplexi-code-desktop
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) asset=PerplexiCode-Desktop-macos-arm64.dmg ;;
  Darwin-x86_64) asset=PerplexiCode-Desktop-macos-x64.dmg ;;
  Linux-x86_64)
    if command -v apt-get >/dev/null && command -v dpkg-query >/dev/null; then
      asset=PerplexiCode-Desktop-linux-x64.deb
    else
      asset=PerplexiCode-Desktop-linux-x64.AppImage
    fi ;;
  *) fail "Supported: macOS arm64/x64 and Linux x64" ;;
esac
elevate() {
  if (( EUID == 0 )); then "$@"; else
    printf 'Administrator access required: sudo %s\n' "$*" >&2
    sudo -- "$@"
  fi
}
mac_run() {
  if [[ -w /Applications && ( ! -e "$app" || -w "$app" ) ]]; then "$@"; else elevate "$@"; fi
}

if $remove; then
  if [[ $asset == *.dmg ]]; then
    echo "Remove $app (user data retained)"
    if ! $dry && [[ -e $app ]]; then
      [[ ! -L $app && -f "$app/Contents/Info.plist" ]] || fail "Unexpected app path"
      [[ $(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Contents/Info.plist") == dev.perplexicode.desktop ]] || fail "Unexpected app identifier"
      mac_run rm -rf "$app"
    fi
  else
    echo "Remove installed $pkg package and local AppImage, retaining user data"
    if ! $dry; then
      if [[ $asset == *.deb ]] && [[ $(dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null || true) == 'install ok installed' ]]; then
        elevate apt-get remove "$pkg"
      fi
      if [[ -f "$entry" ]] && grep -qx 'X-PerplexiCode-AppImage=true' "$entry"; then rm -f "$bin" "$entry"; fi
    fi
  fi
  exit 0
fi

if [[ $asset == *.dmg ]]; then
  IFS=. read -r major minor _ <<< "$(sw_vers -productVersion)"
  ((major > 13 || (major == 13 && minor >= 5))) || fail "PerplexiCode Desktop requires macOS 13.5 or newer"
fi

echo "Download $base/$asset and verify against $base/SHA256SUMS.txt"
case "$asset" in
  *.dmg) echo "Install into $app" ;;
  *.deb) echo "Install with apt-get (requires administrator access)" ;;
  *) echo "Install into $bin and create $entry" ;;
esac
if $dry; then exit 0; fi

tmp=$(mktemp -d)
mounted=false
cleanup() {
  if $mounted; then hdiutil detach "$tmp/mount" -quiet || { echo "Eject $tmp/mount manually" >&2; return; }; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
download() {
  curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 -o "$tmp/$1" "$base/$1" ||
    fail "Cannot fetch $1. Check connectivity and whether a public release exists for $version."
}
download SHA256SUMS.txt
expected=$(awk -v file="$asset" '$2 == file && NF == 2 { print $1 }' "$tmp/SHA256SUMS.txt")
[[ $expected =~ ^[a-fA-F0-9]{64}$ ]] || fail "Missing, duplicate or invalid checksum for $asset"
download "$asset"
file="$tmp/$asset"
if command -v sha256sum >/dev/null; then actual=$(sha256sum < "$file"); else actual=$(shasum -a 256 < "$file"); fi
[[ ${actual%% *} == "$expected" ]] || fail "SHA-256 mismatch; nothing installed"

case "$asset" in
  *.dmg)
    mkdir "$tmp/mount"
    hdiutil attach -readonly -nobrowse -mountpoint "$tmp/mount" "$file"
    mounted=true
    src="$tmp/mount/PerplexiCode Desktop.app"
    [[ -d $src && ! -L $src && ! -L $app ]] || fail "Unexpected application path"
    [[ $(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$src/Contents/Info.plist") == dev.perplexicode.desktop ]] || fail "Unexpected application identifier"
    [[ ! -e $app ]] || fail "Quit the existing app and move it to Trash before reinstalling"
    mac_run ditto "$src" "$app"
    echo "macOS may quarantine downloads. Verify the publisher before using Privacy & Security > Open Anyway. No quarantine attributes were removed."
    ;;
  *.deb) elevate apt-get install -y "$file" ;;
  *.AppImage)
    mkdir -p "$(dirname "$bin")" "$(dirname "$entry")"
    [[ ! -L $bin && ! -L $entry ]] || fail "Unexpected symlink"
    if [[ -e $bin || -e $entry ]]; then
      grep -qx 'X-PerplexiCode-AppImage=true' "$entry" || fail "Refusing to overwrite an unrelated installation"
    fi
    install -m 755 "$file" "$bin"
    # HOME must expand at launch time, not while writing the desktop entry.
    # shellcheck disable=SC2016
    printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=PerplexiCode Desktop' \
      'Exec=sh -c "exec \\"\\$HOME/.local/bin/perplexicode-desktop\\""' \
      'Terminal=false' 'Categories=Development;' 'X-PerplexiCode-AppImage=true' > "$entry"
    ;;
esac
echo 'Installed PerplexiCode Desktop.'
