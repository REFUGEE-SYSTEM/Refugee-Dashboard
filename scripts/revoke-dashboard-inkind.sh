#!/usr/bin/env bash
set -euo pipefail
set +x

DRY_RUN=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --help|-h)
      cat <<'EOF'
Usage: ./scripts/revoke-dashboard-inkind.sh [--dry-run]

Revokes the in-kind Bridge table/column SELECT grants from dashboard_ro.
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
  echo "[revoke-inkind] .env not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

RO_USER="${DASHBOARD_RO_USER:-dashboard_ro}"
if [[ ! "$RO_USER" =~ ^[a-z_][a-z0-9_]*$ ]]; then
  echo "[revoke-inkind] Invalid DASHBOARD_RO_USER identifier." >&2
  exit 1
fi

BRIDGE_C="${BRIDGE_PG_CONTAINER:-refugee-g2p-bridge-postgres-1}"
BRIDGE_DB="${BRIDGE_DB_NAME:-g2pbridgedb}"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[revoke-inkind][dry-run] Role: ${RO_USER} container=${BRIDGE_C} db=${BRIDGE_DB}"
  exit 0
fi

export RO_USER TARGET_DB="$BRIDGE_DB"
docker exec -i -e RO_USER -e TARGET_DB "$BRIDGE_C" \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-bridgeuser}" -d "$TARGET_DB"' << 'SQL'
\set ro_user `printenv RO_USER`
SELECT format('REVOKE SELECT ON TABLE disbursement_batch_control_geo, envelope_control, disbursement_resolution_geo_address, notification_logs FROM %I', :'ro_user') \gexec
SQL

echo "[revoke-inkind] Revoked in-kind read-only access on ${BRIDGE_DB} from ${RO_USER}."
