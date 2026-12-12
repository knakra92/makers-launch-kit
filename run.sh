#!/usr/bin/env bash
# Starts the FastAPI backend (port 8000) and the Vite frontend (port 5173).
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d backend/.venv ]; then
  python3 -m venv backend/.venv
  backend/.venv/bin/pip install -q -r backend/requirements.txt
fi
[ -d frontend/node_modules ] || (cd frontend && npm install)
[ -f backend/samples/step_stool_manual.pdf ] || backend/.venv/bin/python backend/samples/make_sample_manual.py

# Local secrets (TAVILY_API_KEY, optionally ANTHROPIC_API_KEY) live in backend/.env, which is gitignored.
if [ -f backend/.env ]; then
  set -a
  . backend/.env
  set +a
fi

(cd backend && .venv/bin/uvicorn app.main:app --port 8000 --reload --reload-dir app) &
BACKEND=$!
trap 'kill $BACKEND' EXIT
cd frontend && npm run dev
