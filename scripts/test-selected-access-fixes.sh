#!/usr/bin/env bash
set -euo pipefail
# This runner can connect only to a disposable local PostgreSQL fixture.
if [[ "${1:-}" != "--local-disposable" ]]; then
  echo 'Use --local-disposable with a fresh PostgreSQL instance on 127.0.0.1:55439.' >&2
  exit 1
fi
psql -X -h 127.0.0.1 -p 55439 -U postgres -d postgres -v ON_ERROR_STOP=1 -f tests/security/selected-access-fixes.sql
