#!/usr/bin/env sh
set -eu

REPO_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
LOCAL_BUN_DIR="$REPO_ROOT/.tools/bun"
LOCAL_BUN="$LOCAL_BUN_DIR/bun"

if command -v bun >/dev/null 2>&1; then
  exec bun "$@"
fi

if [ -x "$LOCAL_BUN" ]; then
  exec "$LOCAL_BUN" "$@"
fi

if command -v mise >/dev/null 2>&1; then
  mise trust --quiet "$REPO_ROOT/mise.toml" >/dev/null 2>&1 || true
  mise install --quiet bun >/dev/null
  exec mise exec -- bun "$@"
fi

for cmd in curl unzip; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: '$cmd' is required to bootstrap Bun when neither 'bun' nor 'mise' is installed." >&2
    exit 1
  fi
done

BUN_VERSION=$(sed -n 's/^bun *= *"\([^"]*\)".*/\1/p' "$REPO_ROOT/mise.toml")
if [ -z "$BUN_VERSION" ]; then
  echo "Error: Could not read pinned bun version from $REPO_ROOT/mise.toml" >&2
  exit 1
fi

OS=$(uname -s)
case "$OS" in
  Darwin) BUN_OS="darwin" ;;
  Linux) BUN_OS="linux" ;;
  *)
    echo "Error: Unsupported OS '$OS' for automatic Bun bootstrap." >&2
    exit 1
    ;;
esac

ARCH=$(uname -m)
case "$ARCH" in
  arm64|aarch64) BUN_ARCH="aarch64" ;;
  x86_64|amd64) BUN_ARCH="x64" ;;
  *)
    echo "Error: Unsupported CPU architecture '$ARCH' for automatic Bun bootstrap." >&2
    exit 1
    ;;
esac

ARCHIVE_NAME="bun-${BUN_OS}-${BUN_ARCH}"
DOWNLOAD_URL="https://github.com/oven-sh/bun/releases/download/bun-v${BUN_VERSION}/${ARCHIVE_NAME}.zip"
TMP_DIR="$LOCAL_BUN_DIR/.tmp.$$"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

echo "Bootstrapping Bun v${BUN_VERSION} locally into .tools/bun/..." >&2
mkdir -p "$TMP_DIR"
curl -fsSL "$DOWNLOAD_URL" -o "$TMP_DIR/bun.zip"
unzip -q "$TMP_DIR/bun.zip" -d "$TMP_DIR"
mv "$TMP_DIR/$ARCHIVE_NAME/bun" "$LOCAL_BUN"
chmod +x "$LOCAL_BUN"

exec "$LOCAL_BUN" "$@"
