# Refugee-Dashboard

Three standalone, read-only aggregate dashboards sharing a unified design system (`DashboardShell`):
- **Refugee Registered Dashboard** (`http://127.0.0.1:8481/`, served by `dashboard-registry-ui`; `/overview` redirects 302 to `/`) — single-screen, registry-only analytics with a hover-rail filter sidebar (64 px collapsed, 280 px open/pinned), 6 KPI cards with mini ring gauges, 6 varied chart panels (ring gauge, gradient area, rounded progress bars, 3 household gauges + buckets, origin radar, stacked gender/age), expandable detail modals, and a 29% Uganda Districts Map with mild district tints and confirmed settlement-to-district mappings in `api/app/location_mapping.py`.
- **Refugee Beneficiaries Dashboard** (`http://127.0.0.1:8482/`, served by `dashboard-pbms-ui`) — aggregates-only beneficiary analytics (who is enrolled, approved, paid or rejected, by programme) with a shared interactive Uganda Districts Map (`UgandaDistrictMapCanvas`, click-to-zoom + Reset view, `Rhino Camp` mapped to `Madi-Okollo`), plain-language failure categories, and an `In-kind distribution` panel (separate from UGX cash). All existing `/api/pbms/*` endpoints remain available.
- **G2P Bridge Dashboard** (`http://127.0.0.1:8483/`, served by `dashboard-bridge-ui`) — G2P Bridge disbursements fixed on PBMS programme cycles (`BRIDGE_ENVELOPE_SOURCE=pbms`, test envelopes excluded) with 6 distinct chart styles (`Payment status` radial rings, `Disbursed per Day` gradient area + peak marker, `Amount by programme & cycle` sunburst, `Bank Ledger (Debits vs Credits)` dual overlapping smooth humps, `Payments by region & settlement` pill knob bars, and `SPAR mapped details` semi-circle gauges).
- **Aggregate API (FastAPI)** (`http://127.0.0.1:8480`)

## Quick Start
1. `bash scripts/init-env.sh`
2. `bash scripts/grant-dashboard-readonly.sh` *(run once by operator to create `dashboard_ro` read-only privileges)*
3. `bash scripts/up.sh`
4. `bash scripts/smoke-test.sh`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md), [docs/LICENSES.md](docs/LICENSES.md), and [docs/VERSIONS.md](docs/VERSIONS.md).

## Small-Count Masking (`SMALL_COUNT_THRESHOLD`)
- `SMALL_COUNT_THRESHOLD` (default `0`): returns exact aggregate counts (including `0`–`4`) across KPIs, charts, expanded tables, and the Uganda map.
- Set `SMALL_COUNT_THRESHOLD=5` (or any positive integer) on `dashboard-api` to mask non-zero counts `< N` server-side (`suppressed: true`, rendered as `<N` with a footer note). **Keep `SMALL_COUNT_THRESHOLD` above `0` before loading any real data.**

- Header branding uses `/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px, transparent RGBA PNG) in the sidebar and PBMS header, and `/uganda-flag-ribbon.png` (`654x192`, `9.8 KB`) + `/uganda-districts.geojson` (Uganda 137 districts, `142.9 KB`) on the Refugee Registered Dashboard; see [docs/ASSETS.md](docs/ASSETS.md). The sidebar bottom Uganda silhouette is an inline SVG path derived from `uganda-districts.geojson` (`ui/src/config/ugandaSilhouette.js`, no extra image asset).
