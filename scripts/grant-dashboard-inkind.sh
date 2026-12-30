#!/usr/bin/env bash
set -euo pipefail
set +x

DRY_RUN=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --help|-h)
      cat <<'EOF'
Usage: ./scripts/grant-dashboard-inkind.sh [--dry-run]

Grants least-privilege read-only SELECT access on the Bridge in-kind tables
to the dashboard role (dashboard_ro). Explicitly excludes personal columns
(beneficiary_name, beneficiary_phone, beneficiary_email, recipient, payload).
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
  echo "[grant-inkind] .env not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
if [[ ! "$RO_USER" =~ ^[a-z_][a-z0-9_]*$ ]]; then
  echo "[grant-inkind] Invalid DASHBOARD_RO_USER identifier." >&2
  exit 1
fi

BRIDGE_PROJ="${BRIDGE_COMPOSE_PROJECT:-refugee-g2p-bridge}"
BRIDGE_C="${BRIDGE_PG_CONTAINER:-$(docker ps --filter "label=com.docker.compose.project=${BRIDGE_PROJ}" --filter "label=com.docker.compose.service=postgres" --format '{{.Names}}' | head -n 1)}"
BRIDGE_C="${BRIDGE_C:-${BRIDGE_PROJ}-postgres-1}"
BRIDGE_DB="${BRIDGE_DB_NAME:-g2pbridgedb}"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[grant-inkind][dry-run] Role: ${RO_USER}"
  echo "[grant-inkind][dry-run] container=${BRIDGE_C} db=${BRIDGE_DB}"
  echo "[grant-inkind][dry-run] - SELECT ON TABLE disbursement_batch_control_geo, envelope_control"
  echo "[grant-inkind][dry-run] - Column SELECT ON disbursement_resolution_geo_address (excluding beneficiary_name, beneficiary_phone, beneficiary_email)"
  echo "[grant-inkind][dry-run] - Column SELECT ON notification_logs (excluding recipient, payload)"
  exit 0
fi

export RO_USER TARGET_DB="$BRIDGE_DB"
docker exec -i -e RO_USER -e TARGET_DB "$BRIDGE_C" \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-bridgeuser}" -d "$TARGET_DB"' << 'SQL'
\set ro_user `printenv RO_USER`
SELECT format('GRANT SELECT ON TABLE disbursement_batch_control_geo, envelope_control TO %I', :'ro_user') \gexec
SELECT format(
  'GRANT SELECT (id, disbursement_id, disbursement_cycle_id, disbursement_envelope_id, disbursement_batch_control_id, disbursement_batch_control_geo_id, beneficiary_id, administrative_zone_id_large, administrative_zone_mnemonic_large, administrative_zone_id_small, administrative_zone_mnemonic_small, warehouse_id, warehouse_mnemonic, agency_id, agency_mnemonic, beneficiary_notification_status, beneficiary_notification_attempts, created_at, updated_at) ON TABLE disbursement_resolution_geo_address TO %I',
  :'ro_user'
) \gexec
SELECT format(
  'GRANT SELECT (id, notification_type, sent_at, processed_at, error_message, created_at) ON TABLE notification_logs TO %I',
  :'ro_user'
) \gexec
SQL

echo "[grant-inkind] Granted in-kind read-only access on ${BRIDGE_DB} to ${RO_USER}."
