# Change Analysis: Dashboard v4 (`feature/dashboard-v4`)

Branch: `feature/dashboard-v4` (branched from `feature/dashboard-v3` at `0cf4225`).

## 1. Files Touched (Frontend Only — `dashboard-api` Unchanged)

- `ui/src/components/OverviewDashboard.jsx`:
  - Move all 6 filter `<select>` controls (`Legal status`, `Country of origin`, `Gender`, `UASC status`, `Part of household`, `Record status`), `Clear`, `Refresh`, and `"N filters active"` chip into `<aside className="ov-sidebar">` under a `"Filters"` heading (collapsible on `< 1100px`).
  - Remove the `"Dashboard"` sidebar nav item and remove the horizontal `.ov-filter-bar` above the KPI cards.
  - Fix panel titles & chart spacing: `"Registry insights, % of registered"` (one line), non-overlapping Age Distribution ticks, larger Household Composition donut + non-overlapping size-bucket bars, semantic colour consistency across KPIs/charts/insights.
- `ui/src/components/UgandaMapCard.jsx`:
  - Rename panel title to `"Refugees by District"` (remove `"(Current Settlement)"` from visible UI/CSV/docs).
  - Readable subtitle: `"95 mapped · 6 not mapped to a district"` with readable unmapped names in tooltip (`"Arua City"`).
  - Remove colliding on-polygon district labels; show the 6 highlighted districts (`Isingiro`, `Adjumani`, `Yumbe`, `Madi-Okollo`, `Terego`, `Kiryandongo`) in a non-truncated 2-column legend with colour + count (`<5` for `1..4`) and interactive tooltip; fit Uganda bounding box cleanly (`layoutSize: "98%"`).
- `ui/src/styles/palette.css`:
  - Muted non-blue categorical palette (Candidate A default, one-file switchable to B or C), semantic tokens, district colours, and light gridlines (`#E5E7EB`).
- `ui/src/styles/overview.css`:
  - Sidebar width `280px` with readable white-on-blue filter labels (`12px`–`13px`) and white select inputs with dark text (`#173456`).
  - `.ov-rows-grid`: `grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) 29%` (map panel = `29%` of grid width spanning 2 rows; 3 equal chart columns on the left).
  - At least `14px` padding inside panels, `12px+` axis/legend text, `11px` footnotes only.
- `api/tests/test_ui_assets.py`, `scripts/smoke-test.sh`, `README.md`, `docs/KNOWN_LIMITATIONS.md`.

## 2. Measured Baseline (`http://127.0.0.1:8481/`, `feature/dashboard-v3`)

- **1920×930**: `innerHeight = 787`, `scrollHeight = 787` (0 scroll), `gridW = 1668`, `mapPct = 44.8%` (`747×502`), 6 chart panels `299×247`.
- **1440×800**: `innerHeight = 657`, `scrollHeight = 657` (0 scroll), `gridW = 1188`, `mapPct = 44.54%` (`529×372`), 6 chart panels `212×182`.
- **Baseline visual/DOM issues**:
  - `1440×800` Map legend clipped `"Other districts with records"` (`scrollWidth=130 > clientWidth=103`).
  - `Yumbe`, `Terego`, `Adjumani`, `Madi-Okollo` labels collide on the map polygons.
  - `Household Composition` donut too small and `"Not answered"` legend clipped; bucket labels tight (`10 10 10`).
  - `Registry Insights` title wraps to 2 lines at `1440×800`; `"Refugees by District (Current Settlement)"` + raw `ARUA_CITY` code shown in subtitle.

## 3. Proposed Wireframe & Column Widths

```
+----------------------+-------------------------------------------------------------------+
| [Flag] Registry      | HEADER: Registered Dashboard               [Back] [CSV] [Shot]    |
|        Uganda        +-------------------------------------------------------------------+
|                      | KPIs: [Total] [Active] [Men] [Women] [Children] [Disability (WG)] |
| FILTERS (N active)   +-----------------+-----------------+-----------------+-------------+
| Legal status   [All] | Legal Status    | Age Distribution| Registry        | Refugees by |
| Origin         [All] | (donut)         | (columns)       | insights, % of  | District    |
| Gender         [All] |                 |                 | registered      |             |
| UASC status    [All] +-----------------+-----------------+-----------------+  (29% wide, |
| Household      [All] | Household       | Country of      | Gender & Age    |   spans 2   |
| Record status  [All] | Composition     | Origin          | Profile         |   rows +    |
| [Clear]  [Refresh]   | (donut + cols)  | (horiz. bars)   | (bar + table)   |   legend)   |
| [UGA] Data as of ... +-----------------+-----------------+-----------------+-------------+
| Staff Registrar      | FOOTER: Aggregates only · <5 flagged · geoBoundaries · Data as of |
+----------------------+-------------------------------------------------------------------+
```

- **At 1920×930** (`sidebar=280px`, `gridW≈1612px`): 3 chart columns ≈ `371px` each; Map column (`29%`) ≈ `467px`.
- **At 1440×800** (`sidebar=280px`, `gridW≈1132px`): 3 chart columns ≈ `258px` each; Map column (`29%`) ≈ `328px`.

## 4. Deployment Commands (Phase 3, do not run until `"apply"`)

```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose build dashboard-registry-ui
docker compose up -d --no-deps --force-recreate dashboard-registry-ui
```
Expected downtime: ~2–3 seconds for `dashboard-registry-ui` recreation. `dashboard-api`, `dashboard-pbms-ui`, and all other stacks are untouched.
