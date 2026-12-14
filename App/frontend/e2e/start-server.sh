#!/usr/bin/env bash
# Serves the built frontend (App/frontend/dist) and the API on port 5000,
# the same way Render runs it. Needs MongoDB at MONGO_URI (default: local).
set -euo pipefail
cd "$(dirname "$0")/../../Backend"

export MONGO_URI="${MONGO_URI:-mongodb://localhost:27017}"
export JWT_SECRET_KEY="${JWT_SECRET_KEY:-e2e-only-jwt-secret-key-0123456789abcdef}"
export FRONTEND_URL="${FRONTEND_URL:-http://localhost:5000}"
export RENDER_GIT_COMMIT="${RENDER_GIT_COMMIT:-e2e}"

exec gunicorn -w 1 --threads 50 -b 0.0.0.0:5000 run:app
