# Refugee-Dashboard

Two standalone, read-only aggregate dashboards styled with a branded header, left filter sidebar, 6 KPI tiles, and interactive ECharts visualizations:
- **Refugee Management Overview** (`http://127.0.0.1:8481/overview`, served by `dashboard-registry-ui`)
- **Refugee Registry Dashboard** (`http://127.0.0.1:8481`)
- **PBMS Programme Dashboard** (`http://127.0.0.1:8482`)
- **Aggregate API (FastAPI)** (`http://127.0.0.1:8480`)

## Quick Start
1. `./scripts/init-env.sh`
2. `./scripts/grant-dashboard-readonly.sh` *(run once by operator to create `dashboard_ro` read-only privileges)*
3. `./scripts/up.sh`
4. `./scripts/smoke-test.sh`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md), [docs/LICENSES.md](docs/LICENSES.md), and [docs/VERSIONS.md](docs/VERSIONS.md).

- Header branding uses `/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px, transparent RGBA PNG) on Registry/PBMS dashboards and `/uganda-flag-banner.png` (`677x220`, `11.2 KB`) + `/uganda-districts.geojson` (Uganda 137 districts, `142.9 KB`) on `/overview`; see [docs/ASSETS.md](docs/ASSETS.md).
- Overview sidebar links can be overridden with `VITE_OVERVIEW_URL`, `VITE_REGISTRY_DASHBOARD_URL`, `VITE_PBMS_DASHBOARD_URL`, and `VITE_PORTAL_URL`.
