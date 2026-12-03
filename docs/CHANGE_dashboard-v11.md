# Phase 0 Read-Only Analysis: `feature/dashboard-v11`

Branch: `feature/dashboard-v11` (branched from `feature/dashboard-v10` at `9aa7fac`, which is deployed live).

---

## 1. Stage M: Code to Delete on `:8482` (`Beneficiaries by district`)
Grep for `ov-ben-zoom-card`, `ov-ben-reset-btn`, and `Back to all districts`:
- `ui/src/components/PbmsDashboard.jsx`:
  - Lines `141–162`: `.ov-ben-zoom-card` details card and `.ov-ben-reset-btn` (`"Back to all districts"`).
  - Lines `795–804`: `extraHeader` `.ov-ben-reset-btn` (`"Back to all districts"`).
- `ui/src/styles/overview.css`:
  - Lines `1490–1533`: `.ov-ben-zoom-card`, `.ov-ben-zoom-card-head`, `.ov-ben-reset-btn`, `.ov-ben-reset-btn:hover, .ov-ben-reset-btn:focus-visible`.
- `api/tests/test_ui_assets.py`:
  - Line `42`: `"Back to all districts"` assertion.

Replacement:
- Isolated view returns to full map via: (1) clicking the isolated district again, (2) clicking the empty area of the map panel (`chart.getZr().on("click", ev => !ev.target && ...)`), (3) pressing `Esc`, or (4) clicking the active legend chip.
- Small muted grey hint line under the map only when a district is isolated: `"Click the district or press Esc to show all districts"`.
- Subtitle updated to `"N mapped · M not recorded to a district"` + reused `"Uganda Map"` pin section line (`UgandaMapSectionLine` from `UgandaMapCard.jsx`).
- Legend chips wrap cleanly as whole chips (`flex-wrap: wrap`, `white-space: nowrap`) so `"Kiryandongo"` is never clipped.

---

## 2. Stage N: Bridge Dashboard (`:8483`) KPI Rename
- Rename `"Total disbursed (UGX)"` → `"Total Cash disbursed (UGX)"` in `ui/src/components/BridgeDashboard.jsx` and `api/tests/test_ui_assets.py`.
- Reduce `.ov-kpi-label` font size slightly (`11.5px` → `10.5px`) equally across all 6 KPI cards on `:8483` (`.ov-bridge-page .ov-kpi-label`) so `"Total Cash disbursed (UGX)"` fits without ellipsis at `1848×930` and `1440×800`.

---

## 3. Stage O: Registered Dashboard (`:8481`) Shared Map Behaviour
- **Registry endpoint (`/api/registry/charts/districts`)**: Returns `total_count`, `matched_count`, `items` (`label`, `district`, `value`, `suppressed`, `small_group`), and `unmapped`. No `region`, `settlements`, or `gender` breakdown is returned per district by this endpoint — per rule, no heavy new queries are added; tooltip shows `<b>${label}</b><br/>Registered refugees: <b>${count}</b>` (or `"No refugees registered"` when `0`).
- **Shared `UgandaDistrictMapCanvas` updates**:
  - Include `"Lake Victoria"` in `UGANDA_MAP_NAME` itself so **both** `:8481` and `:8482` render Lake Victoria identically as a normal neutral `#EDF4F6` feature with `#ffffff` `1.5px` border and `"No refugees registered"` / `"No beneficiaries"` on hover.
  - Support `isolateDistrict` + `onBackgroundClick` (clicking empty canvas area restores full map) + `label: { show: true }` on the isolated feature.
- **Registry legend (`UgandaMapLegend` in `UgandaMapCard.jsx`)**:
  - Wrap each highlighted district `<li>` item in a `<button type="button" className="ov-map-leg-btn" aria-pressed={isSelected} aria-label={...}>` with transparent background, `cursor: pointer`, `:focus-visible` ring, and `.is-active` styling — preserving the exact initial visual look while making all 6 entries (including `Terego 0`) keyboard- and click-accessible.
- **Expected `:8481` before/after pixel diff**:
  - Header, sidebar, KPI row, and all 6 non-map panels: **`0.00%`**.
  - Map panel: small non-zero diff explained solely by `"Lake Victoria"` now rendering as a neutral base feature (`#EDF4F6` + `#ffffff` border) on `:8481`.

---

## 4. Planned Deployment Commands (After Checkpoint `"apply"`)
`dashboard-api` is unchanged; all 3 UI containers are rebuilt (`dashboard-registry-ui`, `dashboard-pbms-ui`, `dashboard-bridge-ui`):
```bash
docker compose up -d --build --no-deps dashboard-registry-ui dashboard-pbms-ui dashboard-bridge-ui
```
