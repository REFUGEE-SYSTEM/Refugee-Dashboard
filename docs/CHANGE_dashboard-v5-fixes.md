# Change Record: Dashboard v5 Fixes (`feature/dashboard-v5-fixes`)

## Phase 0 — Reproduced Baseline (BEFORE on `feature/dashboard-v5`, cleancheck `127.0.0.1:8581`)
- **Bug 1 (Sidebar pin won't unpin)**: At `1848x930`, initial rail `64 px` -> hover `280 px` -> first pin click `280 px` -> second pin click with pointer still over sidebar: remained `280 px` (failed to collapse).
- **Bug 2 (Tooltips clipped / not in `document.body`)**: Map tooltip `isBody: false`, rendered inside panel container.
- **Bug 3 & Amendments A/B (Expanded panel too big)**: Legal Status & Map modals were `1748x894` (`wShare=0.946`, `hShare=0.961`), covering nearly the whole content area.
- **Bug 4 (Hardcoded `<5` masking)**: Map tooltip for Mukono (`1` refugee) rendered `"Mukono: <5"` and footer showed `"Groups under 5 flagged (<5)"` even with `MIN_CELL_SIZE=0`.
- **Bug 5 ("Uganda Map" line)**: Computed style `12px`, `font-weight: 600`, `rgb(74, 96, 122)`.
- **Amendment C (Sidebar smoothness BEFORE)**:
  - `1848x930 rail->open`: `avg_reached_ms: 383.0`, `p95_frame_ms: 116.6`, `max_frame_ms: 133.4`, `avg_layout_count: 41.8`, `avg_resize_calls: 32.2`
  - `1848x930 open->rail`: `avg_reached_ms: 507.7`, `p95_frame_ms: 116.6`, `max_frame_ms: 133.3`, `avg_layout_count: 41.2`, `avg_resize_calls: 35.0`
  - `1440x800 rail->open`: `avg_reached_ms: 385.1`, `p95_frame_ms: 100.0`, `max_frame_ms: 100.1`, `avg_layout_count: 44.8`, `avg_resize_calls: 35.2`
  - `1440x800 open->rail`: `avg_reached_ms: 542.7`, `p95_frame_ms: 83.3`, `max_frame_ms: 100.0`, `avg_layout_count: 50.4`, `avg_resize_calls: 42.0`

## Implemented Fixes
1. **Sidebar Pin & Smoothness (`ui/src/utils/sidebarState.js`, `OverviewDashboard.jsx`, `overview.css`, `EChartCard.jsx`, `UgandaMapCard.jsx`)**:
   - Mouse unpin collapses immediately (`suppressHoverUntilLeave: true`, blurs pin button, `:focus-visible` only for `focus-open`), while keyboard unpin stays open until focus leaves.
   - Grid-column transition (`180ms` open / `150ms` close `cubic-bezier(0.2, 0, 0, 1)`), fixed `280px` `.ov-sidebar-inner` clipped by `.ov-sidebar-clip`, `contain: layout style paint` on panels, and single `ov:sidebar-settled` ECharts resize on `transitionend` (never per-frame).
2. **Tooltips (`ui/src/utils/tooltipConfig.js`, `EChartCard.jsx`, `UgandaMapCard.jsx`, `overview.css`)**:
   - `appendToBody: true`, `confine: false`, viewport-safe positioning, CSS stack `--z-sidebar: 40 < --z-overlay: 1000 < --z-tooltip: 2000`.
3. **Expanded Modal & Map Expanded View (`OverviewDashboard.jsx`, `UgandaMapCard.jsx`, `overview.css`)**:
   - Centred `clamp(640px, 56vw, 1040px)` window (`max-height: 75vh`, `80vh` for map) with full-viewport dimmed backdrop.
   - Non-map panels place `Summary data` table directly UNDER the full-width chart.
   - Map expanded view uses 2 columns (66% map + `District counts` sticky table; 34% `Legend` with `LEGEND_COUNTS_EXPANDED = false`, small panel keeps `LEGEND_COUNTS_PANEL = true`).
4. **`SMALL_COUNT_THRESHOLD` (`api/app/config.py`, `api/app/queries.py`, `api/app/main.py`, `docker-compose.yml`, UI)**:
   - Default `0` shows exact counts everywhere and removes the `<5` footer note; setting `SMALL_COUNT_THRESHOLD > 0` masks counts `< N` server-side.
5. **Map `"Uganda Map"` line & Text-fit fixes (`overview.css`, `OverviewDashboard.jsx`)**:
   - `"Uganda Map"` styled `14px`, `font-weight: 800`, `#173456`, `letter-spacing: 0.02em`.
   - Legal Status two-line `"Recognised\nrefugee"`, Household y-axis `splitNumber: 2` + top-right `ExpandBtn`, shortened titles `"Registry insights"` & `"Gender & age"`, radar `radius: "42%"`, age-band label gap `margin: 10`.
