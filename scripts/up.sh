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

echo "[up] Refugee-Dashboard is ready:"
echo "  Refugee Registry Dashboard: http://127.0.0.1:${REGISTRY_DASHBOARD_PORT:-8481}"
echo "  PBMS Programme Dashboard:   http://127.0.0.1:${PBMS_DASHBOARD_PORT:-8482}"
echo "  Aggregate API:              http://127.0.0.1:${DASHBOARD_API_PORT:-8480}/ping"
