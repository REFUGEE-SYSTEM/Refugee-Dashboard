# Change Analysis: Dashboard v5 (`feature/dashboard-v5`)

Branch: `feature/dashboard-v5` (branched from `feature/dashboard-v4` at `401cae0`).

## 1. Files Touched (Frontend Only — `dashboard-api` Unchanged)

- **Note on `html2canvas`**: `ui/src/App.jsx` (`PbmsDashboard`) still uses `html2canvas` for its Screenshot button, so `html2canvas` remains in `ui/package.json` while `OverviewDashboard.jsx` removes `html2canvas`, `handleBack`, `handleExportCsv`, `handleScreenshot`, and the 3 header action buttons.
- `ui/src/utils/sidebarState.js` (new): Pure state reducer/helper for sidebar (`collapsed` / `hover-open` / `pinned` / `focus-open` / `select-open`), `localStorage` pin persistence with `try/catch`.
- `ui/src/components/OverviewDashboard.jsx` & `ui/src/components/EChartCard.jsx`:
  - Hover-rail sidebar (`64px` collapsed → `280px` open with `120ms` open / `250ms` close hover-intent, never closes while select is open/focused or `:focus-within`, `28px` pin handle at `53%` height).
  - Header without `Back` / `Export CSV` / `Screenshot` buttons.
  - KPI cards: `"With disability (WG)"` rename + small ring gauges on `Men`, `Women`, `Children (<18)`, `With disability (WG)`.
  - 6 distinct chart styles (no two panels share a chart type):
    1. `Legal Status`: thick rounded ring gauge with largest-category % in centre + pill legend.
    2. `Age Distribution`: smooth gradient area chart with markers & point value labels.
    3. `Registry insights, % of registered`: thin horizontal progress bars with rounded tracks + end value chips.
    4. `Household Composition`: 3 small ring gauges (`Yes` / `No` / `Not answered`) + non-overlapping size-bucket column chart.
    5. `Country of Origin`: radar ("spread") chart with filled area + vertex values + compact legend list.
    6. `Gender & Age Profile`: stacked columns (`Women` + `Men`) per age band + small `Women %` ring gauge.
  - Expand (`28px` button, `aria-label="Expand <title>"`) + modal overlay filling main content area with larger chart + data table, `Esc` / backdrop / `Collapse` close, focus trap & return, `180ms` transition (disabled under `prefers-reduced-motion`).
- `ui/src/components/UgandaMapCard.jsx`:
  - Mild 3-step warm tint (`#F3E3C3`, `#E8CC98`, `#DDB570`) for other districts with records and pale cool tint (`#EDF4F6`) for no-record districts (`map-tints-A/B/C.png` in `~/Downloads/dashboard-review/`).
  - `"Uganda Map"` section line with map-pin icon + thin divider directly below `"95 mapped · 6 not mapped to a district"`.
  - Expand button + expanded district table (`<5` rule kept).
- `ui/src/styles/palette.css`, `ui/src/styles/overview.css`, `api/tests/test_ui_assets.py`, `scripts/smoke-test.sh`, `README.md`, `docs/ASSETS.md`.

## 2. Measured Exact Baseline (`http://127.0.0.1:8481/`, `Emulation.setDeviceMetricsOverride`)

- `1848×930`: `innerWidth=1848`, `innerHeight=930`, `scrollHeight=930`, `clipped=[]` (`v5-before-1848x930.png`).
- `1440×800`: `innerWidth=1440`, `innerHeight=800`, `scrollHeight=800`, `clipped=[{"text": "Persons with Disability (WG)", "sw": 163, "cw": 158}]` (`v5-before-1440x800.png`).
- `390×844`: `innerWidth=390`, `innerHeight=844`, `scrollHeight=2548`, `clipped=[{"text": "Persons with Disability (WG)", "sw": 163, "cw": 146}]`.
- **v5 fix**: Renaming `"Persons with Disability (WG)"` → `"With disability (WG)"` eliminates the KPI label clipping at `1440×800` and `390×844`.

## 3. Proposed Chart-Type Table & Wireframes

| Panel | Chart Type | Data / Endpoint | New API Aggregate? |
| --- | --- | --- | --- |
| Legal Status | Ring gauge (centre %) + pill legend | `/api/registry/charts/legal-status` | No |
| Age Distribution | Smooth gradient area + point labels | `/api/registry/charts/age-bands` | No |
| Registry insights, % of registered | Rounded horizontal progress bars + chips | `/api/registry/kpis` | No |
| Household Composition | 3 small ring gauges + bucket columns | `/api/registry/charts/composition` | No |
| Country of Origin | Radar ("spread") chart + compact legend | `/api/registry/charts/top-countries` | No |
| Gender & Age Profile | Stacked columns (F+M) + Women % ring | `/api/registry/charts/age-bands`, `/kpis` | No |
| Refugees by District | Choropleth map (6 highlighted + mild tints) | `/api/registry/charts/districts` | No |

**Collapsed Rail (`64px`)** → at `1848px`: `gridW≈1756px`, 3 chart cols `408px` each, Map `509px` (`29%`); at `1440px`: `gridW≈1348px`, 3 chart cols `311px` each, Map `391px` (`29%`).
**Open / Pinned (`280px`)** → at `1848px`: `gridW≈1540px`, 3 chart cols `356px` each, Map `447px` (`29%`); at `1440px`: `gridW≈1132px`, 3 chart cols `258px` each, Map `328px` (`29%`).

## 4. Deployment Commands (Phase 3, do not run until `"apply"`)

```bash
cd /home/vilbertraj/work/REFUGEE-PROJECT/Refugee-Dashboard
docker compose build dashboard-registry-ui
docker compose up -d --no-deps --force-recreate dashboard-registry-ui
```
Expected downtime: ~2–3 seconds for `dashboard-registry-ui`. `dashboard-api`, `dashboard-pbms-ui`, and all other stacks untouched.
