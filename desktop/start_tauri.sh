#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if [[ "$(uname)" == "Darwin" ]]; then
  APP_BIN="src-tauri/target/release/bundle/macos/Leaf.app/Contents/MacOS/leaf-desktop"
else
  APP_BIN="src-tauri/target/release/leaf-desktop"
fi

if [[ ! -x "$APP_BIN" ]]; then
  echo "Building Leaf Tauri desktop release..."
  npm run tauri:build
fi

exec "$APP_BIN"
