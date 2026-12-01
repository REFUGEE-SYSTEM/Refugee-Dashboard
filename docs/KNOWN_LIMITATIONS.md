# Known Limitations

1. **Map location data**: The Uganda districts map (`ui/public/uganda-districts.geojson`, 137 districts) is wired to `GET /api/registry/charts/districts`, but `g2p_register_refugees` currently has `0` of `30` records with populated Uganda district/coordinate values (`latitude`, `longitude`, `geo_lowest_level_value_id` are empty; `geo_code_hierarchy_json` is SQL `NULL` or JSON `'null'`). Until Uganda district/settlement codes are populated, the map displays the Uganda outline in the "no data" colour with `"No location recorded yet"`.
2. **Household answers are optional**: `has_household` is tri-state (`true` = Yes, `false` = No, `NULL` = Not answered). Unanswered records are reported separately as `"Not answered"` and are never counted as individual-only (`No`). Average household size and total household people are computed only over records where `has_household = true` and `household_size IS NOT NULL`.
3. **Small groups flagged (`<5`)**: Non-zero aggregate counts under `5` are flagged with a `<5` indicator across KPIs, insights, household composition, alerts, and the map.
4. **No login**: Intended for `127.0.0.1`-only local demonstration.
5. **Demo data only**: Figures reflect seeded fictional demo records.
6. **PBMS vs Bridge scope (PBMS dashboard `:8482`)**: `g2pbridgedb` contains smoke-test envelopes (`UG_REF_CBI`, 600,000) that do not belong to `pbmsdb.g2p_program_definition`. `Funds Blocked (UGX)` is filtered to PBMS programmes only so smoke-test records do not inflate PBMS totals.
7. **Failed/empty programmes (PBMS dashboard `:8482`)**: `Emergency Cash Assistance` and `Disability Program` currently have no completed `bgtaskdb` disbursement envelopes and appear as `0` / empty-state notices rather than being hidden.
