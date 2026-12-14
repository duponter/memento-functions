#!/usr/bin/env sh
set -eu

REPO_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if [ ! -f "$REPO_ROOT/vendor/moment.min.js" ]; then
  echo "Error: vendor/moment.min.js is missing." >&2
  exit 1
fi

BUN_VER=$("$REPO_ROOT/scripts/bun.sh" --version)
echo "Using Bun v${BUN_VER}"

exec "$REPO_ROOT/test.sh" "$@"
