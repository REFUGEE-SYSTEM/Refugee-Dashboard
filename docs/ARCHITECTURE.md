# Architecture

- **dashboard-api** (`api/`): FastAPI + psycopg2-binary connecting via `host.docker.internal` to 4 Postgres instances using a dedicated `dashboard_ro` role (`SELECT` only on aggregate-safe tables). Uses parameterized SQL, 45s in-memory TTL caching (`CACHE_TTL_SECONDS`), and optional small-cell suppression (`MIN_CELL_SIZE`).
- **dashboard-registry-ui** (`127.0.0.1:8481`) & **dashboard-pbms-ui** (`127.0.0.1:8482`): Identical Nginx + React + Vite + Apache ECharts + html2canvas image, configured by `DASHBOARD_MODE=registry|pbms`. Nginx proxies `/api/*` to `dashboard-api:8480` on the internal `refugee_dashboard_net` network.
- All JS/CSS assets are bundled at build time (zero runtime CDN requests).
- Header logo asset (`ui/public/uganda-flag-ribbon.png`) is bundled into the UI image and served from the same origin (`/uganda-flag-ribbon.png`) so `html2canvas` screenshots work without CORS or tainted-canvas errors.
