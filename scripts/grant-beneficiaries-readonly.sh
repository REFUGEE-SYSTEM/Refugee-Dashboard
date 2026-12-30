#!/usr/bin/env bash
set -euo pipefail
set +x

# Operator script: grants SELECT on ref_settlement_location to dashboard_ro
# in refugee_registry_db for Stage E (Refugee Beneficiaries Dashboard).
# Never run by automated agents; review and run manually as DB owner.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "[grant-beneficiaries] .env not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
REG_PROJ="${REGISTRY_COMPOSE_PROJECT:-refugee-registry}"
REG_C="${REGISTRY_PG_CONTAINER:-$(docker ps --filter "label=com.docker.compose.project=${REG_PROJ}" --filter "label=com.docker.compose.service=postgres" --format '{{.Names}}' | head -n 1)}"
REG_C="${REG_C:-${REG_PROJ}-postgres-1}"
REG_DB="${REGISTRY_DB_NAME:-refugee_registry_db}"

export RO_USER

echo "[grant-beneficiaries] Granting SELECT on ${REG_DB}.ref_settlement_location in ${REG_C}..."
TARGET_DB="$REG_DB" docker exec -i -e RO_USER -e TARGET_DB "$REG_C" \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<'SQL'
\set ro_user `printenv RO_USER`
SELECT format('GRANT SELECT ON TABLE ref_settlement_location TO %I', :'ro_user') \gexec
SQL

echo "[grant-beneficiaries] Done."
