#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" != "--local-disposable" ]]; then
  echo 'Requires a disposable local database on port 55439.' >&2
  exit 1
fi
env -u PGPASSWORD -u PGDATABASE PGSSLMODE=disable psql -X -h 127.0.0.1 -p 55439 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f tests/security/jan1-costing-privacy.sql
