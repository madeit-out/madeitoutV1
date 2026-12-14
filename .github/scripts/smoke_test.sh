#!/usr/bin/env bash
# Checks the live site end to end after a deploy.
# Usage: smoke_test.sh <app-url>
set -euo pipefail

url="$1"
fail() { echo "::error::$1"; exit 1; }

echo "1/4 Health check (app and database)"
health=$(curl -sS --max-time 60 -w '\n%{http_code}' "$url/api/health")
[ "$(tail -n1 <<<"$health")" = "200" ] || fail "Health check failed: $health"

echo "2/4 Frontend is served"
page=$(curl -sS --max-time 60 "$url/")
grep -qi '<div id="root"' <<<"$page" || fail "Home page did not return the React app"

echo "3/4 Guest demo login"
demo=$(curl -sS --max-time 60 -X POST "$url/api/auth/demo")
token=$(jq -r '.access_token // empty' <<<"$demo")
[ -n "$token" ] || fail "Demo login returned no token"

echo "4/4 Demo trips load"
count=$(curl -sS --max-time 60 -H "Authorization: Bearer $token" "$url/api/trips/my-trips" | jq 'length')
[ "$count" -ge 1 ] || fail "Demo account has no trips"

echo "Smoke test passed: $count demo trips loaded."
