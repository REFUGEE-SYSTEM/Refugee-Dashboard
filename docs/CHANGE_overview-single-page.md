# Phase 0 Read-Only Analysis: `feature/overview-single-page`

Branch: `feature/overview-single-page` (branched from `feature/overview-dashboard` at `acbfa4b`).

## 1. Call Graph & Inventory (Old Registry vs. Overview vs. PBMS)

### A. Belonging ONLY to the Old Registry Dashboard (to delete / simplify)
- **Frontend (`ui/src/App.jsx`)**:
  - `mode === "registry"` branch in `fetchJson` endpoints (`/api/registry/kpis`, `legal-status`, `age-bands`, `gender`, `top-countries`, `trend`).
  - `mode === "registry"` branch in `kpiCards` (`useMemo`).
  - `mode === "registry"` branch in `<aside className="sidebar">` filter panel.
  - `RegistryCharts` component (`ui/src/App.jsx` lines 289–376), which was the sole consumer of `/api/registry/charts/trend`.
  - `mode === "overview"` special pathname branch (`window.location.pathname.startsWith("/overview")`) — replaced by serving `OverviewDashboard` at `/` when `config.json` `mode === "registry"` and redirecting `/overview` -> `/` (HTTP 302 in `docker/ui/nginx.conf`).
- **Frontend (`ui/src/config/nav.js`)**:
  - Old sidebar keys `individuals`, `programmes`, `payments` (replaced by `home`, `registry`, `newRegistration`, `pbms`, `portal`, `reports`).
- **Backend (`api/app/main.py` & `api/app/queries.py`)**:
  - `GET /api/registry/charts/trend` (`registry_trend` in `api/app/main.py`) and `build_registry_trend_sql` (`api/app/queries.py`). Call-graph grep confirms only `RegistryCharts` in `ui/src/App.jsx` called this endpoint.
  - Note: `ui/src/styles.css` is **NOT** deleted because `PBMS` mode in `ui/src/App.jsx` still uses `.topbar`, `.shell`, `.sidebar`, `.kpi-grid`, `.charts-grid`, `.card`, `.ranked-list`, `.footnote`.

### B. Shared Between Overview and PBMS (keep)
- `ui/src/main.jsx`
- `ui/src/App.jsx` (PBMS mode + mode switch to `OverviewDashboard` for registry)
- `ui/src/components/EChartCard.jsx`
- `ui/src/styles/palette.css`
- `ui/public/uganda-flag.png`
- `api/app/config.py`, `api/app/cache.py`, `api/app/main.py` (`/ping`), `docker/ui/entrypoint.sh`

### C. Overview-Only Frontend & Backend (keep and enhance)
- `ui/src/components/OverviewDashboard.jsx`
- `ui/src/components/UgandaMapCard.jsx`
- `ui/src/styles/overview.css`
- `ui/public/uganda-flag-banner.png`, `ui/public/uganda-districts.geojson`
- `GET /api/registry/filters`
- `GET /api/registry/kpis`
- `GET /api/registry/charts/legal-status`
- `GET /api/registry/charts/age-bands` (enhanced with `18-30` & `31-59` bands + per-band female/male counts for Gender & Age Profile)
- `GET /api/registry/charts/gender`
- `GET /api/registry/charts/top-countries`
- `GET /api/registry/charts/districts`
- `GET /api/registry/charts/composition` (enhanced with household tri-state `hh_yes`, `hh_no`, `hh_not_answered`, `avg_hh_size`, `total_hh_people`, `asylum_awaiting`, `youth_18_30`, `elderly_60_plus`, `wg_disabilities`)

### D. PBMS-Only Dashboard (untouched in behaviour)
- `ui/src/App.jsx` (`mode === "pbms"`, `PbmsCharts`)
- `GET /api/pbms/filters`, `/api/pbms/kpis`, `/api/pbms/charts/cycle-breakdown`, `/api/pbms/charts/status-donut`, `/api/pbms/charts/entitlement-bands`, `/api/pbms/charts/top-programmes`, `/api/pbms/charts/trend`

---

## 2. PBMS / Payments Elements Currently on Overview to Remove
In `ui/src/components/OverviewDashboard.jsx`:
1. **API calls**: `pbmsKpis: "/api/pbms/kpis"` and `cycleBreakdown: "/api/pbms/charts/cycle-breakdown"` in `endpoints`.
2. **KPI Card #6**: `"People Entitled (PBMS)"` (`pk.distinct_people_entitled`, `${pk.programmes} programmes · ${pk.total_fund_ugx} UGX`). Replaced by `"Active"` (`k.active_count`) as the 2nd of 6 registry KPI cards (`Total Registered`, `Active`, `Women`, `Children (<18)`, `UASC / Serious Medical`, `Persons with Disability (WG)`).
3. **Panel**: `<section className="ov-card ov-payments-section">` (`"Programmes & Payments Summary (PBMS / Bridge / SPAR)"`), including `.ov-pay-tiles` and `.ov-table` disbursement cycles table.
4. **Note**: `"Payments panels show overall totals and are not affected by registry person filters."`
5. **CSV Export**: `data.pbmsKpis` and `data.cycleBreakdown` rows in `handleExportCsv`.
6. **Header subtitle**: Remove `"& Programme Disbursements"` so it reflects registry-only analytics.
7. **Footer**: Remove `PBMS / SPAR / G2P-Bridge` references if any; keep goal sentence, `"Fictional demo data"`, geoBoundaries attribution, and `"Data as of HH:MM"`.

---

## 3. New Panel Data Requirements & Live Database Numbers (Read-Only SELECT)

Queries executed against live `refugee_registry_db` (`g2p_register_refugees`, 30 total records as of 2026-12-01):

### A. KPIs & Insights & Alerts
```sql
SELECT
  COUNT(*) AS total_registered,
  COUNT(*) FILTER (WHERE record_status = 'ACTIVE') AS active_count,
  COUNT(*) FILTER (WHERE gender = 'FEMALE') AS female_count,
  COUNT(*) FILTER (WHERE gender = 'MALE') AS male_count,
  ROUND(100.0 * COUNT(*) FILTER (WHERE gender = 'FEMALE') / NULLIF(COUNT(*), 0), 1) AS pct_female,
  COUNT(*) FILTER (WHERE birth_date IS NOT NULL AND AGE(CURRENT_DATE, birth_date) < INTERVAL '18 years') AS children_u18,
  COUNT(*) FILTER (WHERE birth_date IS NOT NULL AND AGE(CURRENT_DATE, birth_date) >= INTERVAL '18 years' AND AGE(CURRENT_DATE, birth_date) < INTERVAL '31 years') AS youth_18_30,
  COUNT(*) FILTER (WHERE birth_date IS NOT NULL AND AGE(CURRENT_DATE, birth_date) >= INTERVAL '60 years') AS elderly_60_plus,
  COUNT(*) FILTER (WHERE unaccompanied_separated_status IN ('UNACCOMPANIED', 'SEPARATED') OR has_serious_medical_condition = true) AS uasc_or_medical,
  COUNT(*) FILTER (WHERE unaccompanied_separated_status IN ('UNACCOMPANIED', 'SEPARATED')) AS uasc_count,
  COUNT(*) FILTER (WHERE unaccompanied_separated_status = 'UNACCOMPANIED') AS unaccompanied,
  COUNT(*) FILTER (WHERE unaccompanied_separated_status = 'SEPARATED') AS separated,
  COUNT(*) FILTER (WHERE has_serious_medical_condition = true) AS medical_count,
  COUNT(*) FILTER (WHERE legal_status IN ('ASYLUM_SEEKER_LODGED', 'ASYLUM_SEEKER_PENDING_INTERVIEW', 'ASYLUM_SEEKER_PENDING_APPEAL')) AS asylum_awaiting,
  COUNT(*) FILTER (
    WHERE COALESCE(wg_seeing, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
       OR COALESCE(wg_hearing, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
       OR COALESCE(wg_walking, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
       OR COALESCE(wg_remembering, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
       OR COALESCE(wg_self_care, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
       OR COALESCE(wg_communicating, 'NO_DIFFICULTY') <> 'NO_DIFFICULTY'
  ) AS wg_disabilities
FROM g2p_register_refugees;
```
Live results:
- `total_registered`: 30, `active_count`: 30
- `female_count`: 13 (43.3%), `male_count`: 17 (56.7%)
- `children_u18`: 10, `youth_18_30`: 9, `elderly_60_plus`: 1 (`<5`)
- `uasc_or_medical`: 8 (`uasc_count`: 6 [`unaccompanied`: 4 `<5`, `separated`: 2 `<5`], `medical_count`: 2 `<5`)
- `asylum_awaiting`: 8 (`ASYLUM_SEEKER_PENDING_INTERVIEW`: 6, `ASYLUM_SEEKER_LODGED`: 2)
- `wg_disabilities`: 3 (`<5`)

### B. Age Bands & Gender-Age Profile
```sql
SELECT
  CASE
    WHEN birth_date IS NULL THEN 'Unknown'
    WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '5 years' THEN '0-4'
    WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '12 years' THEN '5-11'
    WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '18 years' THEN '12-17'
    WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '31 years' THEN '18-30'
    WHEN AGE(CURRENT_DATE, birth_date) < INTERVAL '60 years' THEN '31-59'
    ELSE '60+'
  END AS age_band,
  COUNT(*) AS cnt,
  COUNT(*) FILTER (WHERE gender = 'FEMALE') AS female_cnt,
  COUNT(*) FILTER (WHERE gender = 'MALE') AS male_cnt
FROM g2p_register_refugees
GROUP BY 1;
```
Live results:
- `0-4`: 0, `5-11`: 3 (`<5`, 1F / 2M), `12-17`: 7 (2F / 5M), `18-30`: 9 (4F / 5M), `31-59`: 10 (6F / 4M), `60+`: 1 (`<5`, 0F / 1M).

### C. Household Composition (Tri-State)
```sql
SELECT
  COUNT(*) FILTER (WHERE has_household = true) AS hh_yes,
  COUNT(*) FILTER (WHERE has_household = false) AS hh_no,
  COUNT(*) FILTER (WHERE has_household IS NULL) AS hh_not_answered,
  ROUND(AVG(household_size) FILTER (WHERE has_household = true AND household_size IS NOT NULL), 2) AS avg_hh_size,
  COALESCE(SUM(household_size) FILTER (WHERE has_household = true AND household_size IS NOT NULL), 0) AS total_hh_people
FROM g2p_register_refugees;
```
Live results:
- `hh_yes`: 1 (`<5`), `hh_no`: 0, `hh_not_answered`: 29
- `avg_hh_size`: 3.00, `total_hh_people`: 3 (`<5`)

### D. Legal Status & Country of Origin & Districts
- `legal_status`: `RECOGNISED_REFUGEE`: 20, `ASYLUM_SEEKER_PENDING_INTERVIEW`: 6, `ASYLUM_SEEKER_LODGED`: 2 (`<5`), `UNKNOWN`: 2 (`<5`)
- `country_of_origin`: `COD`: 10, `SSD`: 10, `SOM`: 5, `OTHER`: 4 (`<5`), `SDN`: 1 (`<5`)
- `districts`: `UNSPECIFIED`: 30 (0 matched districts)

### E. Empty / Misleading Panel Flags (with ~30 records)
1. **Uganda Map (`districts`)**: 0 of 30 records have a Uganda district recorded (`UNSPECIFIED`: 30). Shows `"No location recorded yet"` empty notice over the map so it is not mistaken for zero refugees.
2. **Household Composition**: 29 of 30 records have `has_household IS NULL` (`Not answered`), 1 has `Yes` (`avg_hh_size = 3.0`), and 0 have `No`. Explicitly separating `Not answered` from `No` prevents misreading 29 unanswered rows as individual-only.
3. **Small-Group `<5` Flags**: `60+` (1), `5-11` (3), `wg_disabilities` (3), `serious_medical` (2), `unaccompanied` (4), `separated` (2), `SDN` (1), `OTHER` (4), `ASYLUM_SEEKER_LODGED` (2), `hh_yes` (1) all trigger the `<5` small-group indicator.

---

## 4. Current `/overview` Scroll Measurements (Before Changes)
Measured with headless Google Chrome on `http://127.0.0.1:8481/overview`:
- `1920x930`: `innerHeight = 930`, `scrollHeight = 1947` (vertical overflow: `+1017 px`)
- `1440x800`: `innerHeight = 800`, `scrollHeight = 1959` (vertical overflow: `+1159 px`)

---

## 5. Planned Deployment Commands & Expected Downtime (Do NOT Run Until "apply")
Only `dashboard-api` and `dashboard-registry-ui` need rebuilding/recreating (`dashboard-pbms-ui` is only rebuilt if shared UI code changes; since `App.jsx`, `styles.css`, `EChartCard.jsx` are in the shared UI image, rebuilding `dashboard-registry-ui` and `dashboard-pbms-ui` or only `dashboard-registry-ui` if `App.jsx` is touched — wait: `App.jsx` IS shared, so rebuilding `dashboard-api`, `dashboard-registry-ui`, and `dashboard-pbms-ui` or `dashboard-api` + `dashboard-registry-ui`? Because `App.jsx` is modified, `dashboard-pbms-ui` shares the same `docker/ui/Dockerfile` image, so we will note both options clearly):
```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose up -d --build --no-deps dashboard-api dashboard-registry-ui
```
Expected downtime: ~5–15 seconds per recreated container during container swap/healthcheck.
