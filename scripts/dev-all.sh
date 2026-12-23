#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
WORKER_DIR="$ROOT_DIR/cloudflare-b2-worker"
APP_PID=''
WORKER_PID=''

fail() {
  printf 'Error: %s\n' "$1" >&2
  exit 1
}

for command_name in node npm curl; do
  command -v "$command_name" >/dev/null 2>&1 ||
    fail "Required command not found: $command_name"
done

node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1);
' || fail 'Node.js 22.12 or later is required by Wrangler.'

[[ -f "$ROOT_DIR/.env" ]] ||
  fail 'Root .env is missing. Configure app settings without sharing their values.'

printf '\nInstalling app dependencies...\n'
(
  cd "$ROOT_DIR"
  npm ci
)

BACKEND_URL="$(
  cd "$ROOT_DIR"
  node -e '
    const { loadEnvConfig } = require("@next/env");
    loadEnvConfig(process.cwd());
    const value = process.env.BACKEND_URL?.trim();
    if (!value) process.exit(1);
    try {
      const url = new URL(value);
      const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash ||
        hostname === "localhost" ||
        hostname.endsWith(".localhost") ||
        hostname === "::1" ||
        hostname === "0.0.0.0" ||
        /^127\./.test(hostname)
      ) {
        process.exit(1);
      }
      process.stdout.write(url.origin);
    } catch {
      process.exit(1);
    }
  '
)" || fail 'Set BACKEND_URL in the root .env to the public HTTPS tunnel origin (not localhost or an API path).'

printf '\nInstalling Worker dependencies...\n'
(
  cd "$WORKER_DIR"
  npm ci --ignore-scripts
)

printf '\nRunning app lint...\n'
(
  cd "$ROOT_DIR"
  npm run lint
)

printf '\nRunning app type-check...\n'
(
  cd "$ROOT_DIR"
  npx tsc --noEmit
)

printf '\nRunning app authorization and schema tests...\n'
(
  cd "$ROOT_DIR"
  npm run test:authorization
)

printf '\nChecking Drizzle migration journal...\n'
(
  cd "$ROOT_DIR"
  npx drizzle-kit check
)

printf '\nRunning Worker formatting and tests...\n'
(
  cd "$WORKER_DIR"
  npm run check
)

printf '\nBuilding the app...\n'
(
  cd "$ROOT_DIR"
  npm run build
)

[[ -f "$WORKER_DIR/.dev.vars" ]] ||
  fail "Worker .dev.vars is missing. Copy .dev.vars.template and enter local-only values."

if grep -Eq '<your|replace-with-app-domain\.invalid' "$WORKER_DIR/wrangler.toml"; then
  fail 'Worker wrangler.toml still has placeholders. Set its development endpoint and B2 bindings.'
fi
cleanup() {
  trap - EXIT INT TERM
  for process_id in "$WORKER_PID" "$APP_PID"; do
    if [[ -n "$process_id" ]] && kill -0 "$process_id" 2>/dev/null; then
      kill "$process_id" 2>/dev/null || true
    fi
  done
  if [[ -n "$WORKER_PID" ]]; then
    wait "$WORKER_PID" 2>/dev/null || true
  fi
  if [[ -n "$APP_PID" ]]; then
    wait "$APP_PID" 2>/dev/null || true
  fi
}

wait_for_service() {
  local url="$1"
  local label="$2"
  local process_id="$3"

  for _ in {1..120}; do
    if curl --silent --connect-timeout 1 --max-time 2 \
      --output /dev/null "$url"; then
      printf '%s is responding at %s\n' "$label" "$url"
      return 0
    fi
    if ! kill -0 "$process_id" 2>/dev/null; then
      fail "$label exited before becoming ready."
    fi
    sleep 1
  done
  fail "$label did not become ready at $url."
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

printf '\nStarting Next.js and the local Worker...\n'
(
  cd "$ROOT_DIR"
  exec npm run dev -- --experimental-https
) &
APP_PID=$!

(
  cd "$WORKER_DIR"
  exec npm run dev -- --var "BACKEND_URL:$BACKEND_URL"
) &
WORKER_PID=$!

wait_for_service 'https://localhost:3000' 'Next.js' "$APP_PID"
wait_for_service 'http://127.0.0.1:8787' 'Cloudflare Worker' "$WORKER_PID"
printf '\nBoth services are running. Press Ctrl-C to stop them.\n'

set +e
wait -n "$APP_PID" "$WORKER_PID"
exit_code=$?
set -e
exit "$exit_code"
