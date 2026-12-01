# Refugee-Dashboard

Two standalone, read-only aggregate dashboards:
- **Registered Dashboard** (`http://127.0.0.1:8481/`, served by `dashboard-registry-ui`; `/overview` redirects 302 to `/`) — single-screen, registry-only analytics with sidebar filters, 6 KPI cards, 6 chart panels, and a 2-row Uganda Districts Map (`29%` width) with confirmed settlement-to-district mappings in `api/app/location_mapping.py`, human-readable codelist labels, and a muted non-blue chart/KPI palette.
- **PBMS Programme Dashboard** (`http://127.0.0.1:8482/`) — programme, cycle, entitlement, and disbursement analytics.
- **Aggregate API (FastAPI)** (`http://127.0.0.1:8480`)

## Quick Start
1. `./scripts/init-env.sh`
2. `./scripts/grant-dashboard-readonly.sh` *(run once by operator to create `dashboard_ro` read-only privileges)*
3. `./scripts/up.sh`
4. `./scripts/smoke-test.sh`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md), [docs/LICENSES.md](docs/LICENSES.md), and [docs/VERSIONS.md](docs/VERSIONS.md).

- Header branding uses `/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px, transparent RGBA PNG) in the sidebar and PBMS header, and `/uganda-flag-ribbon.png` (`654x192`, `9.8 KB`) + `/uganda-districts.geojson` (Uganda 137 districts, `142.9 KB`) on the Registered Dashboard; see [docs/ASSETS.md](docs/ASSETS.md). The sidebar bottom Uganda silhouette is an inline SVG path derived from `uganda-districts.geojson` (`ui/src/config/ugandaSilhouette.js`, no extra image asset).
