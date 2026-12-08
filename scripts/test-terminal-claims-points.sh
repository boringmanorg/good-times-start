#!/usr/bin/env bash
set -euo pipefail
# Runs only against a fresh throwaway PostgreSQL on 127.0.0.1:55439, never the managed Cloud database.
if [[ "${1:-}" != "--local-disposable" ]]; then
  echo 'Use --local-disposable with a fresh PostgreSQL instance on 127.0.0.1:55439.' >&2
  exit 1
fi
env -u PGPASSWORD -u PGDATABASE PGSSLMODE=disable psql -X -h 127.0.0.1 -p 55439 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f tests/security/terminal-claims-points-approval.sql
