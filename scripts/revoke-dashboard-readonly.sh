#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
if [[ ! "$RO_USER" =~ ^[a-z_][a-z0-9_]*$ ]]; then
  echo "[revoke] Invalid DASHBOARD_RO_USER identifier." >&2
  exit 1
fi

revoke_instance() {
  local container="$1"
  local primary_db="$2"
  shift 2
  local dbs=("$@")
  for db in "${dbs[@]}"; do
    docker exec -i "$container" sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$1"' _ "$db" <<SQL
DO \$\$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${RO_USER}') THEN
    EXECUTE format('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM %I', '${RO_USER}');
    EXECUTE format('REVOKE USAGE ON SCHEMA public FROM %I', '${RO_USER}');
    EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM %I', '${db}', '${RO_USER}');
  END IF;
END \$\$;
SQL
  done
  docker exec -i "$container" sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$1"' _ "$primary_db" <<SQL
DROP ROLE IF EXISTS ${RO_USER};
SQL
}

echo "[revoke] 1/4 Refugee-Registry Postgres..."
revoke_instance "refugee-registry-postgres-1" "${REGISTRY_DB_NAME:-refugee_registry_db}" "${REGISTRY_DB_NAME:-refugee_registry_db}"

echo "[revoke] 2/4 Refugee-PBMS Postgres..."
revoke_instance "refugee-pbms-postgres-1" "${PBMS_DB_NAME:-pbmsdb}" "${PBMS_DB_NAME:-pbmsdb}" "${BGTASK_DB_NAME:-bgtaskdb}"

echo "[revoke] 3/4 Refugee-SPAR Postgres..."
revoke_instance "refugee-spar-postgres-1" "${SPAR_DB_NAME:-spardb}" "${SPAR_DB_NAME:-spardb}"

echo "[revoke] 4/4 Refugee-G2P-Bridge Postgres..."
revoke_instance "refugee-g2p-bridge-postgres-1" "${BRIDGE_DB_NAME:-g2pbridgedb}" "${BRIDGE_DB_NAME:-g2pbridgedb}"

echo "[revoke] Role '${RO_USER}' revoked and dropped cleanly."
