# Known Limitations

1. **Map location data**: The Uganda districts map (`ui/public/uganda-districts.geojson`, 137 districts) is wired to `GET /api/registry/charts/districts`, but `g2p_register_refugees` currently has `0` of `28` records with populated Uganda district/coordinate values (`latitude`, `longitude`, `geo_lowest_level_value_id` are empty; `geo_code_hierarchy_json` is SQL `NULL` or JSON `'null'`). Until Uganda district/settlement codes are populated, the map displays the Uganda outline in the "no data" colour with `"No location recorded yet"`.
2. **Overview filters vs payments**: Registry person filters (`Legal Status`, `Country of Origin`, `Gender`, `UASC Status`, `Part of Household`, `Record Status`, and map `District`) filter all registry KPIs, charts, and alerts, but do **not** filter PBMS/Bridge/SPAR payment panels (noted in the UI).
3. **No login**: Intended for `127.0.0.1`-only local demonstration.
4. **Demo data only**: Figures reflect seeded fictional demo records.
5. **PBMS vs Bridge scope**: `g2pbridgedb` contains smoke-test envelopes (`UG_REF_CBI`, 600,000) that do not belong to `pbmsdb.g2p_program_definition`. `Funds Blocked (UGX)` is filtered to PBMS programmes only so smoke-test records do not inflate PBMS totals.
6. **Failed/empty programmes**: `Emergency Cash Assistance` and `Disability Program` currently have no completed `bgtaskdb` disbursement envelopes and appear as `0` / empty-state notices rather than being hidden.
