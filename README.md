# Refugee-Dashboard

Two standalone, read-only aggregate dashboards:
- **Refugee Management System (Registry Overview)** (`http://127.0.0.1:8481/`, served by `dashboard-registry-ui`; `/overview` redirects 302 to `/`) — single-screen, registry-only analytics with 6 KPI cards, 8 panels (Legal Status, Age Distribution, Uganda Districts Map, Registry Insights, Household Composition, Alerts & Follow-up, Country of Origin, Gender & Age Profile), human-readable codelist labels, and staff navigation sidebar.
- **PBMS Programme Dashboard** (`http://127.0.0.1:8482/`) — programme, cycle, entitlement, and disbursement analytics.
- **Aggregate API (FastAPI)** (`http://127.0.0.1:8480`)

## Quick Start
1. `./scripts/init-env.sh`
2. `./scripts/grant-dashboard-readonly.sh` *(run once by operator to create `dashboard_ro` read-only privileges)*
3. `./scripts/up.sh`
4. `./scripts/smoke-test.sh`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md), [docs/LICENSES.md](docs/LICENSES.md), and [docs/VERSIONS.md](docs/VERSIONS.md).

- Header branding uses `/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px, transparent RGBA PNG) in the sidebar and PBMS header, and `/uganda-flag-banner.png` (`677x220`, `11.2 KB`) + `/uganda-districts.geojson` (Uganda 137 districts, `142.9 KB`) on the Registry Overview; see [docs/ASSETS.md](docs/ASSETS.md). The sidebar bottom Uganda silhouette is an inline SVG path derived from `uganda-districts.geojson` (`ui/src/config/ugandaSilhouette.js`, no extra image asset).
- Overview sidebar links can be overridden with `VITE_OVERVIEW_URL`, `VITE_REGISTRY_PORTAL_URL`, `VITE_NEW_REGISTRATION_URL`, `VITE_PBMS_DASHBOARD_URL`, and `VITE_PORTAL_URL`.
