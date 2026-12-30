#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  ./scripts/init-env.sh
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

echo "[up] Building and starting Refugee-Dashboard (${COMPOSE_PROJECT_NAME:-refugee-dashboard})..."
docker compose up -d --build --wait

resolve_pg() {
  docker ps --filter "label=com.docker.compose.project=$1" --filter "label=com.docker.compose.service=postgres" --format '{{.Names}}' | head -n 1
}

REG_C="${REGISTRY_PG_CONTAINER:-$(resolve_pg "${REGISTRY_COMPOSE_PROJECT:-refugee-registry}")}"
PBMS_C="${PBMS_PG_CONTAINER:-$(resolve_pg "${PBMS_COMPOSE_PROJECT:-refugee-pbms}")}"
SPAR_C="${SPAR_PG_CONTAINER:-$(resolve_pg "${SPAR_COMPOSE_PROJECT:-refugee-spar}")}"
BRIDGE_C="${BRIDGE_PG_CONTAINER:-$(resolve_pg "${BRIDGE_COMPOSE_PROJECT:-refugee-g2p-bridge}")}"
RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
RO_PASS="${DASHBOARD_RO_PASSWORD:?DASHBOARD_RO_PASSWORD is required in .env}"

if [[ -n "$REG_C" && -n "$PBMS_C" && -n "$SPAR_C" && -n "$BRIDGE_C" ]]; then
  echo "[up] Applying read-only ${RO_USER} grants across upstream databases..."
  grant_role_and_usage() {
    local ctr="$1" db="$2" tables="$3"
    docker exec -i -e RO_USER="$RO_USER" -e RO_PASS="$RO_PASS" -e TARGET_DB="$db" "$ctr" \
      sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<SQL >/dev/null
\set ro_user \`printenv RO_USER\`
\set ro_pass \`printenv RO_PASS\`
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'ro_user', :'ro_pass')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'ro_user') \gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'ro_user', :'ro_pass') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'TARGET_DB', :'ro_user') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'ro_user') \gexec
SELECT format('GRANT SELECT ON TABLE ${tables} TO %I', :'ro_user') \gexec
SQL
  }

  grant_role_and_usage "$REG_C" "${REGISTRY_DB_NAME:-refugee_registry_db}" "g2p_register_refugees, g2p_register_specific_needs, ref_settlement_location"
  grant_role_and_usage "$PBMS_C" "${PBMS_DB_NAME:-pbmsdb}" "g2p_program_definition, g2p_enrollment_cycle, g2p_disbursement_cycle, g2p_beneficiary_list"
  grant_role_and_usage "$PBMS_C" "${BGTASK_DB_NAME:-bgtaskdb}" "disbursement_envelope, disbursement_batch, beneficiary_list_details"
  grant_role_and_usage "$SPAR_C" "${SPAR_DB_NAME:-spardb}" "id_fa_mappings"
  grant_role_and_usage "$BRIDGE_C" "${BRIDGE_DB_NAME:-g2pbridgedb}" "disbursement_envelopes, envelope_batch_status_for_cash, disbursements, disbursement_batch_control, disbursement_resolution_financial_address, disbursement_recons, disbursement_error_recons, delivery_confirmations_summary, disbursement_batch_control_geo, envelope_control"
  grant_role_and_usage "$BRIDGE_C" "${EXAMPLEBANK_DB_NAME:-examplebankdb}" "accounting_logs"

  docker exec -i -e RO_USER="$RO_USER" -e TARGET_DB="${BRIDGE_DB_NAME:-g2pbridgedb}" "$BRIDGE_C" \
    sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d "$TARGET_DB"' <<'SQL' >/dev/null
\set ro_user `printenv RO_USER`
SELECT format('GRANT SELECT (id, disbursement_id, disbursement_cycle_id, disbursement_envelope_id, disbursement_batch_control_id, disbursement_batch_control_geo_id, beneficiary_id, administrative_zone_id_large, administrative_zone_mnemonic_large, administrative_zone_id_small, administrative_zone_mnemonic_small, warehouse_id, warehouse_mnemonic, agency_id, agency_mnemonic, beneficiary_notification_status, beneficiary_notification_attempts, created_at, updated_at) ON TABLE disbursement_resolution_geo_address TO %I', :'ro_user') \gexec
SELECT format('GRANT SELECT (id, notification_type, sent_at, processed_at, error_message, created_at) ON TABLE notification_logs TO %I', :'ro_user') \gexec
SQL
fi

echo "[up] Refugee-Dashboard is ready:"
echo "  Refugee Registry Dashboard: http://127.0.0.1:${REGISTRY_DASHBOARD_PORT:-8481}"
echo "  PBMS Programme Dashboard:   http://127.0.0.1:${PBMS_DASHBOARD_PORT:-8482}"
echo "  Aggregate API:              http://127.0.0.1:${DASHBOARD_API_PORT:-8480}/ping"
