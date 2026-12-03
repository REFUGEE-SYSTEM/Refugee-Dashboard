# Phase 0 Read-Only Analysis: `feature/dashboard-v10`

Branch: `feature/dashboard-v10` (branched from `feature/dashboard-v9` at `34fb347`, which is deployed live).

---

## 1. Root Cause of the Map Click & Hover Bug (`:8482`)
1. **`UgandaDistrictMapCanvas.jsx` (`silentUnmatched={true}`)**: Passing `silentUnmatched={true}` from `PbmsDashboard.jsx` caused `UgandaDistrictMapCanvas.jsx` line `161` to spread `silent: true` onto the **entire** ECharts `baseSeries` (`...(silentUnmatched ? { silent: true } : {})`). In ECharts, `series.silent = true` disables all mouse/pointer events (`mouseover`, `click`) for every polygon in the series — including the 5 highlighted districts!
2. **`PbmsDashboard.jsx` (`BeneficiariesMap`)**: Only districts with beneficiaries (`withRecords`) were placed into `seriesData`, non-top-5 districts were marked `silent: true`, and `handleDistrictClick` returned early if `!params?.data || params.data.silent`. Thus empty districts had no hover tooltip or click, and non-top-5 districts could not be clicked.

**Fix**: Remove `silentUnmatched={true}` and all `silent: true` flags on districts; handle missing `params.data` in `tooltipFormatter` so every district (including `0`-beneficiary districts and `Lake Victoria`) shows a tooltip (`"No beneficiaries"` when `0`), and allow clicking any district.

---

## 2. Isolated-District Selection View Plan (L4)
When `isolateDistrict` is non-empty on `UgandaDistrictMapCanvas`:
1. Look up the single matching feature from the cached raw GeoJSON (`feat.properties.name` or `BEN_NAME_MAP[feat.properties.name]` matching `isolateDistrict` case-insensitively).
2. Register (if not yet registered) an isolated ECharts map `uganda-district-isolated-<slug>` containing **only that single feature** (`features: [matchedFeature]`).
3. Render the map series with `map: isolatedMapName`, `layoutCenter: ["50%", "50%"]`, `layoutSize: "88%"`, `zoom: 1`, `label: { show: true }` (displaying the district's name), and its colour (top-5 hue if highlighted, `#94A3B8` if another district with beneficiaries, `#EDF4F6` if empty).
4. Because the filtered map contains only the selected feature, ECharts fits and centres it automatically to fill the panel without showing any other districts or water features.
5. Animate briefly (`280ms`, `0ms` under `prefers-reduced-motion`). Clicking `"Back to all districts"`, pressing `Esc`, or clicking the district again clears selection and restores the full map. Works identically in the Expanded map modal.

---

## 3. L1 Chart Form & Chart-Type Uniqueness
- **`Paid vs not yet paid` (`:8482`)**: Replaced the `10×10` person pictogram (`pictogram-array`) with a **Water-level (liquid-fill) circle** (`chartType: "liquid-fill"`), drawn using ECharts `graphic` (`circle` clipPath + animated sine-wave `polygon` path, static under `prefers-reduced-motion`) filled to `paidPct` (`28.8%`) with `"Received payment N"` and `"Not yet paid N"` rows below.
- `liquid-fill` does not collide with any chart type on `:8481` (`gauge`, `area-line-reg`, `bar-horizontal`, `bar-grouped`, `radar`, `bar-stacked`, `map`), `:8483` (`polar-bar`, `area-line`, `sunburst`, `pictorial-led`, `pill-bar-scatter`, `dual-gauge`), or `:8482` (`map`, `sankey`, `heatmap`, `rose`, `bullet`).

---

## 4. Truncated Labels Found & Fixes
| Page | Location | Truncation Observed | Fix |
|---|---|---|---|
| `:8483` Bridge | KPI 1 title | `"Declared disbursements..."` (pushed by `"i"` badge) | Move `"i"` badge to top-right corner of KPI card (`position: absolute; top: 8px; right: 8px`) or compact inline so full `"Declared disbursements"` fits at `1848×930` and `1440×800` |
| `:8483` Bridge | Sunburst legend rows | `"C1 · Refugee Cas..."`, `"C2 · Refugee Cash..."` | Widen legend column / allow clean 2-line wrap or readable short form (`"C1 · Refugee Cash Program"`) without ellipsis, full name in tooltip |
| `:8482` Beneficiaries | Panel 3 title & subtitle | `"Paid vs not yet paid"` wraps; `"Share of beneficiarie..."` cut off | Rebalance Row 1 grid (`1.05fr 1fr 1.05fr`) so Panel 3 is wide enough for single-line title & full subtitle at `1848×930` and `1440×800` |
| `:8482` Beneficiaries | `"Why rejected or failed"` legend | `"Temporary system conn..."`, `"Eligibility check could no..."`, `"Payment envelope could..."` | Allow 2-line wrap (`white-space: normal`) and widen legend column slightly so every failure category name is 100% readable |
| `:8482` Beneficiaries | Map legend chip `"Madi-Okollo"` | Wraps into two lines (`Madi-` / `Okollo`) | Add `white-space: nowrap` on `.ov-ben-chip` and let the chip container wrap onto a second row cleanly as whole chips |

---

## 5. References Outside `Refugee-Dashboard` (K2 Read-Only Check)
- Searched `/home/vilbertraj/work/REFUGEE-PROJECT` (excluding `.git`, `node_modules`, `dist`, `.env*`): **0 occurrences** of `"Refugee Payments Dashboard"` outside `Refugee-Dashboard`.

---

## 6. Planned Deployment Commands (After Checkpoint `"apply"`)
`dashboard-api` is unchanged; `UgandaDistrictMapCanvas.jsx` is shared with `:8481` (kept 100% backward-compatible with default props, verified pixel-identical before/after):
```bash
docker compose up -d --build --no-deps dashboard-pbms-ui dashboard-bridge-ui
```
