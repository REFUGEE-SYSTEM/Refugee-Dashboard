# Refugee-Dashboard

Two standalone, read-only aggregate dashboards styled with a branded header, left filter sidebar, 6 KPI tiles, and interactive ECharts visualizations:
- **Refugee Registry Dashboard** (`http://127.0.0.1:8481`)
- **PBMS Programme Dashboard** (`http://127.0.0.1:8482`)
- **Aggregate API (FastAPI)** (`http://127.0.0.1:8480`)

## Quick Start
1. `./scripts/init-env.sh`
2. `./scripts/grant-dashboard-readonly.sh` *(run once by operator to create `dashboard_ro` read-only privileges)*
3. `./scripts/up.sh`
4. `./scripts/smoke-test.sh`

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md), [docs/LICENSES.md](docs/LICENSES.md), and [docs/VERSIONS.md](docs/VERSIONS.md).

- Header branding uses `/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px, transparent RGBA PNG) on both dashboards; see [docs/ASSETS.md](docs/ASSETS.md).
