# Phase 0 Read-Only Analysis: `feature/dashboard-v7`

Branch: `feature/dashboard-v7` (branched from `feature/dashboard-v6` at `4edaf40`).

## 1. Code Map
- **Stage E (Refugee Beneficiaries Dashboard, `:8482`, `dashboard-pbms-ui`)**:
  - Backend: `api/app/config.py` (`BENEFICIARY_LIST_ENABLED=true`), `api/app/location_mapping.py` (add `SETTLEMENT_METADATA` / region-district-settlement lookup + Rhino Camp rule), `api/app/queries.py` (beneficiary journey, region/settlement/age/sex filters), `api/app/main.py` (keep all existing `/api/pbms/*` endpoints working + add `/api/pbms/beneficiaries/summary`, `/api/pbms/beneficiaries/list`, `/api/pbms/beneficiaries/districts`).
  - Frontend: `ui/src/config/dashboards.js` (`Refugee Beneficiaries Dashboard`, subtitle, filters), `ui/src/config/labels.js` (new region/settlement/payment/failure labels), `ui/src/components/PbmsDashboard.jsx` (7 distinct panels + Uganda choropleth map + masked beneficiary list + row detail card), `ui/src/styles/overview.css` (list rows, detail card, population pyramid).
- **Stage F (G2P Bridge Payments Dashboard Upgrade, `:8483`, `dashboard-bridge-ui`)**:
  - Backend: `api/app/queries.py` & `api/app/main.py` (add `/api/bridge/charts/programme-cycle`, `/api/bridge/charts/time-to-pay`, `/api/bridge/charts/by-region` joined in-memory to `g2p_register_refugees.current_region` / `current_settlement`, plus `pending_payments` and `success_rate` in `/api/bridge/kpis`).
  - Frontend: `ui/src/components/BridgeDashboard.jsx` (new KPIs, Treemap `"Amount by programme and cycle"`, `"Time to pay"` histogram, `"Payments by region and settlement"`, unambiguous stage labels, Funnel tall right panel).
- **Grant script**: `scripts/grant-beneficiaries-readonly.sh` (`GRANT SELECT ON TABLE ref_settlement_location TO dashboard_ro`).

---

## 2. Stage E Data, Definitions & Read-Only Privileges

### Definitions & Units
| Term | Unit | Exact Source & Rule | Live Value |
|---|---|---|---|
| **Beneficiary** | Distinct person | Registered refugee (`g2p_register_refugees.internal_record_id`) appearing in at least one `bgtaskdb.beneficiary_list_details.registrant_details[].registrant_id` | **66** (of 101 registered, **65.3%** coverage) |
| **Approved** | Distinct person / List | Person on at least one `g2p_beneficiary_list` with `workflow_approval_status = 'APPROVED'` (list-level panel `"Approval & List Stage"` had `20` APPROVED / `2` PENDING / `2` REJECTED lists) | **66** people (**20** lists) |
| **Pending** | Distinct person / List | Person on at least one list with `workflow_approval_status = 'PENDING'` | **20** people (**2** lists) |
| **Rejected** | Distinct person / List | Person on at least one list with `workflow_approval_status = 'REJECTED'` | **0** people (**2** lists with 0 registrants) |
| **Received payment** | Distinct person | Exact person-level link: `g2p_register_refugees.internal_record_id = bgtaskdb.beneficiary_list_details.registrant_details[].registrant_id = g2pbridgedb.disbursements.beneficiary_id` where `g2pbridgedb.disbursement_recons` exists with `reversal_found = false` | **23** people |
| **Rejected / failed** | List entries | `workflow_approval_status = 'REJECTED'` (`2`), `eligibility_process_status = 'failed'` (`2`), `envelope_creation_status = 'failed'` (`1`) | **5** list failures |

### Real Cross-Database Link Key
- `g2p_register_refugees.internal_record_id` (UUID) === `bgtaskdb.beneficiary_list_details.registrant_details[].registrant_id` === `g2pbridgedb.disbursements.beneficiary_id`.
- Joining happens in-memory inside `dashboard-api`; internal UUIDs and full `functional_record_id` (`RF-DEMO-...`) are **never** returned in any API response. Masked ID format: `RF-••••<last4>`.

### Read-Only Role (`dashboard_ro`) Check
- `refugee_registry_db.g2p_register_refugees`: `SELECT=yes`
- `refugee_registry_db.ref_settlement_location`: **`SELECT=no`** (grant needed via `scripts/grant-beneficiaries-readonly.sh`)
- `pbmsdb.*`, `bgtaskdb.*`, `g2pbridgedb.*`: `SELECT=yes`

---

## 3. Map: GeoJSON vs 146 Districts & Live Beneficiary Counts
- `ui/public/uganda-districts.geojson`: **137** features (`properties.name`).
- Canonical `ref_settlement_location`: **146** districts (Central 27, Eastern 41, Northern 39, Western 39) + 4 settlement rows (3 settlements: Nakivale → Isingiro, Bidi Bidi → Yumbe, Rhino Camp → Madi-Okollo & Terego; Rhino Camp is counted under **Madi-Okollo** only with visible footnote).
- **Must-match districts**: `Isingiro`, `Yumbe`, `Madi-Okollo` (`Madi Okollo` in GeoJSON), `Adjumani`, `Kiryandongo`, `Kampala` — **all 6 match**.
- **In 146 districts but NOT in GeoJSON (13)**: `Arua City`, `Fort Portal City`, `Gulu City`, `Hoima City`, `Jinja City`, `Kalangala`, `Kitagwenda`, `Lira City`, `Masaka City`, `Mbale City`, `Mbarara City`, `Rubirizi`, `Soroti City`.
- **In GeoJSON but NOT in 146 districts (4)**: `Kalanga`, `Kitagwenga`, `Rubirzi` (spelling variants), `Lake Victoria` (water body).
- **Live beneficiary counts by settlement (`66` total)**: Nakivale (`Isingiro`) `13`, Rhino Camp (`Madi-Okollo`) `12`, Bidi Bidi (`Yumbe`) `11`, Adjumani `10`, Kiryandongo `5`, Not recorded `5`, Kampala `2`, Mbale `2`, Hoima `1`, Kyegegwa `1`, Mukono `1`, Jinja `1`, Bududa `1`, Arua City `1` (unmatched city, listed in Expand table).

---

## 4. Stage F Data & Chart-Type Tables

### Stage E (`:8482` Refugee Beneficiaries Dashboard) — 7 Distinct Chart Types
| Slot | Panel | Chart Type |
|---|---|---|
| Row 1 Col 1 | **Beneficiary journey** | Funnel (`type: "funnel"`) |
| Row 1 Col 2 | **Status by programme** | Stacked columns (`type: "bar"`, `stack: "status"`) |
| Row 1 Col 3 | **Paid vs not yet paid** | Ring gauge (`type: "gauge"`) + pills |
| Row 2 Col 1 | **Who is covered** | Mirrored horizontal bars / population pyramid (`type: "bar"`, `stack: "pop"`) |
| Row 2 Col 2 | **Beneficiaries by district** | Choropleth map (`type: "map"`, `uganda-districts`) |
| Row 2 Col 3 | **Why rejected or failed** | Thin progress bars (`showBackground: true`) |
| Tall Right (29%) | **Beneficiaries** | Searchable compact list + row detail modal |

### Stage F (`:8483` Refugee Payments Dashboard) — 7 Distinct Chart Types
| Slot | Panel | Chart Type |
|---|---|---|
| Row 1 Col 1 | **Payment Stage** | Ring gauge (`type: "gauge"`) + unambiguous current-stage pills |
| Row 1 Col 2 | **Disbursed per Day (UGX)** | Smooth area (`type: "line"`, `areaStyle`) |
| Row 1 Col 3 | **Amount by programme & cycle** | Treemap (`type: "treemap"`) |
| Row 2 Col 1 | **Time to pay** | Histogram bars (`type: "bar"`, `<1 min`, `1-5 min`, `5-30 min`, `>30 min`) |
| Row 2 Col 2 | **Bank Ledger (Debits vs Credits)** | Stacked columns (`type: "bar"`, `stack: "ledger"`) |
| Row 2 Col 3 | **Payments by region & settlement** | Thin progress bars (`showBackground: true`) |
| Tall Right (29%) | **Payment Funnel** | Funnel (`type: "funnel"`) |

Live Stage F Time-to-pay (`102` reconciled in PBMS cycles): `<1 min`: `39` (avg `54.4 s`), `1-5 min`: `63` (avg `64.1 s`).
Live Stage F Payments by region/settlement: Northern (`BIDI_BIDI` `31` / `1,150 UGX`, `RHINO_CAMP` `31` / `950 UGX`, `ADJUMANI` `18` / `700 UGX`, `ARUA_CITY` `1` / `50 UGX`), Western (`NAKIVALE` `25` / `500 UGX`, `KIRYANDONGO` `11` / `200 UGX`, `HOIMA` `1` / `50 UGX`, `KYEGEGWA` `1` / `50 UGX`), Not recorded (`11` / `150 UGX`), Central (`MUKONO` `6` / `250 UGX`, `KAMPALA` `3` / `100 UGX`), Eastern (`JINJA` `6` / `0 UGX`, `MBALE` `3` / `100 UGX`, `BUDUDA` `1` / `0 UGX`).

---

## 5. Demo Data Proposal (READ-ONLY — Not Executed)
Currently `Disability Program` has `14` approved beneficiaries in 1 cycle with `0` completed `bgtaskdb` envelopes, and `Emergency Cash Assistance` has `20` pending beneficiaries with `0` envelopes.
- **Mechanism**: Use PBMS's own Odoo workflow (`g2p.program.definition` -> `create_disbursement_cycle` -> `approve_cycle` -> `prepare_disbursement_envelope` via `refugee-pbms-pbms-staff-api-1` / Odoo UI or existing `Refugee-PBMS` seed script), rather than raw SQL inserts.
- **Databases written**: `pbmsdb`, `bgtaskdb`, and (once dispatched) `g2pbridgedb` + `examplebankdb`.
- **Risk**: Low (additive demo cycles only; existing `Refugee Cash Program` cycles untouched), but changes live demo counts.
- **Rollback**: Archive/cancel the newly created cycle in Odoo or restore pre-seed `pg_dump` snapshot of `pbmsdb`/`bgtaskdb`/`g2pbridgedb`.
- **Throwaway test plan**: Run the exact PBMS API/Odoo cycle creation in a throwaway compose project first and verify `smoke-test.sh` + dashboard totals before touching live demo DBs.

---

## 6. ASCII Wireframes (`1848×930` / `1440×800`)
```text
+------+-----------------------------------------------------------------------+
| Rail | Header (68-74px): Refugee Beneficiaries / Payments Dashboard + Ribbon   |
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
At `1848px`: main area `1784px` (rail) / `1568px` (pinned); tall right panel ~`510px` (rail) / ~`447px` (pinned). At `1440px`: main area `1376px` (rail) / `1160px` (pinned); tall right panel ~`392px` (rail) / ~`329px` (pinned).

---

## 7. Planned Deployment Commands (Do NOT Run Until "apply")
```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose up -d --build --no-deps dashboard-api dashboard-pbms-ui dashboard-bridge-ui
```
Expected downtime: ~5–15 seconds per recreated container; `dashboard-registry-ui` (`:8481`) is untouched.
