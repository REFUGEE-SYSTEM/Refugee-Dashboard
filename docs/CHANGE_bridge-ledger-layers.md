# Phase 0 Read-Only Analysis: `feature/bridge-ledger-layers`

Branch: `feature/bridge-ledger-layers` (branched from `feature/dashboard-v11` at `5281466`, which is deployed live).
*(Note: No `feature/bridge-ledger-network` branch exists.)*

---

## 1. Attribution of `examplebankdb.accounting_logs` to Bridge Envelopes
Read-only inspection of `examplebankdb` (`accounting_logs`) and `g2pbridgedb` (`disbursement_envelopes`, `envelope_batch_status_for_cash`):
- **`DEBIT` rows (`66` rows, `303,150.0` UGX)**: Every row (`66/66`, `0` unmatched) links via `accounting_logs.corresponding_block_reference_no = envelope_batch_status_for_cash.funds_blocked_reference_number` to a `disbursement_envelopes` row.
- **`CREDIT` rows (`66` rows, `303,150.0` UGX)**: Every row (`66/66`, `0` unmatched) pairs 1-to-1 with a `DEBIT` row via `accounting_logs.customer_reference_no`, attributing 100% of both `DEBIT` and `CREDIT` entries to envelopes.
- **Balance**: `Debits = 303,150.0 UGX`, `Credits = 303,150.0 UGX` overall (`0` imbalance). Under PBMS scope (`BRIDGE_ENVELOPE_SOURCE=pbms`), `Debits = 3,150.0 UGX`, `Credits = 3,150.0 UGX` (`0` imbalance).

---

## 2. Time Steps Available & Chosen Granularity
- **Distinct days** in `accounting_logs`: `4` (`2026-11-27`, `2026-11-29`, `2026-11-30`, `2026-12-01`) — fewer than `6` points.
- **Distinct hours** in `accounting_logs`: `9` (`2026-11-27 04:00`, `05:00`, `07:00`, `11:00`, `12:00`; `2026-11-29 10:00`, `11:00`; `2026-11-30 09:00`; `2026-12-01 09:00`) — `>= 6` time points.
- **Rule**: Use `day` when `distinct_days >= 6`; otherwise use `hour`. On live data, `step_unit = "hour"` (`9` time steps). If `< 3` points even by hour, still draw the chart with muted hint `"Few days of data yet"`.

---

## 3. Scope Comparison (`303,150` vs `4,250` vs `3,150` UGX) & Live Filters
- **Live filters on `:8483`**: `Programme`, `Benefit code`, `Payment status` (`Envelope source` was removed in v8; `BRIDGE_ENVELOPE_SOURCE=pbms` is fixed server-side).
- **Why old `Bank Ledger` showed `303,150` UGX**: `build_bridge_bank_ledger_sql()` queried `examplebankdb.accounting_logs` unfiltered, including `300,000` UGX from test envelope `UG_REF_CBI / Cycle-1` (not a PBMS programme).
- **Why PBMS posted ledger (`3,150` UGX) differs from KPI `Total Cash disbursed (UGX)` (`4,250` UGX)**:
  - `4,250` UGX is the **declared** total across the 8 PBMS `Refugee Cash Program` envelopes (`C1: 500`, `C2: 500`, `C3..C7: 450 each`, `C8: 1,000`).
  - `3,150` UGX is the **posted** amount in `accounting_logs` (`C1: 350`, `C2: 350`, `C3..C7: 450 each`, `C8: 200`); the remaining `1,100` UGX corresponds to disbursements not yet posted to `accounting_logs` (`47` `SENT_TO_BANK` / zero-amount disbursements).
- **Other panels' scope**: All other 5 panels (`Payment status`, `Disbursed per Day`, `Amount by programme & cycle`, `Payments by region & settlement`, `SPAR mapped details`) already use `build_bridge_disb_where(f, pbms_progs)` (PBMS cash-only). Only `bank-ledger` differed.

---

## 4. Live Layer Table (PBMS Cash-Only Scope, Ordered Back-to-Front Descending)
With `8` PBMS cash envelopes, top `5` by total posted amount form individual layers and the remaining `3` merge into `"Other envelopes (3)"`:

| Order (Back→Front) | Layer Label | Posted Debit (UGX) | Posted Credit (UGX) | Colour Token |
|---|---|---:|---:|---|
| 1 (Back, lightest) | `C3 · Refugee Cash Program` | 450 | 450 | `#CFE3E8` |
| 2 | `C4 · Refugee Cash Program` | 450 | 450 | `#9CC6D1` |
| 3 | `C5 · Refugee Cash Program` | 450 | 450 | `#6AA7BB` |
| 4 | `C6 · Refugee Cash Program` | 450 | 450 | `#3F86A3` |
| 5 | `C7 · Refugee Cash Program` | 450 | 450 | `#25688A` |
| 6 (Front, darkest) | `Other envelopes (3)` (`C1: 350`, `C2: 350`, `C8: 200`) | 900 | 900 | `#143F62` |
| **Total** | | **3,150** | **3,150** | Balanced (`0`) |

*(Note: Ordering is strictly by individual envelope total descending before merging, or after merging — wait: `Other envelopes (3)` is always the front-most merged summary layer, or ordered by total; we order top 5 envelopes descending back-to-front and place `Other envelopes (3)` as layer 6 in front!)*

---

## 5. Why `echarts-gl` Is Not Used
- `echarts-gl` is a separate npm dependency (`1.x/2.x` WebGL bundle) not installed in `ui/package.json`.
- Requires WebGL context (flaky in headless Chromium CI without GPU), adds >1 MB bundle weight, and exposes a single WebGL canvas without ECharts `custom` series polygon hit-testing or deterministic 2D oblique projection.
- Using ECharts' built-in `custom` series with a pure 2.5D oblique projection function requires **zero new dependencies**, renders deterministically in `<canvas>`, and supports native per-polygon hover/dimming and body-level tooltips.

---

## 6. Colour Ramp Contrast & Colour-Blind Separation
Sequential blue-teal ramp added to `ui/src/styles/palette.css` & `ui/src/config/paletteTokens.js`:
`["#CFE3E8", "#9CC6D1", "#6AA7BB", "#3F86A3", "#25688A", "#143F62"]`
- **Luminances**: `[0.7403, 0.5206, 0.3429, 0.2075, 0.1213, 0.0459]`
- **Min adjacent luminance step**: `0.0754`
- **Min adjacent deuteranopia Euclidean distance (linear RGB)**: `0.1602`

---

## 7. Sketch & Planned Deployment Commands
- Pillow sketch saved to `~/Downloads/dashboard-review/ledger-layers-sketch.png`.
- ASCII panel layout:
```
+------------------------------------------------------------------+
| Bank Ledger          [Debits | Credits]  [Debits 3,150 = Credits] [Expand] |
| Treasury ledger by envelope (aggregate, cash-only)               |
|  [] C3 · Refugee Cash...                         450 |           |
|  [] C4 · Refugee Cash...                         300 |     /\    |
|  [] ...                                          150 |   /    \  |
|                                                    0 |_/________\|
|        DATE  11-27 04h   11-27 11h   11-29 10h   12-01 09h  UGX  |
+------------------------------------------------------------------+
```
- **Planned deployment** (after `"apply"`):
```bash
docker compose up -d --build --no-deps dashboard-api dashboard-bridge-ui
```
(`dashboard-registry-ui` and `dashboard-pbms-ui` untouched; expected downtime ~`1-2s` during recreate.)
