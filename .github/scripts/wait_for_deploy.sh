#!/usr/bin/env bash
# Polls /api/health until Render reports the expected commit is serving.
# Usage: wait_for_deploy.sh <app-url> <commit-sha> [timeout-seconds]
set -euo pipefail

url="$1"
want="$2"
timeout="${3:-1200}"   # Render free builds plus cold starts can take a while
deadline=$(( $(date +%s) + timeout ))

echo "Waiting for $url to serve commit ${want:0:7}..."
while [ "$(date +%s)" -lt "$deadline" ]; do
  body=$(curl -sS --max-time 60 "$url/api/health" || true)
  commit=$(jq -r '.commit // empty' <<<"$body" 2>/dev/null || true)
  if [ "$commit" = "$want" ]; then
    echo "Live: $body"
    exit 0
  fi
  echo "  still serving '${commit:-unreachable}', retrying in 20s"
  sleep 20
done

echo "::error::Commit ${want:0:7} was not live after ${timeout}s. Check the Render deploy logs."
exit 1
