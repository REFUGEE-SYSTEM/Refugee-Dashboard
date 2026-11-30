# Change Analysis: Refugee Management Overview Dashboard (`feature/overview-dashboard`)

## 1. Architecture & Routing Decision
- **Current build**:
  - `dashboard-api` (FastAPI + `psycopg2`, port `127.0.0.1:8480`) connects read-only (`dashboard_ro`) to `refugee_registry_db`, `pbmsdb`, `bgtaskdb`, `spardb`, and `g2pbridgedb` with TTL caching (`TTLCache`, default 45s) and optional small-cell suppression (`MIN_CELL_SIZE`).
  - `dashboard-registry-ui` (`127.0.0.1:8481`) and `dashboard-pbms-ui` (`127.0.0.1:8482`) are built from the same Vite + React 18 + ECharts 5.5.1 + `html2canvas` bundle (`ui/`). Nginx (`docker/ui/nginx.conf`) serves `/config.json` (`{"mode":"registry"|"pbms"}` written by `docker/ui/entrypoint.sh`), proxies `/api/` to `dashboard-api:8480`, and falls back to `/index.html` for client routes.
- **Least-change routing decision**:
  - Serve the new **Refugee Management Overview** inside the existing `dashboard-registry-ui` container at **`/overview`** (detected via `window.location.pathname.startsWith("/overview")` before falling back to `/config.json` mode).
  - **Why**: Zero new Docker containers, zero new host ports, reuses the same-origin `/api/` proxy, `/uganda-flag-*.png`, `/uganda-districts.geojson`, and `html2canvas` screenshot pipeline.
  - Existing routes remain intact: `8481/` (Registry Dashboard = Sidebar "Individuals") and `8482/` (PBMS Dashboard = Sidebar "Programmes" / "Payments").
  - Sidebar navigation targets are configured via Vite environment variables (`VITE_OVERVIEW_URL`, `VITE_REGISTRY_DASHBOARD_URL`, `VITE_PBMS_DASHBOARD_URL`, `VITE_PORTAL_URL`) in `ui/src/config/nav.js` (no hard-coded `localhost` literals in components).

## 2. Panel-to-Endpoint Mapping & Live DB vs Mockup Comparison

### Existing Endpoints Reused (with `RegistryFilters` support)
- `GET /api/registry/filters` -> `record_status`, `legal_status`, `gender`, `country_of_origin`, `uasc_status`, `has_household`
- `GET /api/registry/kpis` -> `total_registered`, `active_count`, `pct_female`, `female_count`, `children_u18`, `uasc_or_medical`, `uasc_count`, `medical_count`, `wg_disabilities`
- `GET /api/registry/charts/legal-status`, `age-bands`, `gender`, `top-countries`, `trend`
- `GET /api/pbms/kpis`, `GET /api/pbms/charts/cycle-breakdown`, `GET /api/pbms/charts/top-programmes` (Note: PBMS/payments panels are **not** filtered by registry person filters; UI displays a clear note).

### New Aggregate Endpoints in `dashboard-api`
1. `GET /api/registry/charts/districts` (accepts `RegistryFilters` including optional `district` filter):
   ```sql
   SELECT COALESCE(
     NULLIF(TRIM(geo_code_hierarchy_json->>'district'), ''),
     NULLIF(TRIM(geo_code_hierarchy_json->>'adm1'), ''),
     NULLIF(TRIM(geo_lowest_level_value_id), ''),
     'UNSPECIFIED'
   ) AS district,
   COUNT(*) AS cnt
   FROM g2p_register_refugees
   WHERE {where}
   GROUP BY 1
   ORDER BY cnt DESC, 1 ASC;
   ```
   Returns `matched_count`, `total_count`, and `items` (with `suppress_count(..., min_cell_size)` and `small_group` flag for `0 < cnt < 5`).
2. `GET /api/registry/charts/composition` (accepts `RegistryFilters`):
   ```sql
   SELECT
     COUNT(*) FILTER (WHERE has_household = true) AS in_household,
     COUNT(*) FILTER (WHERE COALESCE(has_household, false) = false) AS individual_only,
     COUNT(*) FILTER (WHERE unaccompanied_separated_status = 'UNACCOMPANIED') AS unaccompanied,
     COUNT(*) FILTER (WHERE unaccompanied_separated_status = 'SEPARATED') AS separated,
     COUNT(*) FILTER (WHERE has_serious_medical_condition = true) AS serious_medical
   FROM g2p_register_refugees
   WHERE {where};
   ```

### Live Database Numbers Today vs Mockup Reference
| Metric / Panel | Live DB Today | Mockup Reference | Difference / Note |
| :--- | :--- | :--- | :--- |
| Total Registered | `28` | `28` | Exact match |
| Active | `28` | `28` | Exact match |
| Female | `13` (`46.4%`) | `13` | Exact match |
| Children < 18 | `11` | `11` | Exact match |
| UASC | `6` (`4` Unaccompanied, `2` Separated) | `6` | Exact match |
| Serious Medical | `2` | `2` | Exact match (`<5` small-group flag) |
| WG Disabilities | `3` | `3` | Exact match (`<5` small-group flag) |
| Legal Status | `20` / `6` / `2` | `20` / `6` / `2` | Exact match (`RECOGNISED_REFUGEE` / `PENDING_INTERVIEW` / `LODGED`) |
| Country of Origin | `SSD: 10`, `COD: 9`, `SOM: 5`, `OTHER: 4` | `10` / `9` / `5` / `4` | Exact match (`OTHER` flagged `<5`) |
| Programmes | `3` | `3` | Exact match |
| Distinct People Entitled | `19` | `19` | Exact match |
| Active SPAR Mappings | `43` | `43` | Exact match |
| Disbursement Cycles | `9` (`7` on Refugee Cash Program) | Cycles `1`–`3` | Live DB now has Cycles `1`–`7` (`500 + 500 + 5*450`) |
| Total Fund / Blocked (UGX) | `3,250 UGX` | `2,800 UGX` | Live DB includes Cycle 7 (`+450 UGX`) |

## 3. Uganda Map & Location Data Findings
Read-only inspection of `g2p_register_refugees` (`28` rows):
- `latitude`: `0` non-null
- `longitude`: `0` non-null
- `address_line_1`, `address_line_2`: `0` non-empty
- `geo_lowest_level_value_id`: `0` non-empty
- `geo_code_hierarchy_json`: `25` SQL `NULL`, `3` JSON `'null'::jsonb` -> **`0` usable geography values**
- `household_address`: `1` non-empty (free-text only)

**Result**: `0` of `28` refugees have a Uganda district or coordinate today. Therefore, the Uganda ADM1 districts map renders the full Uganda district outline in the "no data" colour (`#E2E8F0`) with the clear message **"No location recorded yet"**.

### Proposal: Adding a Settlement / District Field to Refugee Records (Do Not Implement Yet)
1. **Master Data (`MDS`)**: Import Uganda ADM1 districts (135/136 districts from geoBoundaries UGA ADM1) and refugee settlements (e.g., Bidi Bidi, Nakivale, Adjumani, Kyangwali, Rhino Camp, Kiryandongo, Palabek, Rwamwanja, Oruchinga, Kyaka II, Lobule) as Master Data geo levels.
2. **Refugee-Registry Extension (`Refugee-Registry/refugee-extension/`)**:
   - `src/openg2p_registry_refugee_extension/meta_data/data-models/data_models.sql`: add `district_code` / `settlement_code` (or populate `geo_lowest_level_value_id` & `geo_code_hierarchy_json` with `{"district": "..."}`).
   - `src/openg2p_registry_refugee_extension/meta_data/register-metadata/g2p_register_schemas.sql`, `g2p_register_sections.sql`, `g2p_intake_form_definitions.sql`: expose the District & Settlement dropdowns in the Refugee intake form and register UI tab.
   - `scripts/convert_uganda_codelists.py`: add Uganda district/settlement codelist mapping.
3. **Estimated Effort**: ~1–2 person-days (0.5d Master Data pack + 0.5d schema/UI section metadata + 0.5d demo data backfill & smoke tests).

## 4. Planned Deployment Commands (Run Only After `"apply"`)
Expected downtime: ~3–5 seconds for `dashboard-api`, `dashboard-registry-ui`, and `dashboard-pbms-ui` (all other 43 containers untouched):
```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose build dashboard-api dashboard-registry-ui dashboard-pbms-ui
docker compose up -d --no-deps --force-recreate dashboard-api dashboard-registry-ui dashboard-pbms-ui
```
