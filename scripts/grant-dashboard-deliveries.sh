#!/usr/bin/env bash
set -euo pipefail
set +x

DRY_RUN=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --help|-h)
      cat <<'EOF'
Usage: ./scripts/grant-dashboard-deliveries.sh [--dry-run]

Grants least-privilege read-only SELECT access on public.delivery_confirmations_summary
to the dashboard role (dashboard_ro). Never grants access to public.delivery_confirmations.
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
  echo "[grant-deliveries] Invalid DASHBOARD_RO_USER identifier." >&2
  exit 1
fi

BRIDGE_PROJ="${BRIDGE_COMPOSE_PROJECT:-refugee-g2p-bridge}"
BRIDGE_C="${BRIDGE_PG_CONTAINER:-$(docker ps --filter "label=com.docker.compose.project=${BRIDGE_PROJ}" --filter "label=com.docker.compose.service=postgres" --format '{{.Names}}' | head -n 1)}"
BRIDGE_C="${BRIDGE_C:-${BRIDGE_PROJ}-postgres-1}"
BRIDGE_DB="${BRIDGE_DB_NAME:-g2pbridgedb}"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[grant-deliveries][dry-run] Role: ${RO_USER}"
  echo "[grant-deliveries][dry-run] container=${BRIDGE_C} db=${BRIDGE_DB}"
  echo "[grant-deliveries][dry-run] - GRANT SELECT ON public.delivery_confirmations_summary TO ${RO_USER}"
  exit 0
fi

export RO_USER TARGET_DB="$BRIDGE_DB"
docker exec -i -e RO_USER -e TARGET_DB "$BRIDGE_C" \
  sh -c 'psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-bridgeuser}" -d "$TARGET_DB"' << 'SQL'
\set ro_user `printenv RO_USER`
SELECT format('GRANT SELECT ON public.delivery_confirmations_summary TO %I', :'ro_user') \gexec
SQL

echo "[grant-deliveries] Granted SELECT on public.delivery_confirmations_summary in ${BRIDGE_DB} to ${RO_USER}."
