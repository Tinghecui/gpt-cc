#!/usr/bin/env bash
# start-dev.sh — boot backend (FastAPI :8000), frontend (Vite :5173) and
# LiteLLM (:4000) in the background, stream logs to .logs/, and Ctrl+C
# to stop all three cleanly.
#
# Works on macOS, Linux, and Git Bash on Windows.

set -u

# Resolve the directory this script lives in regardless of CWD.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$SCRIPT_DIR"
GPT_CC_DIR="$(cd "$SCRIPT_DIR/../gpt-cc" 2>/dev/null && pwd || true)"
LOG_DIR="$ROOT_DIR/.logs"

mkdir -p "$LOG_DIR"

if [[ -z "${GPT_CC_DIR}" || ! -d "$GPT_CC_DIR" ]]; then
  echo "[start-dev] WARN: ../gpt-cc not found at $SCRIPT_DIR/../gpt-cc — LiteLLM will be skipped."
  GPT_CC_DIR=""
fi

PIDS=()

cleanup() {
  echo
  echo "[start-dev] stopping background processes..."
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  # Give them a moment, then SIGKILL any survivors.
  sleep 1
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
    fi
  done
  echo "[start-dev] done."
}
trap cleanup INT TERM EXIT

start_proc() {
  local name="$1"; shift
  local cwd="$1"; shift
  local logfile="$LOG_DIR/${name}.log"

  echo "[start-dev] starting $name (cwd=$cwd, log=$logfile)"
  ( cd "$cwd" && "$@" >"$logfile" 2>&1 ) &
  local pid=$!
  PIDS+=("$pid")
  echo "[start-dev]   $name pid=$pid"
}

start_proc "backend"  "$ROOT_DIR/backend"  uv run uvicorn app.main:app --reload --port 8000
start_proc "frontend" "$ROOT_DIR/frontend" npm run dev

if [[ -n "$GPT_CC_DIR" ]]; then
  start_proc "litellm" "$GPT_CC_DIR" ./uv-run.sh
fi

echo
echo "[start-dev] backend  → http://localhost:8000  (logs: $LOG_DIR/backend.log)"
echo "[start-dev] frontend → http://localhost:5173  (logs: $LOG_DIR/frontend.log)"
if [[ -n "$GPT_CC_DIR" ]]; then
  echo "[start-dev] litellm  → http://localhost:4000  (logs: $LOG_DIR/litellm.log)"
fi
echo "[start-dev] press Ctrl+C to stop all."

# Wait on any child; if any one dies the script keeps running so the others
# stay up — Ctrl+C still triggers the trap above.
wait
