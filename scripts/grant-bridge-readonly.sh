#!/usr/bin/env bash
set -euo pipefail
set +x

# Operator script: grants SELECT to dashboard_ro on G2P Bridge & Example Bank tables
# needed by the G2P Bridge Dashboard (/api/bridge/*).
# Never run by automated agents; review and run manually as DB owner.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "[grant-bridge] .env not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
RO_PASS="${DASHBOARD_RO_PASSWORD:?DASHBOARD_RO_PASSWORD is required in .env}"
BRIDGE_PROJ="${BRIDGE_COMPOSE_PROJECT:-refugee-g2p-bridge}"
BRIDGE_C="${BRIDGE_PG_CONTAINER:-$(docker ps --filter "label=com.docker.compose.project=${BRIDGE_PROJ}" --filter "label=com.docker.compose.service=postgres" --format '{{.Names}}' | head -n 1)}"
BRIDGE_C="${BRIDGE_C:-${BRIDGE_PROJ}-postgres-1}"
BRIDGE_DB="${BRIDGE_DB_NAME:-g2pbridgedb}"
EB_DB="${EXAMPLEBANK_DB_NAME:-examplebankdb}"

export RO_USER RO_PASS

echo "[grant-bridge] 1/2 Granting SELECT on ${BRIDGE_DB} tables in ${BRIDGE_C}..."
TARGET_DB="$BRIDGE_DB" docker exec -i -e RO_USER -e TARGET_DB "$BRIDGE_C" \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<'SQL'
\set ro_user `printenv RO_USER`
SELECT format(
  'GRANT SELECT ON TABLE disbursement_envelopes, envelope_batch_status_for_cash, disbursements, disbursement_batch_control, disbursement_resolution_financial_address, disbursement_recons, disbursement_error_recons TO %I',
  :'ro_user'
) \gexec
SQL

echo "[grant-bridge] 2/2 Granting CONNECT + SELECT on ${EB_DB}.accounting_logs in ${BRIDGE_C}..."
TARGET_DB="$EB_DB" docker exec -i -e RO_USER -e RO_PASS -e TARGET_DB "$BRIDGE_C" \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<'SQL'
\set ro_user `printenv RO_USER`
\set ro_pass `printenv RO_PASS`
\set db_name `printenv TARGET_DB`
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'ro_user') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \gexec
SELECT format('GRANT SELECT ON TABLE accounting_logs TO %I', :'ro_user') \gexec
SQL

echo "[grant-bridge] Done."
