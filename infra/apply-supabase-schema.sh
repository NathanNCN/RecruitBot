#!/usr/bin/env bash
# Apply RecruitBot schema to Supabase (or any Postgres).
# Usage: DATABASE_URL='postgresql://...' ./infra/apply-supabase-schema.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCHEMA="${ROOT}/db/init.sql"

if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: set DATABASE_URL to your Supabase connection string."
  echo "  Dashboard → Project Settings → Database → Connection string (URI)"
  echo "  Prefer the 'Session mode' pooler URI, and keep ?sslmode=require"
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "ERROR: psql not found. Install Postgres client tools, or paste db/init.sql into the Supabase SQL Editor."
  exit 1
fi

echo "Applying schema from ${SCHEMA}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$SCHEMA"
echo "Schema applied."
echo
echo "Smoke check:"
psql "$DATABASE_URL" -c "\dt"
