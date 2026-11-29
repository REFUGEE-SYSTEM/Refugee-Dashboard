#!/usr/bin/env bash
set -euo pipefail
set +x

DRY_RUN=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --help|-h)
      cat <<'EOF'
Usage: ./scripts/revoke-dashboard-readonly.sh [--dry-run]

Revokes read-only privileges and drops role dashboard_ro across all 4 Postgres instances.
EOF
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      exit 1
      ;;
  esac
done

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

REG_C="${REGISTRY_PG_CONTAINER:-refugee-registry-postgres-1}"
PBMS_C="${PBMS_PG_CONTAINER:-refugee-pbms-postgres-1}"
SPAR_C="${SPAR_PG_CONTAINER:-refugee-spar-postgres-1}"
BRIDGE_C="${BRIDGE_PG_CONTAINER:-refugee-g2p-bridge-postgres-1}"

REG_DB="${REGISTRY_DB_NAME:-refugee_registry_db}"
PBMS_DB="${PBMS_DB_NAME:-pbmsdb}"
BGTASK_DB="${BGTASK_DB_NAME:-bgtaskdb}"
SPAR_DB="${SPAR_DB_NAME:-spardb}"
BRIDGE_DB="${BRIDGE_DB_NAME:-g2pbridgedb}"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[revoke][dry-run] Role to revoke & drop: ${RO_USER}"
  echo "[revoke][dry-run] 1/4 container=${REG_C} db=${REG_DB}"
  echo "[revoke][dry-run] 2/4 container=${PBMS_C} dbs=${PBMS_DB},${BGTASK_DB}"
  echo "[revoke][dry-run] 3/4 container=${SPAR_C} db=${SPAR_DB}"
  echo "[revoke][dry-run] 4/4 container=${BRIDGE_C} db=${BRIDGE_DB}"
  exit 0
fi

run_sql() {
  local container="$1"
  local db="$2"
  local sql="$3"
  export RO_USER
  TARGET_DB="$db" docker exec -i -e RO_USER -e TARGET_DB "$container" \
    sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<< "$sql"
}

SUCCEEDED=()
fail_at() {
  local label="$1"
  echo "[revoke] FAILED at ${label}." >&2
  if [[ ${#SUCCEEDED[@]} -gt 0 ]]; then
    echo "[revoke] Already succeeded: ${SUCCEEDED[*]}" >&2
  else
    echo "[revoke] Already succeeded: (none)" >&2
  fi
  exit 1
}

revoke_instance() {
  local label="$1"
  local container="$2"
  local primary_db="$3"
  shift 3
  local dbs=("$@")
  for db in "${dbs[@]}"; do
    if ! run_sql "$container" "$db" "
\\set ro_user \`printenv RO_USER\`
\\set db_name \`printenv TARGET_DB\`
SELECT format('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM %I', :'ro_user')
  WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
SELECT format('REVOKE USAGE ON SCHEMA public FROM %I', :'ro_user')
  WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
SELECT format('REVOKE CONNECT ON DATABASE %I FROM %I', :'db_name', :'ro_user')
  WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
"; then
      fail_at "$label"
    fi
  done
  if ! run_sql "$container" "$primary_db" "
\\set ro_user \`printenv RO_USER\`
SELECT format('DROP ROLE IF EXISTS %I', :'ro_user') \\gexec
"; then
    fail_at "$label"
  fi
  SUCCEEDED+=("$label")
}

echo "[revoke] 1/4 Refugee-Registry..."
revoke_instance "1/4:${REG_C}" "$REG_C" "$REG_DB" "$REG_DB"

echo "[revoke] 2/4 Refugee-PBMS..."
revoke_instance "2/4:${PBMS_C}" "$PBMS_C" "$PBMS_DB" "$PBMS_DB" "$BGTASK_DB"

echo "[revoke] 3/4 Refugee-SPAR..."
revoke_instance "3/4:${SPAR_C}" "$SPAR_C" "$SPAR_DB" "$SPAR_DB"

echo "[revoke] 4/4 Refugee-G2P-Bridge..."
revoke_instance "4/4:${BRIDGE_C}" "$BRIDGE_C" "$BRIDGE_DB" "$BRIDGE_DB"

echo "[revoke] Role '${RO_USER}' revoked and dropped cleanly."
