#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

export ORPHEUS_URL="${ORPHEUS_URL:-http://127.0.0.1:8005}"
PYTHON_BIN="${PYTHON_BIN:-$ROOT_DIR/desktop/.venv/bin/python}"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN="python3"
fi

echo "Starting Orpheus 3B server on ${ORPHEUS_URL}..."
"$PYTHON_BIN" -m uvicorn desktop.orpheus_server:app --host 127.0.0.1 --port 8005 &
ORPHEUS_PID=$!

cleanup() {
  echo "Shutting down Leaf..."
  kill "$ORPHEUS_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

if [[ -d "$ROOT_DIR/node_modules/electron" ]]; then
  echo "Launching Leaf Desktop window..."
  npx electron desktop/electron-main.cjs
else
  echo "Starting Leaf server at http://127.0.0.1:3000"
  echo "(Tip: run 'npm install --no-save electron' to launch inside a native desktop window.)"
  npm run dev
fi
