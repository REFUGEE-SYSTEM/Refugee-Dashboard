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

API_PORT="${API_PORT:-${DASHBOARD_API_PORT:-8480}}"
REG_PORT="${REG_PORT:-${REGISTRY_DASHBOARD_PORT:-8481}}"
PBMS_PORT="${PBMS_PORT:-${PBMS_DASHBOARD_PORT:-8482}}"
BRIDGE_PORT="${BRIDGE_PORT:-${BRIDGE_DASHBOARD_PORT:-8483}}"

FAIL=0
pass() { printf '[PASS] %s\n' "$1"; }
fail() { printf '[FAIL] %s\n' "$1" >&2; FAIL=1; }

# 1. Verify ports are bound to 127.0.0.1 only (ss on Linux, lsof on macOS, else skip with warning)
if command -v ss >/dev/null 2>&1; then
  ss_out="$(ss -ltn)"
  for p in "$API_PORT" "$REG_PORT" "$PBMS_PORT" "$BRIDGE_PORT"; do
    if grep -qE "127\.0\.0\.1:${p}\b" <<<"$ss_out" && ! grep -qE "(0\.0\.0\.0|\*|\[::\]):${p}\b" <<<"$ss_out"; then
      pass "Port ${p} bound to 127.0.0.1 only"
    else
      fail "Port ${p} is not bound exclusively to 127.0.0.1"
    fi
  done
elif command -v lsof >/dev/null 2>&1; then
  for p in "$API_PORT" "$REG_PORT" "$PBMS_PORT" "$BRIDGE_PORT"; do
    lsof_out="$(lsof -nP -iTCP:"${p}" -sTCP:LISTEN 2>/dev/null || true)"
    if grep -qE "127\.0\.0\.1:${p}\b" <<<"$lsof_out" && ! grep -qE "(\*|\[::\]):${p}\b" <<<"$lsof_out"; then
      pass "Port ${p} bound to 127.0.0.1 only"
    else
      fail "Port ${p} is not bound exclusively to 127.0.0.1"
    fi
  done
else
  printf '[WARN] Neither ss nor lsof available; skipping 127.0.0.1 bind check\n'
fi

# 2. Verify all three UIs and config.json
for pair in "Registry:${REG_PORT}:registry" "PBMS:${PBMS_PORT}:pbms" "Bridge:${BRIDGE_PORT}:bridge"; do
  IFS=: read -r name port expected_mode <<< "$pair"
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${port}/")"
  [[ "$code" == "200" ]] && pass "${name} UI / -> HTTP 200 (:${port})" || fail "${name} UI / -> HTTP ${code}"
  cfg="$(curl -s "http://127.0.0.1:${port}/config.json")"
  echo "$cfg" | grep -q "\"mode\":\"${expected_mode}\"" && pass "${name} UI config.json mode=${expected_mode}" || fail "${name} UI config.json unexpected: ${cfg}"
  logo_meta="$(curl -s -o /dev/null -w '%{http_code}:%{content_type}:%{size_download}' "http://127.0.0.1:${port}/uganda-flag.png")"
  IFS=: read -r lcode ltype lsize <<< "$logo_meta"
  if [[ "$lcode" == "200" && "$ltype" == image/png* && "${lsize:-0}" -gt 1000 && "${lsize:-0}" -lt 25600 ]]; then
    pass "${name} UI /uganda-flag.png -> HTTP 200 (${ltype}, ${lsize} bytes)"
  else
    fail "${name} UI /uganda-flag.png unexpected: ${logo_meta}"
  fi
  old_meta="$(curl -s -o /dev/null -w '%{http_code}:%{content_type}' "http://127.0.0.1:${port}/uganda-flag-banner.png")"
  if [[ "$old_meta" == 200:image/* ]]; then
    fail "${name} UI still serves old /uganda-flag-banner.png (${old_meta})"
  else
    pass "${name} UI old /uganda-flag-banner.png not served as image (${old_meta})"
  fi
done

# 2b. Verify /overview redirects (301/302) to /, ribbon PNG, and Uganda GeoJSON on Registry UI
ov_code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${REG_PORT}/overview")"
[[ "$ov_code" == "301" || "$ov_code" == "302" ]] && pass "Overview /overview -> HTTP ${ov_code} redirect to /" || fail "Overview /overview expected 301/302 redirect, got HTTP ${ov_code}"
ov_banner="$(curl -s -o /dev/null -w '%{http_code}:%{content_type}:%{size_download}' "http://127.0.0.1:${REG_PORT}/uganda-flag-ribbon.png")"
IFS=: read -r bcode btype bsize <<< "$ov_banner"
if [[ "$bcode" == "200" && "$btype" == image/png* && "${bsize:-0}" -lt 61440 ]]; then
  pass "Overview /uganda-flag-ribbon.png -> HTTP 200 (${btype}, ${bsize} bytes)"
else
  fail "Overview /uganda-flag-ribbon.png unexpected: ${ov_banner}"
fi
ov_geo="$(curl -s -o /dev/null -w '%{http_code}:%{content_type}:%{size_download}' "http://127.0.0.1:${REG_PORT}/uganda-districts.geojson")"
IFS=: read -r gcode gtype gsize <<< "$ov_geo"
if [[ "$gcode" == "200" && ( "$gtype" == *json* || "$gtype" == *geo+json* ) && "${gsize:-0}" -lt 307200 ]]; then
  pass "Overview /uganda-districts.geojson -> HTTP 200 (${gtype}, ${gsize} bytes)"
else
  fail "Overview /uganda-districts.geojson unexpected: ${ov_geo}"
fi

# 3. Verify API /ping + all aggregate endpoints & zero PII keys
python3 - "$API_PORT" <<'PY'
import json, sys, urllib.request

port = sys.argv[1]
base = f"http://127.0.0.1:{port}"
pii_keys = {
    "given_name", "first_name", "middle_name", "last_name", "record_name",
    "functional_record_id", "internal_record_id", "foundational_id",
    "record_image_document_id", "consent_document_id", "household_phone",
    "household_address", "beneficiary_id", "disbursement_id", "registrant_id",
    "bank_account", "bank_account_number", "financial_address", "fa_value",
}

def check_no_pii(obj, path=""):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in pii_keys:
                raise AssertionError(f"Forbidden PII key {k!r} at {path}")
            check_no_pii(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for idx, v in enumerate(obj):
            check_no_pii(v, f"{path}[{idx}]")

endpoints = [
    "/ping",
    "/api/registry/filters",
    "/api/registry/kpis",
    "/api/registry/charts/legal-status",
    "/api/registry/charts/age-bands",
    "/api/registry/charts/gender",
    "/api/registry/charts/top-countries",
    "/api/registry/charts/districts",
    "/api/registry/charts/composition",
    "/api/pbms/filters",
    "/api/pbms/kpis",
    "/api/pbms/charts/cycle-breakdown",
    "/api/pbms/charts/status-donut",
    "/api/pbms/charts/entitlement-bands",
    "/api/pbms/charts/top-programmes",
    "/api/pbms/charts/stage-summary",
    "/api/pbms/charts/trend",
    "/api/pbms/beneficiaries/filters",
    "/api/pbms/beneficiaries/summary",
    "/api/bridge/filters",
    "/api/bridge/kpis",
    "/api/bridge/charts/payment-stage",
    "/api/bridge/charts/daily-disbursed",
    "/api/bridge/charts/recon-errors",
    "/api/bridge/charts/ledger-layers",
    "/api/bridge/charts/envelopes-overview",
    "/api/bridge/charts/programme-cycle",
    "/api/bridge/charts/spar-details",
    "/api/bridge/charts/by-region",
]
import re
uuid_re = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
for ep in endpoints:
    with urllib.request.urlopen(f"{base}{ep}", timeout=10) as r:
        assert r.status == 200, f"{ep} -> {r.status}"
        raw_text = r.read().decode()
        data = json.loads(raw_text)
        check_no_pii(data, ep)
        if ep == "/api/registry/kpis":
            assert "small_count_threshold" in data, "missing small_count_threshold in /api/registry/kpis"
        if ep == "/api/pbms/beneficiaries/summary":
            for tok in ("172.", "5535", "pbms_reader", "psycopg", "Traceback", "NoneType", "password", "RF-DEMO"):
                assert tok.lower() not in raw_text.lower(), f"Forbidden token {tok} in {ep}"
            assert not uuid_re.search(raw_text), f"UUID found in {ep}"
    print(f"[PASS] API {ep} -> HTTP 200 (PII-free JSON)")

for deleted_ep in ("/api/pbms/beneficiaries/list", "/api/bridge/charts/funnel", "/api/bridge/charts/time-to-pay", "/api/bridge/charts/bank-ledger"):
    try:
        urllib.request.urlopen(f"{base}{deleted_ep}", timeout=5)
        raise AssertionError(f"Deleted endpoint {deleted_ep} still returned 200!")
    except urllib.error.HTTPError as he:
        assert he.code == 404, f"Expected 404 for {deleted_ep}, got {he.code}"
        print(f"[PASS] Deleted endpoint {deleted_ep} -> HTTP 404")
PY

# 4. Verify no password leaks in compose logs
if [[ -n "${DASHBOARD_RO_PASSWORD:-}" ]]; then
  if docker compose logs 2>&1 | grep -Fq "${DASHBOARD_RO_PASSWORD}"; then
    fail "Password found in container logs!"
  else
    pass "No password found in container logs"
  fi
fi

if [[ "$FAIL" -ne 0 ]]; then
  echo "[smoke-test] FAILED" >&2
  exit 1
fi
echo "[smoke-test] All checks PASSED."
