#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" != '--local-disposable' ]]; then
  echo 'Use --local-disposable against a fresh local monitoring test database on port 55439.' >&2
  exit 1
fi
sql=$(mktemp /tmp/monitoring-tests.XXXXXX.sql)
trap 'rm -f "$sql"' EXIT
cat tests/security/monitoring-fixture.sql > "$sql"
python3 - "$sql" <<'PY'
from pathlib import Path
import sys
s=Path('drizzle/migrations/0050_admin_code_key_private_and_print_approval.sql').read_text()
with open(sys.argv[1],'a') as f:
    f.write('\n'+s[s.index('CREATE OR REPLACE FUNCTION public.guard_bill_print_number()'):s.index('-- Settlement approvals only count')])
    f.write('\n'+Path('drizzle/migrations/0051_monitoring_feature_access_and_counter_print.sql').read_text())
    f.write('\n'+Path('tests/security/monitoring-checks.sql').read_text())
PY
PGSSLMODE=disable psql -X -h 127.0.0.1 -p 55439 -U lovable -d "${MONITORING_TEST_DB:-monitoring_tests}" -v ON_ERROR_STOP=1 -f "$sql"
