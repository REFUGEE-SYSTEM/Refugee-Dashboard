#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  cat <<'EOF'
Usage: ./scripts/init-env.sh [--force]

Creates .env from .env.example with a generated random password for dashboard_ro.
  --force   Overwrite an existing .env file.
EOF
  exit 0
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

FORCE=false
if [[ "${1:-}" == "--force" ]]; then
  FORCE=true
fi

if [[ ! -f .env || "$FORCE" == "true" ]]; then
  cp .env.example .env
  python3 - <<'PY'
import secrets
from pathlib import Path

env_path = Path(".env")
out = []
for line in env_path.read_text(encoding="utf-8").splitlines():
    if line.startswith("DASHBOARD_RO_PASSWORD=CHANGE_ME"):
        out.append(f"DASHBOARD_RO_PASSWORD={secrets.token_hex(24)}")
    else:
        out.append(line)
env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
PY
  echo "[init-env] Generated .env with random dashboard_ro password."
else
  echo "[init-env] .env already exists (pass --force to regenerate)."
fi
