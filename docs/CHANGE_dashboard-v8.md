# Phase 0 Read-Only Analysis: `feature/dashboard-v8`

Branch: `feature/dashboard-v8` (branched from `feature/dashboard-v7` at `7a4d781`).

---

## 1. Code Map & Deletion Evidence (Call-Graph / Grep)

### Deletions — Stage G (`:8482` Refugee Beneficiaries Dashboard)
| Symbol / File / Endpoint | Call-Graph Evidence | Action |
|---|---|---|
| `api/app/main.py`: `@app.get("/api/pbms/beneficiaries/list")` (`pbms_beneficiaries_list`) | Only called by `ui/src/components/PbmsDashboard.jsx:182` and `scripts/smoke-test.sh:117,140` | **Delete** |
| `api/app/queries.py`: `mask_functional_id` | Only called by `api/app/main.py:911` (for `pbms_beneficiaries_list`) and `api/tests/test_api_queries.py:198` | **Delete** |
| `api/app/config.py`: `beneficiary_list_enabled` (`BENEFICIARY_LIST_ENABLED`) | Only read in `api/app/main.py:1133,1174` and `api/tests/test_api_queries.py:219` | **Delete** |
| `api/app/main.py`: `journey` field in `pbms_beneficiaries_summary` | Only rendered by `Beneficiary journey` funnel in `PbmsDashboard.jsx` | **Delete** |
| `ui/src/components/PbmsDashboard.jsx`: `Beneficiary journey` funnel, `Beneficiaries` masked list, `selectedPerson` detail modal | Deleted panels & modal | **Delete** |

### Deletions — Stage H (`:8483` Refugee Payments Dashboard)
| Symbol / File / Endpoint | Call-Graph Evidence | Action |
|---|---|---|
| `api/app/main.py`: `@app.get("/api/bridge/charts/funnel")` (`bridge_funnel`) | Only called by `BridgeDashboard.jsx:53` and `scripts/smoke-test.sh:120` | **Delete** |
| `api/app/main.py`: `@app.get("/api/bridge/charts/time-to-pay")` (`bridge_time_to_pay`) | Only called by `BridgeDashboard.jsx:57` and `scripts/smoke-test.sh:127` | **Delete** |
| `api/app/queries.py`: `build_bridge_funnel_sql` | Only called by `api/app/main.py:1289` (`bridge_kpis` — can use simple `COUNT`/`SUM` or keep `build_bridge_funnel_sql`? `bridge_kpis` uses it! Wait: `bridge_kpis` needs `declared_disbursements`, `reconciled_disbursements`, `reversed_disbursements`, `declared_amount`; keep `build_bridge_funnel_sql` or inline KPI SQL — keeping `build_bridge_funnel_sql` as `build_bridge_kpi_totals_sql` or deleting `bridge_funnel` route only). | **Delete `/api/bridge/charts/funnel` & `/api/bridge/charts/time-to-pay` routes** |
| `ui/src/components/BridgeDashboard.jsx`: `Envelope`, `Date from`, `Date to`, `Envelope source` sidebar filters, `Payment Funnel` & `Time to pay` panels | Deleted filters & panels (API query params kept backward-compatible, fixed to `pbms` default server-side) | **Delete from UI** |

---

## 2. Registry Map (`:8481`) vs v7 Beneficiaries Map (`:8482`) & Shared Component Plan

| Aspect | Registry Map (`ui/src/components/UgandaMapCard.jsx`) | v7 Beneficiaries Map (`PbmsDashboard.jsx`) |
|---|---|---|
| GeoJSON asset | `/uganda-districts.geojson` (raw features) | `/uganda-districts.geojson` (`Lake Victoria` filtered out) |
| Name mapping | `displayDistrictName()` (`Madi Okollo` → `Madi-Okollo`) | ECharts `nameMap` (`Kalanga` → `Kalangala`, `Kitagwenga` → `Kitagwenda`, `Rubirzi` → `Rubirizi`, `Madi Okollo` → `Madi-Okollo`) |
| Projection / Layout | `layoutCenter: ["50%", "50%"]`, `layoutSize: "96%"`, `roam: false` | `left: "18%", right: "6%", top: 4, bottom: 4` |
| Styling & Colours | `MAP_NO_RECORDS_COLOR = "#EDF4F6"`, `borderColor: "#ffffff"`, `borderWidth: 1.5`, `HIGHLIGHTED_DISTRICTS` + `MAP_OTHER_STEPS`, `emphasis: #fcdc04` | `visualMap` (`#E2E8F0` → `#065F46`), `borderColor: "#94A3B8"`, `borderWidth: 0.6` |
| Tooltip | Always shown (`0` for empty) | Showed `undefined` on empty districts |
| Click / Zoom | `selectedMode: "single"`, `onSelectDistrict` filter chip | None |

**Shared Component Plan**:
Extract a shared `UgandaDistrictMapCanvas` component (`ui/src/components/shared/UgandaDistrictMapCanvas.jsx`) used by **both** `UgandaMapCard.jsx` (`:8481`) and `PbmsDashboard.jsx` (`:8482`):
- Registers `/uganda-districts.geojson` once (filtering out `"Lake Victoria"`), uses `layoutCenter: ["50%", "50%"]`, `layoutSize: "96%"`, `borderColor: "#ffffff"`, `borderWidth: 1.5`, `MAP_NO_RECORDS_COLOR: "#EDF4F6"`, `ResizeObserver` + `ov:sidebar-settled`, and `prefers-reduced-motion`.
- `:8481` (`UgandaMapCard`) keeps its exact existing `HIGHLIGHTED_DISTRICTS` + `MAP_OTHER_STEPS` colours, legend, header, and filter-chip behaviour (verified with before/after CDP screenshots).
- `:8482` (`BeneficiariesMap`) enables sequential single-hue green scale (`#A7F3D0` → `#065F46`) ONLY on districts with beneficiaries (`silent: true` on 0-count districts so NO hover tooltip and NO pointer cursor), rich tooltip (district, region, beneficiaries, status breakdown, settlements), click-to-zoom computed from the GeoJSON bounding box (`boundingCoords` / `center` + `zoom`), small details card, `"Reset view"` button + `Esc` + re-click reset, Rhino Camp footnote, `"Not recorded"` line, and `(no polygon)` cities in the Expand table only.

---

## 3. In-Kind Distribution Data (G7)
- **Tables & Columns**:
  - `bgtaskdb.disbursement_envelope`: `benefit_program_mnemonic`, `cycle_code_mnemonic`, `benefit_type`, `measurement_unit`, `number_of_beneficiaries`, `total_disbursement_quantity`.
  - `g2pbridgedb.disbursement_envelopes`: `benefit_program_mnemonic`, `cycle_code_mnemonic`, `benefit_code_mnemonic` (item), `benefit_type`, `measurement_unit`, `number_of_disbursements`, `total_disbursement_quantity`.
  - `g2pbridgedb.disbursements` + `disbursement_recons`: `disbursement_quantity` where `COALESCE(r.reversal_found, false) = false` (delivered quantity).
- **Live Values**: All `8` `bgtaskdb` envelopes and `8` PBMS `g2pbridgedb` envelopes have `benefit_type = 'CASH_DIGITAL'` and `measurement_unit = 'UGX'` (`0` live in-kind/commodity cycles → clean empty state `"No in-kind distributions recorded yet"`).
- **Chosen Chart Type**: Horizontal **Lollipop / Dot-and-line** chart (`pictorialBar` / stem `bar` + `scatter` dot) showing entitled vs delivered quantity per item+unit (never mixing different units).

---

## 4. Failure Categories & Historical Check (G6)
Live failed list entries in `pbmsdb.g2p_beneficiary_list` (`5` total list entries):
- `id=1` (`2026-11-26`, `Disability Program` / `Cycle 1`): `REJECTED` + `eligibility_process_status = failed` (connection/password auth)
- `id=2` (`2026-11-26`, `Emergency Cash Assistance` / `Cycle 1`): `eligibility_process_status = failed` (connection/password auth)
- `id=3` (`2026-11-26`, `Disability Program` / `Cycle 2`): `REJECTED`
- `id=6` (`2026-11-27`, `Disability Program` / `Disbursement Cycle 1`): `envelope_creation_status = failed` (request URL)
- `id=8` (`2026-11-27`, `Emergency Cash Assistance` / `Disbursement Cycle 1`): `eligibility_process_status = failed` (other)

**Historical-failure answer**: The 2 `"connection / password authentication failed"` entries (`id=1`, `id=2`) are from **old `2026-11-26` enrollment cycles** (`Disability Program / Cycle 1` and `Emergency Cash Assistance / Cycle 1`). Later `Refugee Cash Program` cycles on `2026-11-27` succeeded.

**Plain-language server classifier** (`classify_list_failure_reason`):
- `"Rejected at approval"`
- `"Temporary system connection problem"`
- `"Eligibility check could not be completed"`
- `"Payment envelope could not be created"`
- `"Other issue (technical)"` (fallback; raw text never sent to browser)

---

## 5. SPAR Database & Resolution Aggregates (H3)
- **Table & Grant**: `spardb.id_fa_mappings` (`dashboard_ro` already has `SELECT` — **no new grant script needed**).
- **Columns used (aggregates only, zero PII)**: `active`, `SPLIT_PART(fa_value, ':', 1)` (address strategy/type), `created_at::date`, `id_value` (in-memory join key only, never returned).
- **Live Aggregates**:
  - Active SPAR mappings: `43` (`100%` active, all created `2026-11-27`, all `account_number` / Bank Account).
  - Mapping coverage in PBMS payment cycles: `23` of `66` entitled beneficiaries (`34.8%`).
  - Address resolution in `g2pbridgedb` (`disbursement_resolution_financial_address`): `102` resolved of `149` disbursements (`68.5%`), `47` unresolved (`31.5%`).

---

## 6. Wireframes & Chart-Type Tables

### Stage G (`:8482` Refugee Beneficiaries Dashboard — 12-col Grid)
```text
Row 1: [ Map: Beneficiaries by district (6 cols) ] [ Status by programme (3) ] [ Paid vs not yet paid (3) ]
Row 2: [ Age & gender profile (4 cols)           ] [ Why rejected/failed (4) ] [ In-kind distribution (4) ]
```
6 distinct chart types: `map`, `bar` (stacked columns), `gauge` (ring), `bar` (mirrored population pyramid), `bar` (thin progress bars), `scatter`+stem (lollipop).

### Stage H (`:8483` Refugee Payments Dashboard — 3×2 Grid)
```text
Row 1: [ Payment stage (radial rings) ] [ Disbursed/day (smooth area + peaks) ] [ Amount by prog/cycle (treemap) ]
Row 2: [ Bank ledger (pictorial bars) ] [ Payments by region/sett (pill knob) ] [ SPAR mapped details (semi-arc) ]
```
6 distinct chart types: `bar` (polar radial rings), `line` (gradient area + peak markers), `treemap`, `pictorialBar` (pyramid/triangle columns), `bar`+`scatter` (pill progress bars with value knobs), `gauge` (semi-circle arc gauges).

---

## 7. Planned Deployment Commands (Do NOT Run Until "apply")
```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose up -d --build --no-deps dashboard-api dashboard-registry-ui dashboard-pbms-ui dashboard-bridge-ui
```
*(Note: `dashboard-registry-ui` is included because of the shared map component extraction; before/after screenshots of `:8481` will prove it is visually and behaviourally identical.)*
Expected downtime: ~5–15 seconds per recreated container.
