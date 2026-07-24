#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

cmd="${1:-help}"

case "$cmd" in
  infra)
    docker compose up -d postgres redis localstack
    ;;
  interview)
    cd interview
    REDIS_URL="${REDIS_URL:-redis://localhost:6380/0}" \
    DATABASE_URL="${DATABASE_URL:-postgresql://recruitbot:recruitbot@localhost:5432/recruitbot}" \
    MOCK_LLM="${MOCK_LLM:-true}" \
    python3 -m uvicorn app.main:app --reload --port 8000
    ;;
  worker)
    cd worker
    REDIS_URL="${REDIS_URL:-redis://localhost:6380/0}" \
    DATABASE_URL="${DATABASE_URL:-postgres://recruitbot:recruitbot@localhost:5432/recruitbot?sslmode=disable}" \
    MOCK_LLM="${MOCK_LLM:-true}" \
    go run -buildvcs=false .
    ;;
  web)
    cd web
    NEXT_PUBLIC_INTERVIEW_API_URL="${NEXT_PUBLIC_INTERVIEW_API_URL:-http://localhost:8000}" \
    INTERVIEW_API_URL="${INTERVIEW_API_URL:-http://localhost:8000}" \
    npm run dev
    ;;
  up)
    docker compose up --build
    ;;
  help|*)
    echo "Usage: ./dev.sh [infra|interview|worker|web|up]"
    ;;
esac
