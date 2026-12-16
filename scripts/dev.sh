#!/usr/bin/env bash
# Start the whole Revora stack locally with one command: the FastAPI backend and the
# Next.js web app. Ctrl-C stops both.
#
#   scripts/dev.sh live   backend against Snowflake (needs backend/.env, see backend/.env.example)
#   scripts/dev.sh demo   backend against the labelled synthetic fixture (no Snowflake, no accounts)
set -euo pipefail

MODE="${1:-live}"
API_PORT="${API_PORT:-8000}"
WEB_PORT="${WEB_PORT:-3000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

case "$MODE" in
  live)
    if [[ ! -f "$ROOT/backend/.env" ]]; then
      echo "backend/.env is missing. Copy backend/.env.example and fill in the Snowflake settings," >&2
      echo "or run 'make demo' to use the synthetic fixture without Snowflake." >&2
      exit 1
    fi
    API_TARGET=backend ;;
  demo) API_TARGET=backend-fixture ;;
  *) echo "usage: $0 [live|demo]" >&2; exit 2 ;;
esac

for port in "$API_PORT" "$WEB_PORT"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port is already in use. Stop that process or set API_PORT / WEB_PORT." >&2
    exit 1
  fi
done

[[ -d "$ROOT/backend/.venv" && -d "$ROOT/web/node_modules" ]] || make -C "$ROOT" setup

pids=()
kill_tree() {
  local child
  for child in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$child"; done
  kill "$1" 2>/dev/null || true
}
cleanup() {
  trap - INT TERM EXIT
  local child
  for child in $(pgrep -P $$ 2>/dev/null); do kill_tree "$child"; done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

make -C "$ROOT" --no-print-directory "$API_TARGET" API_PORT="$API_PORT" 2>&1 | sed -u 's/^/[api] /' &
pids+=($!)
make -C "$ROOT" --no-print-directory web API_PORT="$API_PORT" WEB_PORT="$WEB_PORT" 2>&1 | sed -u 's/^/[web] /' &
pids+=($!)

wait_for() {
  local url="$1" name="$2"
  for _ in $(seq 1 120); do
    for pid in "${pids[@]}"; do
      kill -0 "$pid" 2>/dev/null || { echo "[dev] a server exited before $name was ready (see the log above)" >&2; return 1; }
    done
    if curl -fsS -o /dev/null "$url" 2>/dev/null; then echo "[dev] $name is up: $url"; return 0; fi
    sleep 1
  done
  echo "[dev] $name did not become ready at $url within 120 s" >&2
  return 1
}

wait_for "http://127.0.0.1:$API_PORT/health" "API"
wait_for "http://127.0.0.1:$WEB_PORT/" "Web app"
echo "[dev] Revora ($MODE) is running at http://localhost:$WEB_PORT. Press Ctrl-C to stop."
# Stop everything as soon as either server exits.
while kill -0 "${pids[0]}" 2>/dev/null && kill -0 "${pids[1]}" 2>/dev/null; do sleep 2; done
echo "[dev] a server stopped; shutting the stack down" >&2
