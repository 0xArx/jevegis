#!/usr/bin/env bash
# Keep port forwarding tied to this test and to the selected local Kind cluster.
set -euo pipefail
context="kind-${CLUSTER:-jevegis}"
export LOCAL_PORT="${LOCAL_PORT:-14950}"
log=$(mktemp)
kubectl --context "$context" -n jevegis port-forward svc/jevegis "$LOCAL_PORT:80" >"$log" 2>&1 &
pid=$!
cleanup() { kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -f "$log"; }
trap cleanup EXIT
for _ in {1..60}; do
  if ! kill -0 "$pid" 2>/dev/null; then cat "$log"; exit 1; fi
  if grep -q 'Forwarding from 127.0.0.1:' "$log"; then
    node "tests/${1:-http}.mjs"
    exit 0
  fi
  sleep 0.25
done
cat "$log"
exit 1
