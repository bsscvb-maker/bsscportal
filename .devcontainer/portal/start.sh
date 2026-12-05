#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
mkdir -p .devcontainer/state
node .devcontainer/portal/build.mjs
node .devcontainer/portal/verify.mjs
if curl -fsS --max-time 2 http://127.0.0.1:4173/dev/health >/dev/null 2>&1; then
  printf '%s\n' 'BoneShakers DEV is already listening on port 4173.'
else
  nohup node .devcontainer/portal/serve.mjs >.devcontainer/state/server.log 2>&1 </dev/null &
  for attempt in {1..20}; do
    if curl -fsS --max-time 1 http://127.0.0.1:4173/dev/health >/dev/null 2>&1; then
      printf '%s\n' 'BoneShakers DEV is ready on private port 4173.'
      exit 0
    fi
    sleep 0.25
  done
  cat .devcontainer/state/server.log >&2
  exit 1
fi
