# Change Analysis: Dashboard v3 (`feature/dashboard-v3`)

Branch: `feature/dashboard-v3` (branched from `feature/overview-single-page` at `1d4a220`).

## 1. Files & Endpoints Touched by the Nine Changes

1. **Header Flag**:
   - Source: `Glossy Wavy Uganda Flag Ribbon.png` (`2172x724`, RGBA, alpha `0..255`, bbox `(13, 19, 2142, 644)`, `586,942` bytes).
   - Output: `ui/public/uganda-flag-ribbon.png` (cropped to bbox, resized with Pillow `LANCZOS` to fit header height @2x, quantized/optimized `< 60 KB`).
   - Remove `ui/public/uganda-flag-banner.png` (`git rm`); add `Glossy Wavy Uganda Flag Ribbon.png` to `.gitignore`.
   - Update `ui/src/components/OverviewDashboard.jsx`, `ui/src/styles/overview.css`, `scripts/smoke-test.sh`, `api/tests/test_ui_assets.py`, `docs/ASSETS.md`.
2. **Names**:
   - `"Refugee Management System"` → `"Registered Dashboard"` in `ui/index.html`, `ui/src/App.jsx`, `ui/src/components/OverviewDashboard.jsx`.
   - `"RMS Uganda"` → `"Registry Uganda"` in `ui/src/components/OverviewDashboard.jsx`.
   - Update `README.md`, `api/tests/test_ui_assets.py`, `scripts/smoke-test.sh`.
3. **Sidebar**:
   - Keep only `"Dashboard"` (active) in `ui/src/components/OverviewDashboard.jsx`; remove `Registry`, `New registration`, `PBMS dashboard`, `Staff Portal`, `Reports`.
   - Remove unused `ui/src/config/nav.js` and `VITE_OVERVIEW_URL` / `VITE_REGISTRY_PORTAL_URL` / `VITE_NEW_REGISTRATION_URL` / `VITE_PBMS_DASHBOARD_URL` / `VITE_PORTAL_URL` references (replace Back fallback with `window.history.back()` or `/`).
4. **KPI Row (6 cards)**:
   - Replace `UASC / Serious Medical` with `Men` (`male_pct`, `"N of TOTAL"`).
   - Keep `Total Registered`, `Active`, `Women` (`female_pct`, `"N of TOTAL"`), `Children (<18)` (count + `% of registered`), `Persons with Disability (WG)` (count + `% of registered`).
   - Update `/api/registry/kpis` in `api/app/main.py` & `api/app/queries.py` to return `pct_male`, `pct_children_u18`, `pct_wg_disabilities`, and `gender_other_unknown` (for tooltip when Men + Women != 100%).
5. **Delete Alerts & Follow-up + Bigger Map**:
   - Remove the `Alerts & Follow-up` panel from `ui/src/components/OverviewDashboard.jsx`. (No separate `/api/registry/alerts` endpoint exists; `asylum_awaiting` stays in `/api/registry/kpis` / `/composition` only if used or PBMS-independent). PBMS endpoints (`/api/pbms/*`) are completely untouched.
   - Map panel spans 2 rows and `2.5fr` of `1fr 1fr 1fr 2.5fr` (`45.5%` of grid area).
6. **Charts, Not Only Text**:
   - `Registry Insights`: horizontal bar chart of `% of registered` for Women, Children (<18), Youth (18–30), Elderly (60+), UASC, With Disability (WG), Serious Medical; one non-blue colour per bar + value labels.
   - `Household Composition`: donut for Yes / No / Not answered + small column chart of household size buckets (`1`, `2`, `3`, `4`, `5`, `6+`, `<5` flagged) for `has_household = true` + 2 stat chips (Avg household size, Total people in households). Add `hh_size_buckets` to `/api/registry/charts/composition` (`api/app/main.py`, `api/app/queries.py`).
7. **Non-Blue Categorical Palette (`ui/src/styles/palette.css`)**:
   - Blue reserved for sidebar, header, primary buttons.
   - Categorical palette: Green `#15803D` (`5.02:1`), Orange `#EA580C` (`3.56:1`), Purple `#7E22CE` (`6.98:1`), Magenta `#BE185D` (`6.04:1`), Gold `#C27803` (`3.51:1`), Red `#991B1B` (`8.31:1`), Lime `#4D7C0F` (`4.99:1`), Brown `#92400E` (`7.09:1`), Grey `#6B7280` (`4.83:1`).
   - Simulated CVD min pairwise distance among the 6 districts: `0.111` (deuteranopia), `0.136` (protanopia).
8. **Map from `current_settlement`**:
   - Read-only `dashboard_ro` has `SELECT` on `g2p_register_refugees.current_settlement` (`text`) and `current_region` (`text`) (no `SELECT` on `ref_settlement_location` or `refugee_master_data_db.g2p_attribute_values`; Master Data `REFUGEE_SETTLEMENT.parent_value_id` stores region rather than district).
   - Add `api/app/location_mapping.py` (normalizes district names + confirmed settlement mappings: `NAKIVALE` → `Isingiro`, `BIDI_BIDI` → `Yumbe`, `RHINO_CAMP` → `Madi Okollo` [displayed as `Madi-Okollo`], `Pagirinya` / `Nyumanzi` / `Ayilo` → `Adjumani`; `ARUA_CITY` stays unmapped).
   - `/api/registry/charts/districts` returns `items` (matched districts), `unmapped` (settlement values with no district match + counts), `total_count`, `matched_count`.
9. **Highlighted Districts**:
   - Six highlighted districts: `Isingiro` (`#EA580C`), `Adjumani` (`#7E22CE`), `Yumbe` (`#15803D`), `Madi-Okollo` (`#BE185D`, GeoJSON `"Madi Okollo"`), `Terego` (`#C27803`), `Kiryandongo` (`#991B1B`).
   - Boundary check on `ui/public/uganda-districts.geojson` (`UGA-ADM3-73843447`, Nov 02, 2026, `137` features): all 6 polygons exist (`Isingiro`, `Adjumani`, `Yumbe`, `Madi Okollo`, `Terego`, `Kiryandongo`; `Obongi` and `Kikuube` also present).

## 2. Live Registry Location Data (Read-Only `dashboard_ro`)

- Columns on `g2p_register_refugees`: `current_region` (`text`), `current_settlement` (`text`).
- Records with `current_settlement`: `96` of `101` (`5` NULL).
- Mapped district totals after `location_mapping.py`: `Isingiro` `22` (`NAKIVALE`), `Yumbe` `19` (`BIDI_BIDI`), `Adjumani` `15` (`ADJUMANI`), `Madi-Okollo` `13` (`RHINO_CAMP`), `Kiryandongo` `11` (`KIRYANDONGO`), `Terego` `0`, plus `Kampala` `3`, `Jinja` `2`, `Mbale` `2`, `Wakiso` `2`, `Bududa` `1`, `Hoima` `1`, `Kyegegwa` `1`, `Mukono` `1`, `Obongi` `1`, `Soroti` `1`.
- Unmapped value: `ARUA_CITY` (`1`). (`95` mapped + `1` unmapped + `5` NULL = `101` total).

## 3. Live DB vs Expected Values

| Metric | Live DB (`dashboard_ro`) | Expected | Match |
| --- | --- | --- | --- |
| Total / Active | 101 / 101 | 101 / 101 | Yes |
| Women / Men | 48 (47.5%) / 53 (52.5%) | 48 (47.5%) / 53 (52.5%) | Yes |
| Children (<18) | 10 (9.9%) | 10 (9.9%) | Yes |
| Persons with disability (WG) | 11 (10.9%) | 11 (10.9%) | Yes |
| Age bands (0-4/5-11/12-17/18-30/31-59/60+) | 0 / 3 / 7 / 27 / 50 / 14 | 0 / 3 / 7 / 27 / 50 / 14 | Yes |
| Origins | OTHER 24, COD 20, SSD 20, SOM 15, SDN 11, ERI 10, NULL 1 | Same | Yes |
| Household (Yes/No/NA, Avg, People) | 57 / 14 / 30, 4.5, 259 | 57 / 14 / 30, 4.5, 259 | Yes |

## 4. Proposed One-Screen ASCII Wireframe

```
+----------------+-------------------------------------------------------------------------+
| [Flag] Registry| HEADER: Registered Dashboard                     [Back] [CSV] [Shot]  |
|        Uganda  | (Uganda stripe)                                                         |
|                +-------------------------------------------------------------------------+
| > Dashboard    | FILTERS: [Legal] [Origin] [Gender] [UASC] [Household] [Status] [Clr][Rf]|
|                +----------+----------+----------+----------+------------+----------------+
|                | Total    | Active   | Men      | Women    | Children   | Disability(WG) |
|                | 101      | 101      | 52.5%    | 47.5%    | 10 (9.9%)  | 11 (10.9%)     |
|                +----------+----+-----+----------+----------+------------+----------------+
|                | Legal Status  | Age Dist.    | Registry Insights   | Uganda Map         |
|                | (donut)       | (columns)    | (% horiz. bars)     | (6 highlighted     |
|                +---------------+--------------+---------------------+  districts +       |
| [UGA] Uganda   | Household     | Country of   | Gender & Age        |  legend, spans 2   |
| Data as of ... | (donut+cols)  | Origin(bars) | Profile (bar+table) |  rows, 45.5% area) |
| Staff Registrar+---------------+--------------+---------------------+--------------------+
|                | FOOTER: Aggregates only · <5 flagged · Fictional demo · geoBoundaries   |
+----------------+-------------------------------------------------------------------------+
```

## 5. Deployment Commands (Phase 3, do not run until "apply")

```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose build dashboard-api dashboard-registry-ui
docker compose up -d --no-deps --force-recreate dashboard-api dashboard-registry-ui
```
Expected downtime: ~3–5 seconds during container recreation of `dashboard-api` and `dashboard-registry-ui`. `dashboard-pbms-ui` and all other stacks are untouched.
