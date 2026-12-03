# Phase 0 Design & Inventory: `feature/dashboard-v9`

Branch: `feature/dashboard-v9` (branched from `feature/dashboard-v8` at `4361b01`, which is deployed live).

---

## 1. Chart Type Inventory Across All 3 Dashboards

### `:8481` Registry (`ui/src/components/OverviewDashboard.jsx` — UNCHANGED)
| Panel | Chart Form | Library / Config |
|---|---|---|
| Verification Rate | Semi-arc progress ring | ECharts `type: "gauge"` |
| Registration Trend | Smooth area line chart | ECharts `type: "line"` (`areaStyle`) |
| Top Nationalities | Horizontal bar chart | ECharts `type: "bar"` |
| Age & Gender | Vertical grouped bar chart | ECharts `type: "bar"` |
| Country of Origin | Radar chart | ECharts `type: "radar"` |
| Legal Status by District | Stacked vertical bar chart | ECharts `type: "bar"` (`stack`) |
| Refugee Population by District | Uganda district choropleth map | Shared `UgandaDistrictMapCanvas` (`type: "map"`) |

### `:8483` Refugee Payments (`ui/src/components/BridgeDashboard.jsx` — Stage I)
| Panel | Chart Form (`chartType` ID) | Notes |
|---|---|---|
| Payment status | Concentric polar radial rings (`polar-bar`) | Renamed from "Payment Stage"; removes polar axis labels behind rings; adds 4 mutually exclusive legend rows summing to `Declared disbursements` (`149`) |
| Disbursed per Day (UGX) | Smooth area line with peak pin (`area-line`) | Cobalt Blue family |
| Amount by programme & cycle | 2-ring Sunburst (`sunburst`) | Replaces `treemap`; inner ring = programme, outer ring = cycle (`C1`, `C2`); compact legend list for top segments |
| Bank Ledger (Debits vs Credits) | Segmented LED bar (`pictorial-led`) | Amber / Gold family |
| Payments by region & settlement | Horizontal pill-bar + end-cap (`pill-bar-scatter`) | Emerald Green family |
| SPAR mapped details | Dual semi-arc gauges (`dual-gauge`) | Magenta / Rose family; resolution from `disbursement_resolution_financial_address` (`102` resolved, `0` failed, `47` pending of `149`) |

### `:8482` Refugee Beneficiaries (`ui/src/components/PbmsDashboard.jsx` — Stage J)
Every non-map chart on `:8482` is changed to a chart form **not** used on `:8481` or `:8483`.
*Note on Radar*: `Age & gender profile` was initially proposed as `radar`, which is already used by `Country of Origin` on `:8481` (`OverviewDashboard.jsx:445`). Per the uniqueness rule, it is swapped to **Heatmap matrix** (`heatmap`) from the reserve list.

| Panel | New Chart Form (`chartType` ID) | Replaces | Notes |
|---|---|---|---|
| Beneficiaries by district | Uganda district map (`map`) | Same shared `UgandaDistrictMapCanvas` | Highlights top `MAP_HIGHLIGHT_TOP_N` (default `5`) districts in distinct colours + neutral tint for others + `"Lake Victoria"` water feature (`showWaterBodies={true}`) |
| Status by programme | Sankey diagram (`sankey`) | Stacked bar | Programme nodes (left) → exclusive status nodes (right) |
| Paid vs not yet paid | Pictogram / icon array (`pictogram-array`) | Semi-arc gauge | 100-person SVG grid (`1` icon = `1%` or exact count when small) with `Paid` vs `Not yet paid` legend |
| Age & gender profile | Heatmap matrix (`heatmap`) | Population pyramid (`bar`) | Swapped from `radar` (used on `:8481`); `Female`/`Male` rows × `0-4`, `5-11`, `12-17`, `18-59`, `60+` columns with exact cell counts |
| Why rejected or failed | Nightingale rose (`rose`) | Horizontal lollipop (`bar+scatter`) | ECharts `pie` (`roseType: "area"`) across the 4 plain-language failure categories + full-name legend with counts |
| In-kind distribution | Bullet charts (`bullet`) | Dual-dot comparison (`bar+scatter`) | One horizontal bullet track per commodity item (delivered bar + entitled target marker + own scale/unit), or clean empty state `"No in-kind distributions recorded yet"` |

---

## 2. Per-Panel Hue Table (`ui/src/config/paletteTokens.js`)

Failure / rejection / reversal always uses the Red family (`#DC2626` / `#B91C1C`); no-data districts always use `#EDF4F6`. All marks achieve `>= 3:1` contrast against `#FFFFFF`, and all text/labels achieve `>= 4.5:1`.

| Page | Panel | Primary Hue Family | Primary Hexes (WCAG vs `#FFFFFF`) |
|---|---|---|---|
| `:8483` Payments | Payment status | Teal (primary) + Sky / Amber / Red | `#0F766E` (`5.47:1`), `#0284C7` (`4.10:1`), `#D97706` (`3.19:1`), `#DC2626` (`4.83:1`) |
| `:8483` Payments | Disbursed per Day (UGX) | Cobalt Blue | `#1D4ED8` (`6.70:1`), `#2563EB` (`5.17:1`) |
| `:8483` Payments | Amount by programme & cycle | Violet / Plum | `#6D28D9` (`7.10:1`), `#7C3AED` (`5.70:1`), `#5B21B6` (`8.98:1`) |
| `:8483` Payments | Bank Ledger (Debits vs Credits) | Amber / Gold | `#B45309` (`5.02:1`), `#78350F` (`9.30:1`) |
| `:8483` Payments | Payments by region & settlement | Emerald Green | `#15803D` (`5.02:1`), `#059669` (`3.77:1`) |
| `:8483` Payments | SPAR mapped details | Magenta / Rose | `#BE185D` (`6.04:1`), `#DB2777` (`4.60:1`) |
| `:8482` Beneficiaries | Status by programme | Indigo (programmes) + status accents | `#4338CA` (`7.90:1`), `#0D9488` (`3.74:1`), `#D97706` (`3.19:1`), `#DC2626` (`4.83:1`) |
| `:8482` Beneficiaries | Paid vs not yet paid | Cyan / Teal | `#0E7490` (`5.36:1`), unpaid stroke `#64748B` (`4.76:1`) |
| `:8482` Beneficiaries | Age & gender profile | Violet / Purple | `#6D28D9` (`7.10:1`), `#7C3AED` (`5.70:1`) |
| `:8482` Beneficiaries | Why rejected or failed | Crimson / Rose-Red | `#B91C1C` (`6.47:1`), `#DC2626` (`4.83:1`), `#9F1239` (`8.02:1`), `#E11D48` (`4.70:1`) |
| `:8482` Beneficiaries | In-kind distribution | Forest Green | `#15803D` (`5.02:1`), `#047857` (`5.48:1`) |
| `:8482` Beneficiaries | Beneficiaries by district (top-5) | 5 distinct hues + `#CBD5E1` other + `#EDF4F6` zero | `#0F766E`, `#1D4ED8`, `#7C3AED`, `#B45309`, `#BE185D` (all `>= 5.0:1`) |

**Colour-blind distance check**: Each multi-series chart pairs distinct lightness values (`>= 20%` luminance separation) and distinct blue-yellow vs red-green axes, and every chart displays text labels, counts, or patterns alongside colour so no meaning depends on colour alone.

---

## 3. Stage I Details (`:8483` Payments)
- **I1 (Payment status ring labels root cause)**: ECharts `polar` + `radiusAxis` (`axisLabel.show: true`) drew `RECONCILED` and `SENT_TO_BANK` directly behind the concentric bars, causing text collision with the inner ring. Fix: hide `radiusAxis.axisLabel` (`show: false`), rename panel `"Payment status"`, keep subtitle `"Current status vs cumulative shipped (N)"`, and render 4 mutually exclusive legend rows below the chart (`Reconciled`, `Sent to bank (awaiting reconciliation)`, `Pending (not yet sent)`, `Reversed / failed`) that sum to `Declared disbursements` (`149`).
- **I2 (Sunburst)**: Replaces `treemap` with a 2-ring `sunburst` (inner = programme, outer = cycle `C1`, `C2`, ...), short labels on slices, full names & UGX amounts in tooltips/Expand table, and compact legend list of top segments.
- **I3 (KPI note moved)**: `.ov-kpi-note` bar removed from `BridgeDashboard.jsx` (no vertical gap); explanatory text moved into an `"i"` tooltip button on the `"Declared disbursements"` KPI card and retained in `docs/KNOWN_LIMITATIONS.md`.
- **I5 (SPAR Resolution Query)**: Verified in `api/app/main.py` (`/api/bridge/charts/spar-details`), querying `disbursement_resolution_financial_address`: `102` resolved, `0` failed, `47` pending of `149`.

---

## 4. Stage J Details (`:8482` Beneficiaries)
- **J2 (Portrait Map Layout)**: `ov-pbms-grid` uses a 12-column CSS grid on desktop (`>= 1100px`):
  - Left column (`grid-column: 1 / span 4`, `grid-row: 1 / span 2`): `Beneficiaries by district` portrait map panel (`~33%` width, full 2-row height).
  - Right columns (`grid-column: 5 / span 8`): 3 panels in row 1 (`Status by programme`, `Paid vs not yet paid`, `Age & gender profile`) and 2 panels in row 2 (`Why rejected or failed`, `In-kind distribution`).
  - At `1848x930` and `1440x800` (both collapsed rail and pinned `280px` sidebar), `scrollHeight === innerHeight`. At `390x844`, stacks into 1 column with the map panel first.
- **J3 (Top-N District Highlighting & Zoom)**: `MAP_HIGHLIGHT_TOP_N` (env var, default `5`, passed via `/api/pbms/beneficiaries/summary` `config.map_highlight_top_n`). Top 5 districts by beneficiary count (ties broken alphabetically by district name) receive distinct colours and clickable legend `<button>` chips; remaining districts with beneficiaries share one neutral tint (`#94A3B8`, `silent: true`) and are summarised in `"Other districts: N"` and the Expand table; `0`-beneficiary districts remain `#EDF4F6` (`silent: true`). Clicking a top-5 district or chip computes `zoom` from its GeoJSON bounding box so it fills `>= 60%` of the map panel, shows a details card, and resets via `"Reset view"`, `Esc`, or re-clicking.
- **J4 (Water Bodies Prop)**: `ui/public/uganda-districts.geojson` contains 137 features, including 1 water feature (`name: "Lake Victoria"`, `Polygon`). `UgandaDistrictMapCanvas` accepts `showWaterBodies` (default `false` so `:8481` is untouched; `true` on `:8482` to render `"Lake Victoria"` in `#D6ECF8` with `#93C5FD` stroke, `silent: true`, and a small italic label).

---

## 5. Planned Deployment Commands (After Checkpoint `"apply"`)
```bash
docker compose up -d --build --no-deps dashboard-api dashboard-pbms-ui dashboard-bridge-ui
```
(`dashboard-registry-ui` is untouched unless `UgandaDistrictMapCanvas.jsx` is modified; if built, before/after CDP screenshots prove `:8481` is pixel-identical.)
