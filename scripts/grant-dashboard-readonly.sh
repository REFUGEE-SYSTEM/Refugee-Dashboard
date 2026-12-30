#!/usr/bin/env bash
set -euo pipefail
set +x

DRY_RUN=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --help|-h)
      cat <<'EOF'
Usage: ./scripts/grant-dashboard-readonly.sh [--dry-run]

Creates/updates the read-only role (dashboard_ro) and grants CONNECT, USAGE,
and SELECT on the aggregate-safe tables across all 4 Postgres instances.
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

resolve_pg() {
  local proj="$1"
  local c
  c="$(docker ps --filter "label=com.docker.compose.project=${proj}" --filter "label=com.docker.compose.service=postgres" --format '{{.Names}}' | head -n 1)"
  echo "${c:-${proj}-postgres-1}"
}

REG_C="${REGISTRY_PG_CONTAINER:-$(resolve_pg "${REGISTRY_COMPOSE_PROJECT:-refugee-registry}")}"
PBMS_C="${PBMS_PG_CONTAINER:-$(resolve_pg "${PBMS_COMPOSE_PROJECT:-refugee-pbms}")}"
SPAR_C="${SPAR_PG_CONTAINER:-$(resolve_pg "${SPAR_COMPOSE_PROJECT:-refugee-spar}")}"
BRIDGE_C="${BRIDGE_PG_CONTAINER:-$(resolve_pg "${BRIDGE_COMPOSE_PROJECT:-refugee-g2p-bridge}")}"

REG_DB="${REGISTRY_DB_NAME:-refugee_registry_db}"
PBMS_DB="${PBMS_DB_NAME:-pbmsdb}"
BGTASK_DB="${BGTASK_DB_NAME:-bgtaskdb}"
SPAR_DB="${SPAR_DB_NAME:-spardb}"
BRIDGE_DB="${BRIDGE_DB_NAME:-g2pbridgedb}"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[grant][dry-run] Role: ${RO_USER} (password: ***)"
  echo "[grant][dry-run] 1/4 container=${REG_C} db=${REG_DB} tables=g2p_register_refugees,g2p_register_specific_needs"
  echo "[grant][dry-run] 2/4 container=${PBMS_C} db=${PBMS_DB} tables=g2p_program_definition,g2p_enrollment_cycle,g2p_disbursement_cycle,g2p_beneficiary_list"
  echo "[grant][dry-run] 2/4 container=${PBMS_C} db=${BGTASK_DB} tables=disbursement_envelope,disbursement_batch,beneficiary_list_details"
  echo "[grant][dry-run] 3/4 container=${SPAR_C} db=${SPAR_DB} tables=id_fa_mappings"
  echo "[grant][dry-run] 4/4 container=${BRIDGE_C} db=${BRIDGE_DB} tables=disbursement_envelopes,envelope_batch_status_for_cash"
  echo "[grant][dry-run] No changes executed."
  exit 0
fi

run_sql() {
  local container="$1"
  local db="$2"
  local sql="$3"
  export RO_USER RO_PASS
  TARGET_DB="$db" docker exec -i -e RO_USER -e RO_PASS -e TARGET_DB "$container" \
    sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<< "$sql"
}

SUCCEEDED=()
fail_at() {
  local label="$1"
  echo "[grant] FAILED at ${label}." >&2
  if [[ ${#SUCCEEDED[@]} -gt 0 ]]; then
    echo "[grant] Already succeeded: ${SUCCEEDED[*]}" >&2
  else
    echo "[grant] Already succeeded: (none)" >&2
  fi
  exit 1
}

echo "[grant] 1/4 Refugee-Registry (${REG_C} -> ${REG_DB})..."
if ! run_sql "$REG_C" "$REG_DB" "
\\set ro_user \`printenv RO_USER\`
\\set ro_pass \`printenv RO_PASS\`
\\set db_name \`printenv TARGET_DB\`
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass')
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass') \\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'ro_user') \\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \\gexec
SELECT format('GRANT SELECT ON TABLE g2p_register_refugees, g2p_register_specific_needs TO %I', :'ro_user') \\gexec
"; then
  fail_at "1/4 Refugee-Registry (${REG_C})"
fi
SUCCEEDED+=("1/4:${REG_C}")

echo "[grant] 2/4 Refugee-PBMS (${PBMS_C} -> ${PBMS_DB}, ${BGTASK_DB})..."
if ! run_sql "$PBMS_C" "$PBMS_DB" "
\\set ro_user \`printenv RO_USER\`
\\set ro_pass \`printenv RO_PASS\`
\\set db_name \`printenv TARGET_DB\`
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass')
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass') \\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'ro_user') \\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \\gexec
SELECT format('GRANT SELECT ON TABLE g2p_program_definition, g2p_enrollment_cycle, g2p_disbursement_cycle, g2p_beneficiary_list TO %I', :'ro_user') \\gexec
" || ! run_sql "$PBMS_C" "$BGTASK_DB" "
\\set ro_user \`printenv RO_USER\`
\\set db_name \`printenv TARGET_DB\`
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'ro_user') \\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \\gexec
SELECT format('GRANT SELECT ON TABLE disbursement_envelope, disbursement_batch, beneficiary_list_details TO %I', :'ro_user') \\gexec
"; then
  fail_at "2/4 Refugee-PBMS (${PBMS_C})"
fi
SUCCEEDED+=("2/4:${PBMS_C}")

echo "[grant] 3/4 Refugee-SPAR (${SPAR_C} -> ${SPAR_DB})..."
if ! run_sql "$SPAR_C" "$SPAR_DB" "
\\set ro_user \`printenv RO_USER\`
\\set ro_pass \`printenv RO_PASS\`
\\set db_name \`printenv TARGET_DB\`
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass')
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass') \\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'ro_user') \\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \\gexec
SELECT format('GRANT SELECT ON TABLE id_fa_mappings TO %I', :'ro_user') \\gexec
"; then
  fail_at "3/4 Refugee-SPAR (${SPAR_C})"
fi
SUCCEEDED+=("3/4:${SPAR_C}")

echo "[grant] 4/4 Refugee-G2P-Bridge (${BRIDGE_C} -> ${BRIDGE_DB})..."
if ! run_sql "$BRIDGE_C" "$BRIDGE_DB" "
\\set ro_user \`printenv RO_USER\`
\\set ro_pass \`printenv RO_PASS\`
\\set db_name \`printenv TARGET_DB\`
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass')
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \\gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'ro_user', :'ro_pass') \\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db_name', :'ro_user') \\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \\gexec
SELECT format('GRANT SELECT ON TABLE disbursement_envelopes, envelope_batch_status_for_cash TO %I', :'ro_user') \\gexec
"; then
  fail_at "4/4 Refugee-G2P-Bridge (${BRIDGE_C})"
fi
SUCCEEDED+=("4/4:${BRIDGE_C}")

echo "[grant] Read-only role '${RO_USER}' granted across all 4 Postgres instances."
