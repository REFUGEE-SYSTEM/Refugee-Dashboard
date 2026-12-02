# Phase 0 Read-Only Analysis: `feature/dashboard-v6`

Branch: `feature/dashboard-v6` (branched from `feature/dashboard-v5-fixes` at `c7ec09e`).

## 1. Code Map & Shared Shell Extraction Plan

| Stage | Scope | Files Touched |
|---|---|---|
| **Stage A** | Registry renames + 2 defects + zrender collision check | `ui/index.html`, `ui/src/components/OverviewDashboard.jsx`, `ui/src/styles/overview.css`, `scripts/cdp_v5_fixes_check.py`, `api/tests/test_ui_assets.py`, `README.md` |
| **Stage B** | Shared dashboard shell (zero visual change to Registry) | `ui/src/components/shared/{DashboardShell,DashboardHeader,DashboardSidebar,KpiCard,ChartPanel,ExpandedWindow,MiniRing,ExpandBtn}.jsx`, `ui/src/utils/{formatters,echartsTheme,textFit}.js`, `ui/src/config/{dashboards,paletteTokens}.js`, `ui/src/components/OverviewDashboard.jsx`, `ui/src/styles/overview.css`, `api/tests/test_ui_assets.py` |
| **Stage C** | PBMS dashboard on shared shell + remove `html2canvas`/export | `ui/package.json`, `ui/src/App.jsx`, `ui/src/components/PbmsDashboard.jsx`, `ui/src/config/labels.js`, `api/app/main.py`, `api/app/queries.py`, `api/tests/{test_api_queries,test_ui_assets}.py` |
| **Stage D** | New G2P Bridge dashboard (`mode=bridge`, port `8483`) | `api/app/config.py`, `api/app/main.py`, `api/app/queries.py`, `ui/src/App.jsx`, `ui/src/components/BridgeDashboard.jsx`, `ui/src/config/labels.js`, `docker-compose.yml`, `.env.example`, `scripts/grant-bridge-readonly.sh`, `scripts/smoke-test.sh`, `docs/*` |

**Extraction Strategy (Stage B)**:
- Preserve all `.ov-*` CSS class names and grid geometry in `ui/src/styles/overview.css` and `ui/src/styles/palette.css` so the Registry page renders pixel-identically (except Stage A's 3 intentional fixes).
- Move `MiniRing`, `ExpandBtn`, `DashboardHeader`, `DashboardSidebar`, `KpiCard`, `ChartPanel`, `ExpandedWindow`, and `DashboardShell` into `ui/src/components/shared/`.
- Centralize `fmtCell`, `fmtPct`, `pctNum`, `isSmallGroup`, `buildQuery`, `formatDurationSeconds` in `ui/src/utils/formatters.js` and ECharts theme/zrender helpers in `ui/src/utils/echartsTheme.js`.

---

## 2. PBMS (Stage C): Live Endpoints, SQL & Panel Table

### Live API & DB Numbers (`pbmsdb`, `bgtaskdb`, `spardb`, `g2pbridgedb`)
- `Programmes`: **3** (`Emergency Cash Assistance`, `Disability Program`, `Refugee Cash Program`)
- `Disbursement cycles`: **10** (1 Disability Program, 1 Emergency Cash Assistance, 8 Refugee Cash Program)
- `Distinct people entitled`: **38**
- `Total fund (UGX)`: **4,250.0** (all 8 `bgtaskdb.disbursement_envelope` rows have `benefit_type = 'CASH_DIGITAL'`, `measurement_unit = 'UGX'`; 0 `COMMODITY` rows currently)
- `Funds blocked (UGX)`: **4,250.0** (`100.0%` of total fund)
- `Active SPAR mappings`: **43**
- `Status donut` (`g2p_beneficiary_list`): `enrolment:complete` (12), `env:complete / batch:complete` (8), `enrolment:failed` (2), `env:failed / batch:not_applicable` (1), `env:pending / batch:not_applicable` (1)

### Stage C Panel Assignment (7 Distinct Chart Types, Cash vs In-Kind Separated)
| Slot | Panel Title | Chart Type | Data Source / Endpoint | New Aggregate Needed? |
|---|---|---|---|---|
| Row 1 Col 1 | **Cycle Breakdown** | **Grouped columns** (`C1`..`C8` short x-labels, full name in tooltip) | `/api/pbms/charts/cycle-breakdown` | Add `benefit_type` & `measurement_unit` |
| Row 1 Col 2 | **Envelope & Batch Status** | **Ring gauge** (completion % centre + status pills) | `/api/pbms/charts/status-donut` | No (readable labels via `labels.js`) |
| Row 1 Col 3 | **Entitlement Bands (UGX)** | **Smooth area** (`0`, `1-49`, `50`, `51-99`, `100+`) | `/api/pbms/charts/entitlement-bands` | Cash-only filter (`CASH_DIGITAL` / `UGX`) |
| Row 2 Col 1 | **Funds by Programme** | **Thin progress bars** (blocked vs total fund per programme) | `/api/pbms/charts/top-programmes` | Add `blocked_fund_ugx` + `commodity_qty` |
| Row 2 Col 2 | **Approval & List Stage** | **Small rings** (stage/approval breakdown) | `/api/pbms/charts/stage-summary` (new) | Yes: `list_stage` × `workflow_approval_status` |
| Row 2 Col 3 | **Daily Disbursement Trend** | **Stacked columns / line** (daily vs cumulative UGX) | `/api/pbms/charts/trend` | Cash-only filter |
| Tall Right (29%) | **Disbursement Cycles** | **Ranked list + mini progress bars** (declared, entitled, fund, status chip) | `/api/pbms/charts/cycle-breakdown` | Already has `declared`, `entitled`, `total_fund` |

**Cash vs In-Kind Rule**: Cash programmes (`CASH_DIGITAL`, `UGX`) are summed into UGX KPIs/charts; any `COMMODITY` cycles are excluded from UGX totals and surfaced with their unit quantities separately.

---

## 3. Bridge (Stage D): Read-Only Privileges, SQL & Envelope Comparison

### Read-Only Role (`dashboard_ro`) Privilege Check
- **`g2pbridgedb`**:
  - `disbursement_envelopes`: **SELECT=True**
  - `envelope_batch_status_for_cash`: **SELECT=True**
  - `disbursements`, `disbursement_batch_control`, `disbursement_resolution_financial_address`, `disbursement_recons`, `disbursement_error_recons`: **NOT readable by `dashboard_ro`** (need `GRANT SELECT` via `scripts/grant-bridge-readonly.sh`).
- **`examplebankdb`**:
  - `accounting_logs`: **NOT readable by `dashboard_ro`** (need `GRANT CONNECT` + `GRANT USAGE` + `GRANT SELECT` via `scripts/grant-bridge-readonly.sh`).

### Live Envelope Source Comparison (`g2pbridgedb.disbursement_envelopes`)
| Envelope Source | Envelopes | Declared Disb. | Shipped | Reconciled | Reversed | Declared Amount (UGX) |
|---|---:|---:|---:|---:|---:|---:|
| **PBMS programme cycles** (`Refugee Cash Program`) — **DEFAULT** | 8 | 149 | 63 | 102 | 0 | 4,250 |
| **Test envelopes** (`smoke-env-*`, `UG_REF_CBI`) | 2 | 6 | 3 | 3 | 0 | 600,000 |
| **All** | 10 | 155 | 66 | 105 | 0 | 604,250 |

*Note*: Reconciled (102) exceeds Shipped (63) because zero-amount disbursements are reconciled without being shipped to the bank.

### Stage D Panel Assignment (7 Distinct Chart Types, Cash-Only)
| Slot | Panel Title | Chart Type | Source SQL / Dataset |
|---|---|---|---|
| Row 1 Col 1 | **Payment Stage** | **Ring gauge** (reconciled % + stage pills) | `v_bridge_disbursements_agg` |
| Row 1 Col 2 | **Disbursed per Day** | **Smooth area** (daily UGX) | `v_bridge_disbursements_agg` |
| Row 1 Col 3 | **Reconciliation Errors** | **Thin progress bars** (`No reconciliation errors` empty state) | `v_bridge_recon_errors_agg` |
| Row 2 Col 1 | **Bank Ledger (Debits vs Credits)** | **Stacked columns** (tx count & amount) | `v_example_bank_logs_agg` |
| Row 2 Col 2 | **Funds Status per Envelope** | **Small rings** (Available, Blocked) | `v_bridge_envelope_funnel` |
| Row 2 Col 3 | **Envelopes Overview** | **Compact table + mini progress bars** (date, programme, reconciled/declared) | `v_bridge_envelope_funnel` |
| Tall Right (29%) | **Payment Funnel** | **Funnel chart** (Declared → Received → Address resolved → Funds checked → Funds blocked → Shipped → Reconciled → Reversed) | `v_bridge_envelope_funnel` |

---

## 4. ASCII Wireframes & Port Selection

Free port check (`ss -ltn`): `8480` (API), `8481` (Registry UI), `8482` (PBMS UI) are in use; **`8483` is free** and assigned to `dashboard-bridge-ui` (`127.0.0.1:8483:8080`).

### Desktop `1848×930` / `1440×800` (Rail `64px` | Pinned `280px`)
```text
+------+-----------------------------------------------------------------------+
| Rail | Header (68-74px): Title + Subtitle + Waving Uganda Flag Ribbon         |
| 64px |-----------------------------------------------------------------------|
|  or  | [black | gold | red] 4px stripe                                       |
| Pinned-----------------------------------------------------------------------|
| 280px| KPI 1   | KPI 2   | KPI 3   | KPI 4   | KPI 5   | KPI 6               |
|      |-----------------------------------------------------------------------|
|      | Panel 1 (23.7%) | Panel 2 (23.7%) | Panel 3 (23.7%) | Tall Right      |
|      |-----------------+-----------------+-----------------| Panel           |
|      | Panel 4 (23.7%) | Panel 5 (23.7%) | Panel 6 (23.7%) | (~29% width)    |
|      |-----------------------------------------------------------------------|
|      | Footer: Aggregates-only notice · Data as of HH:MM                     |
+------+-----------------------------------------------------------------------+
```
At `1848px`: main area `1784px` (rail) / `1568px` (pinned). At `1440px`: main area `1376px` (rail) / `1160px` (pinned). At `390×844`: sidebar collapses into mobile top bar with expandable `Filters` drawer; KPIs 2-col; panels 1-col with vertical scroll.

---

## 5. Planned Deployment Commands (Do NOT Run Until "apply")
```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose up -d --build --no-deps dashboard-api dashboard-registry-ui dashboard-pbms-ui dashboard-bridge-ui
```
Expected downtime: ~5–15 seconds per recreated service; `dashboard-bridge-ui` is a new container on `127.0.0.1:8483`.
