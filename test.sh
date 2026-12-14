#!/usr/bin/env sh
set -eu

REPO_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$REPO_ROOT"

if command -v mise >/dev/null 2>&1; then
  mise trust --quiet "$REPO_ROOT/mise.toml" >/dev/null 2>&1 || true
  mise install --quiet bun >/dev/null
  exec mise exec -- bun test "$@"
fi

if command -v bun >/dev/null 2>&1; then
  exec bun test "$@"
fi

echo "Error: Bun is required. Install mise (https://mise.jdx.dev) or Bun (https://bun.sh)." >&2
exit 1
