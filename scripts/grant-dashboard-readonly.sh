#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "[grant] .env not found. Run ./scripts/init-env.sh first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
RO_PASS="${DASHBOARD_RO_PASSWORD:?DASHBOARD_RO_PASSWORD is required in .env}"

if [[ ! "$RO_USER" =~ ^[a-z_][a-z0-9_]*$ ]]; then
  echo "[grant] Invalid DASHBOARD_RO_USER identifier." >&2
  exit 1
fi

run_sql() {
  local container="$1"
  local db="$2"
  local sql="$3"
  docker exec -i "$container" sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$1" -v ro_user="$2" -v ro_pass="$3"' _ "$db" "$RO_USER" "$RO_PASS" <<< "$sql"
}

echo "[grant] 1/4 Refugee-Registry Postgres (refugee-registry-postgres-1 -> ${REGISTRY_DB_NAME:-refugee_registry_db})..."
run_sql "refugee-registry-postgres-1" "${REGISTRY_DB_NAME:-refugee_registry_db}" "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') THEN
    EXECUTE format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  ELSE
    EXECUTE format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  END IF;
END \$\$;
GRANT CONNECT ON DATABASE ${REGISTRY_DB_NAME:-refugee_registry_db} TO ${RO_USER};
GRANT USAGE ON SCHEMA public TO ${RO_USER};
GRANT SELECT ON TABLE g2p_register_refugees, g2p_register_specific_needs TO ${RO_USER};
"

echo "[grant] 2/4 Refugee-PBMS Postgres (refugee-pbms-postgres-1 -> ${PBMS_DB_NAME:-pbmsdb}, ${BGTASK_DB_NAME:-bgtaskdb})..."
run_sql "refugee-pbms-postgres-1" "${PBMS_DB_NAME:-pbmsdb}" "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') THEN
    EXECUTE format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  ELSE
    EXECUTE format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  END IF;
END \$\$;
GRANT CONNECT ON DATABASE ${PBMS_DB_NAME:-pbmsdb} TO ${RO_USER};
GRANT USAGE ON SCHEMA public TO ${RO_USER};
GRANT SELECT ON TABLE g2p_program_definition, g2p_enrollment_cycle, g2p_disbursement_cycle, g2p_beneficiary_list TO ${RO_USER};
"
run_sql "refugee-pbms-postgres-1" "${BGTASK_DB_NAME:-bgtaskdb}" "
GRANT CONNECT ON DATABASE ${BGTASK_DB_NAME:-bgtaskdb} TO ${RO_USER};
GRANT USAGE ON SCHEMA public TO ${RO_USER};
GRANT SELECT ON TABLE disbursement_envelope, disbursement_batch, beneficiary_list_details TO ${RO_USER};
"

echo "[grant] 3/4 Refugee-SPAR Postgres (refugee-spar-postgres-1 -> ${SPAR_DB_NAME:-spardb})..."
run_sql "refugee-spar-postgres-1" "${SPAR_DB_NAME:-spardb}" "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') THEN
    EXECUTE format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  ELSE
    EXECUTE format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  END IF;
END \$\$;
GRANT CONNECT ON DATABASE ${SPAR_DB_NAME:-spardb} TO ${RO_USER};
GRANT USAGE ON SCHEMA public TO ${RO_USER};
GRANT SELECT ON TABLE id_fa_mappings TO ${RO_USER};
"

echo "[grant] 4/4 Refugee-G2P-Bridge Postgres (refugee-g2p-bridge-postgres-1 -> ${BRIDGE_DB_NAME:-g2pbridgedb})..."
run_sql "refugee-g2p-bridge-postgres-1" "${BRIDGE_DB_NAME:-g2pbridgedb}" "
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') THEN
    EXECUTE format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  ELSE
    EXECUTE format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass');
  END IF;
END \$\$;
GRANT CONNECT ON DATABASE ${BRIDGE_DB_NAME:-g2pbridgedb} TO ${RO_USER};
GRANT USAGE ON SCHEMA public TO ${RO_USER};
GRANT SELECT ON TABLE disbursement_envelopes, envelope_batch_status_for_cash TO ${RO_USER};
"

echo "[grant] Read-only role '${RO_USER}' granted across all 4 Postgres instances."
