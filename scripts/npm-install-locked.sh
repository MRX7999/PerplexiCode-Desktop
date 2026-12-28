#!/usr/bin/env bash
# Serialises `npm install` across the agents and humans working in this checkout.
# usage: scripts/npm-install-locked.sh [npm install arguments...]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
lock="$root/.npm-install.lock"
for _ in $(seq 1 600); do
  if mkdir "$lock" 2>/dev/null; then
    trap 'rmdir "$lock" 2>/dev/null || true' EXIT
    cd "$root"
    npm install --no-audit --no-fund "$@"
    exit $?
  fi
  sleep 1
done
echo "npm-install-locked: could not get $lock after 10 minutes" >&2
exit 1
