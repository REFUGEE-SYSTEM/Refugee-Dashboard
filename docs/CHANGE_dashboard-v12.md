# Phase 0 Read-Only Analysis: `feature/dashboard-v12` (Stage P)

Branch: `feature/dashboard-v12` (branched from deployed `feature/bridge-ledger-layers` at `9d48836`).

---

## 1. Deployed State & Why It Differs from `feature/dashboard-v10`
- **Deployed commit**: `9d48836` (`Vilbert Raj: Bridge Bank Ledger: 2.5D perspective layered area chart by envelope (/api/bridge/charts/ledger-layers)`) on `feature/bridge-ledger-layers`, branched from `feature/dashboard-v11` (`5281466`, `Vilbert Raj: Stage N fix: rename Refugee Bridge Dashboard to G2P Bridge Dashboard`).
- That explains why the live Bridge page has title `"G2P Bridge Dashboard"` and the 2.5D perspective Bank Ledger chart with `"Debits | Credits"` toggle, `"Debits 3,150 = Credits 3,150, balanced"` chip, and per-envelope legend.

---

## 2. P2: Explanation of `3,150` vs `303,150` vs `4,250` (Units & Scope)
All values in `examplebankdb.accounting_logs` (`transaction_currency = 'UGX'`) and `g2pbridgedb.disbursement_envelopes` (`measurement_unit = 'UGX'`) are in **UGX** (not minor units):

| Figure | Source & Scope | Meaning |
|---|---|---|
| **303,150 UGX** (old bars) | `examplebankdb.accounting_logs` unfiltered (`66` DEBIT rows, `66` CREDIT rows) | Included `300,000` UGX from non-PBMS test envelope `UG_REF_CBI / Cycle-1` plus `3,150` UGX from PBMS envelopes. |
| **4,250 UGX** (KPI `"Total Cash disbursed (UGX)"`) | `g2pbridgedb.disbursement_envelopes` (`benefit_type = 'CASH_DIGITAL'`, PBMS `Refugee Cash Program` cycles `C1..C8`) | **Declared** cash total across the `8` PBMS cash envelopes (`C1: 500`, `C2: 500`, `C3..C7: 450` each, `C8: 1,000`). |
| **3,150 UGX** (`Bank Ledger` Debits = Credits) | `examplebankdb.accounting_logs` attributed to PBMS cash envelopes via `funds_blocked_reference_number` (`DEBIT`) and `customer_reference_no` (`CREDIT`) | **Posted** bank ledger debits (`3,150` UGX) and credits (`3,150` UGX) for PBMS programme cycles (`C1: 350`, `C2: 350`, `C3..C7: 450` each, `C8: 200`); `1,100` UGX declared is not yet posted to `accounting_logs`. |

The panel uses **UGX** and **PBMS programme cycles (cash-only, test envelopes excluded)**, matching the KPI row scope.

---

## 3. Time Buckets Available Live
- Distinct days in `accounting_logs`: `4` (`2026-11-27`, `2026-11-29`, `2026-11-30`, `2026-12-01`).
- Distinct hours in `accounting_logs`: `9` (`2026-11-27 05:00` to `2026-12-01 09:00`).
- Chosen step: **`hour`** (`>= 6` time points), zero-filled across buckets, smoothed into overlapping semi-transparent humps from a common baseline (`0`).

---

## 4. Colour Pair & Chart Type (`overlap-humps`)
- **Chart-type ID**: `"overlap-humps"` (unique across `:8481`, `:8482`, and `:8483`; distinct from `"Disbursed per Day (UGX)"` `"area-line"` because it plots dual semi-transparent overlapping humps from a common baseline with peak leader-line callouts and no y-axis/gridline clutter).
- **Hue family**: Terracotta Copper (`Debits`: `#C2410C`, contrast `5.18:1`) + Deep Slate (`Credits`: `#334155`, contrast `10.35:1`), luminance difference `0.1014`, deuteranopia linear-RGB distance `0.2316`.

---

## 5. Planned Removals & Deployment Commands
- **Removals**:
  - `ui/src/components/BridgeLedgerLayersCard.jsx` and `ui/src/utils/ledgerProjection.js` and `ui/tests/ledgerProjection.test.mjs` (replaced by `BridgeLedgerHumpsCard.jsx` for `overlap-humps` — no other file imports `BridgeLedgerLayersCard` or `ledgerProjection`).
  - Per-envelope `layers` / `zero_envelopes` from `/api/bridge/charts/ledger-layers` response (keeping `step_unit`, `time_steps`, `debits`, `credits`, `debit_counts`, `credit_counts`, `totals`, `balance`, `small_count_threshold`).
- **Deployment commands** (after `"apply"`):
```bash
docker compose up -d --build --no-deps dashboard-api dashboard-bridge-ui
```
(`dashboard-registry-ui` and `dashboard-pbms-ui` untouched.)
